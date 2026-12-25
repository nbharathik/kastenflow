//! Whether something a model said, was told or asked for is about a hidden
//! page: the keys tools use to say which page or file an object is about.

use kasten_core::veil::Veil;
use serde_json::{Map, Value};

use super::chips::hides_file;

/// Keys that say what an object is about.
const ABOUT: [&str; 13] = [
    "path", "original", "trashed", "deck", "board", "page", "document", "doc", "file", "id",
    "note", "source", "diagram",
];

/// Keys that hold a person's or a model's words, which only happen to name something.
const WORDS: [&str; 8] = [
    "text",
    "content",
    "body",
    "markdown",
    "query",
    "message",
    "summary",
    "description",
];

/// Whether `text`, held under `key`, is the name of something hidden.
fn names(veil: &Veil, key: &str, text: &str) -> bool {
    // Only a path is sure to be a place in the vault; `file` may be within a document.
    veil.names_hidden(text) || key == "path" && hides_file(veil, text)
}

fn text_of<'a>(map: &'a Map<String, Value>, key: &str) -> Option<&'a str> {
    map.get(key).and_then(Value::as_str)
}

/// Whether an object says of itself that it is about something hidden.
fn is_about(veil: &Veil, map: &Map<String, Value>) -> bool {
    if ABOUT
        .iter()
        .any(|key| text_of(map, key).is_some_and(|text| names(veil, key, text)))
    {
        return true;
    }
    // A LaTeX document's files are named within its folder.
    match (text_of(map, "doc"), text_of(map, "file")) {
        (Some(doc), Some(file)) => veil.hides(&format!("{doc}/{file}")),
        _ => false,
    }
}

/// Whether a tool call's arguments name something hidden, by path, id or title.
pub(super) fn asks_about(veil: &Veil, args: &Value) -> bool {
    match args {
        Value::Object(map) => {
            is_about(veil, map)
                || map
                    .iter()
                    .filter(|(key, _)| !WORDS.contains(&key.as_str()))
                    .any(|(_, value)| asks_about(veil, value))
        }
        Value::Array(items) => items.iter().any(|item| asks_about(veil, item)),
        Value::String(text) => veil.names_hidden(text) || veil.hides_title(text),
        _ => false,
    }
}

/// `value` without the objects about something hidden, and whether any went;
/// `None` when all of it is.
pub(super) fn pruned(veil: &Veil, value: Value, gone: &mut bool) -> Option<Value> {
    match value {
        Value::Object(map) => {
            if is_about(veil, &map) {
                *gone = true;
                return None;
            }
            Some(Value::Object(
                map.into_iter()
                    .filter_map(|(key, value)| Some((key, pruned(veil, value, gone)?)))
                    .collect(),
            ))
        }
        Value::Array(items) => Some(Value::Array(
            items
                .into_iter()
                .filter_map(|item| pruned(veil, item, gone))
                .collect(),
        )),
        other => Some(other),
    }
}

/// Whether JSON that was cut short, and so does not parse, holds anything about something hidden.
pub(super) fn cut_is_about(veil: &Veil, text: &str) -> bool {
    let mut found = Vec::new();
    cut_pages(text, &mut found);
    found.iter().any(|name| names(veil, "path", name))
}

fn cut_pages(text: &str, into: &mut Vec<String>) {
    for key in ABOUT {
        let start = format!("\"{key}\":\"");
        let mut rest = text;
        while let Some(at) = rest.find(&start) {
            rest = &rest[at + start.len()..];
            let end = rest.find('"').unwrap_or(rest.len());
            into.push(rest[..end].to_owned());
        }
    }
}

/// The pages and files `text`, a tool's answer or arguments, says it is about.
pub(super) fn pages(text: &str, into: &mut Vec<String>) {
    let mut found = Vec::new();
    match serde_json::from_str::<Value>(text) {
        Ok(value) => paths(&value, &mut found),
        Err(_) => cut_pages(text, &mut found),
    }
    for one in found {
        if one.contains('/') && !one.contains('\n') && !into.contains(&one) {
            into.push(one);
        }
    }
}

fn paths(value: &Value, into: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            into.extend(
                ABOUT
                    .iter()
                    .filter_map(|key| text_of(map, key))
                    .map(str::to_owned),
            );
            map.values().for_each(|value| paths(value, into));
        }
        Value::Array(items) => items.iter().for_each(|item| paths(item, into)),
        _ => {}
    }
}
