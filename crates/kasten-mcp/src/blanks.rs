//! Arguments sent although there was nothing to say. Some models fill in every
//! argument a tool lists: an empty text for the slide, the heading or the day
//! they do not mean, null for a switch, a limit of 0. A check of a whole deck
//! came as `slide: ""` and was refused as a slide that is not there, once for
//! each deck. Before a tool sees its arguments, those are left out (`door`).
//!
//! Only arguments a tool can do without are looked at, so what it needs is
//! still asked for. In a tool that changes something an empty text may be
//! meant, to clear a title or a footer: there only the arguments that name or
//! choose something are left out (`NAMES`, and every list of choices).

use serde_json::{Map, Value};

use crate::tools::{ToolSpec, spec};

/// The arguments of the writing tools that name a thing, a place or a time. Empty, they name none.
const NAMES: [&str; 42] = [
    "after",
    "at",
    "author",
    "base",
    "base_hash",
    "block",
    "date",
    "deck",
    "element",
    "example",
    "format",
    "from",
    "id",
    "into",
    "kind",
    "layout",
    "name",
    "note",
    "page",
    "parent",
    "part",
    "path",
    "placeholder",
    "preset",
    "project",
    "quote",
    "reason",
    "reply_to",
    "section",
    "session",
    "setup",
    "skill_kind",
    "slide",
    "slug",
    "starter",
    "status",
    "template",
    "theme",
    "type",
    "under",
    "under_heading",
    "widget",
];

/// Whether an argument of this shape may be words of any kind: not one of a list of choices, a number or an object.
fn takes_words(shape: &Value, root: &Value) -> bool {
    if shape.get("enum").is_some() || shape.get("const").is_some() {
        return false;
    }
    if let Some(name) = shape["$ref"]
        .as_str()
        .and_then(|r| r.strip_prefix("#/$defs/"))
    {
        return takes_words(&root["$defs"][name], root);
    }
    for any in ["anyOf", "oneOf", "allOf"] {
        if let Some(shapes) = shape[any].as_array() {
            return shapes.iter().any(|one| takes_words(one, root));
        }
    }
    match &shape["type"] {
        Value::String(kind) => kind == "string",
        Value::Array(kinds) => kinds.iter().any(|kind| kind == "string"),
        _ => true,
    }
}

/// Whether `value` says nothing for the argument `key` of `tool`.
fn says_nothing(tool: &ToolSpec, key: &str, value: &Value) -> bool {
    let shape = &tool.input_schema["properties"][key];
    match value {
        Value::Null => true,
        Value::String(text) if text.trim().is_empty() => {
            tool.read_only || NAMES.contains(&key) || !takes_words(shape, &tool.input_schema)
        }
        // Nobody looks for none, or at a picture of no size.
        Value::Number(n) if tool.read_only && n.as_f64() == Some(0.0) => {
            key == "limit" || shape["minimum"].as_f64().is_some_and(|least| least > 0.0)
        }
        _ => false,
    }
}

fn of_tool(name: &str, args: &mut Map<String, Value>) {
    let Some(tool) = spec(name) else { return };
    let Some(known) = tool.input_schema["properties"].as_object() else {
        return;
    };
    let needed = tool.input_schema["required"].as_array();
    args.retain(|key, value| {
        !known.contains_key(key)
            || needed.is_some_and(|needed| needed.iter().any(|n| n == key))
            || !says_nothing(tool, key, value)
    });
}

/// The calls inside a call: what each names as its tool, and its arguments.
fn inside(list: Option<&mut Value>, tool: &str, args: &str) {
    for item in list.and_then(Value::as_array_mut).into_iter().flatten() {
        let Some(name) = item[tool].as_str().map(str::to_owned) else {
            continue;
        };
        if let Some(Value::Object(args)) = item.get_mut(args) {
            of_tool(&name, args);
        }
    }
}

