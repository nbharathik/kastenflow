//! Makes the listed tools small to send. What a generated schema says only for a validator (the dialect, the width of a
//! number, `null` beside an optional argument) is taken out, and the line breaks of doc comments become spaces. An
//! argument that is optional may be left out; one whose words give `null` a meaning keeps it. Nothing about what a
//! tool accepts changes: arguments are read by the tool's own types, not by this schema.

use std::sync::Arc;

use rmcp::handler::server::router::tool::ToolRouter;
use serde_json::{Map, Value};

use crate::server::KastenServer;

/// `router` with every tool's description and schema made small.
pub(crate) fn slimmed(mut router: ToolRouter<KastenServer>) -> ToolRouter<KastenServer> {
    for route in router.map.values_mut() {
        if let Some(words) = route.attr.description.take() {
            route.attr.description = Some(one_line(&words).into());
        }
        let mut schema = route.attr.input_schema.as_ref().clone();
        schema.remove("$schema");
        schema.remove("title");
        slim(&mut schema);
        route.attr.input_schema = Arc::new(schema);
    }
    router
}

/// A line break inside a paragraph is only how the source was wrapped.
fn one_line(words: &str) -> String {
    words
        .split("\n\n")
        .map(|paragraph| paragraph.replace('\n', " "))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Slims one schema node and the schemas under it.
fn slim(map: &mut Map<String, Value>) {
    if let Some(Value::String(words)) = map.get("description") {
        let words = one_line(words);
        map.insert("description".to_owned(), Value::String(words));
    }
    let null_means_something = matches!(
        map.get("description"),
        Some(Value::String(words)) if words.contains("null")
    );
    if !null_means_something {
        without_null(map);
    }
    let format = map.get("format").and_then(Value::as_str);
    if let Some(format) = format.filter(|f| {
        ["uint", "int", "double", "float"]
            .iter()
            .any(|p| f.starts_with(p))
    }) {
        let unsigned = format.starts_with("uint");
        map.remove("format");
        if unsigned && map.get("minimum").and_then(Value::as_f64) == Some(0.0) {
            map.remove("minimum");
        }
    }
    let empty_default = match map.get("default") {
        Some(Value::Null | Value::Bool(false)) => true,
        Some(Value::Array(a)) => a.is_empty(),
        Some(Value::Object(o)) => o.is_empty(),
        _ => false,
    };
    if empty_default {
        map.remove("default");
    }
    for (key, value) in map.iter_mut() {
        match (key.as_str(), value) {
            // The keys of these are names, not keywords: only their values are schemas.
            ("properties" | "$defs", Value::Object(named)) => {
                named.values_mut().for_each(under);
            }
            ("default" | "enum" | "const" | "required", _) => {}
            (_, other) => under(other),
        }
    }
}

fn under(value: &mut Value) {
    match value {
        Value::Object(map) => slim(map),
        Value::Array(items) => items.iter_mut().for_each(under),
        _ => {}
    }
}

/// `"type": ["string", "null"]` as `"type": "string"`, and `anyOf` a schema or null as the schema.
fn without_null(map: &mut Map<String, Value>) {
    if let Some(Value::Array(types)) = map.get_mut("type") {
        types.retain(|t| t != "null");
        if types.len() == 1 {
            let only = types.remove(0);
            map.insert("type".to_owned(), only);
        }
    }
    let null = |v: &Value| v.get("type").and_then(Value::as_str) == Some("null");
    let only = match map.get("anyOf") {
        Some(Value::Array(any)) if any.len() == 2 && any.iter().any(null) => {
            any.iter().find(|v| !null(v)).and_then(Value::as_object)
        }
        _ => None,
    };
    if let Some(only) = only.cloned() {
        map.remove("anyOf");
        for (key, value) in only {
            map.entry(key).or_insert(value);
        }
    }
}