/// The arguments of a call to `name` without those that say nothing.
pub(crate) fn left_out(name: &str, mut args: Map<String, Value>) -> Map<String, Value> {
    match name {
        "use_tool" => {
            let used = args.get("tool").and_then(Value::as_str).map(str::trim);
            let used = used.unwrap_or_default().to_owned();
            if let Some(Value::Object(inner)) = args.get_mut("arguments") {
                *inner = left_out(&used, std::mem::take(inner));
            }
        }
        "batch" => inside(args.get_mut("ops"), "tool", "args"),
        "update_elements" => inside(args.get_mut("operations"), "op", "input"),
        _ => {}
    }
    of_tool(name, &mut args);
    args
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn kept(name: &str, args: Value) -> Value {
        let Value::Object(args) = args else {
            panic!("arguments are an object")
        };
        Value::Object(left_out(name, args))
    }

    #[test]
    fn a_check_of_a_whole_deck_names_no_slide() {
        let asked = json!({ "deck": "library/talk.deck", "slide": "", "severity": " " });
        assert_eq!(
            kept("lint_deck", asked),
            json!({ "deck": "library/talk.deck" })
        );
    }

    #[test]
    fn a_tool_that_looks_is_never_held_to_an_empty_argument() {
        for tool in crate::tools::specs().iter().filter(|t| t.read_only) {
            let needed = tool.input_schema["required"]
                .as_array()
                .cloned()
                .unwrap_or_default();
            let Some(known) = tool.input_schema["properties"].as_object() else {
                continue;
            };
            for empty in [json!(""), Value::Null] {
                let asked: Map<String, Value> =
                    known.keys().map(|k| (k.clone(), empty.clone())).collect();
                let left = left_out(&tool.name, asked);
                for key in left.keys() {
                    assert!(needed.iter().any(|n| n == key), "{} {key}", tool.name);
                }
            }
        }
    }

    #[test]
    fn a_tool_that_changes_something_keeps_a_text_that_is_cleared() {
        let asked = json!({ "deck": "", "slide": "s-1", "id": "e-1", "title": "", "xTitle": "", "legendPosition": "", "legend": null });
        assert_eq!(
            kept("set_chart_data", asked),
            json!({ "slide": "s-1", "id": "e-1", "title": "", "xTitle": "" })
        );
        let asked = json!({ "footer": "", "date": "", "deck": "library/talk.deck" });
        assert_eq!(
            kept("set_header_footer", asked),
            json!({ "footer": "", "deck": "library/talk.deck" })
        );
        // What a tool needs is its own to ask for.
        let asked = json!({ "slide": "", "notes": "" });
        assert_eq!(kept("set_notes", asked.clone()), asked);
    }

    #[test]
    fn what_names_nothing_is_left_out_of_what_is_made() {
        let asked = json!({ "title": "Talk", "outline": "# Talk", "theme": "", "project": "" });
        assert_eq!(
            kept("create_deck", asked),
            json!({ "title": "Talk", "outline": "# Talk" })
        );
        let asked = json!({ "layout": "", "after": "", "notes": "" });
        assert_eq!(kept("add_slide", asked), json!({ "notes": "" }));
    }

    #[test]
    fn a_call_inside_a_call_is_read_the_same_way() {
        let asked = json!({ "tool": "lint_deck", "arguments": { "slide": "" } });
        assert_eq!(
            kept("use_tool", asked),
            json!({ "tool": "lint_deck", "arguments": {} })
        );
        let asked = json!({ "ops": [{ "tool": "append", "args": { "note": "A", "markdown": "x", "under_heading": "" } }] });
        assert_eq!(
            kept("batch", asked),
            json!({ "ops": [{ "tool": "append", "args": { "note": "A", "markdown": "x" } }] })
        );
        let asked = json!({ "operations": [{ "op": "add_slide", "input": { "after": "" } }] });
        assert_eq!(
            kept("update_elements", asked),
            json!({ "operations": [{ "op": "add_slide", "input": {} }] })
        );
    }

    #[test]
    fn a_search_for_no_results_is_a_search() {
        let asked = json!({ "query": "tea", "limit": 0 });
        assert_eq!(kept("search", asked), json!({ "query": "tea" }));
        let asked = json!({ "slide": "1", "scale": 0, "step": 0 });
        assert_eq!(
            kept("render_slide", asked),
            json!({ "slide": "1", "step": 0 })
        );
    }

    #[test]
    fn what_a_tool_does_not_take_is_still_refused_by_it() {
        let asked = json!({ "query": "tea", "where": "" });
        assert_eq!(kept("search", asked.clone()), asked);
        assert_eq!(kept("no_such_tool", json!({ "a": "" })), json!({ "a": "" }));
    }
}
