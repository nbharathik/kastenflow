//! The `widget` tool's calls in words for the person, as the chat shows them: "Added the widget
//! “Water” to “Health”", and what a call set out to do.

use serde_json::Value;

use crate::latex_words::Told;

/// The tool of this file.
pub const TOOL: &str = "widget";

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default().trim()
}

/// A page as the person would name it: a title as given, a path as its file name.
fn page(reference: &str) -> String {
    let last = reference.rsplit('/').next().unwrap_or_default();
    match kasten_core::note_name::without_ending(last) {
        "" => "the page".to_owned(),
        name => format!("“{name}”"),
    }
}

/// The widget a call is about: the first line of a new one, or what it is called.
fn widget(input: &Value) -> String {
    let named = match text(input, "block") {
        // Written whole, or named by its place: the first line that is no fence says what it is.
        "" => text(input, "widget")
            .lines()
            .map(str::trim)
            .find(|l| !l.is_empty() && !l.starts_with("```") && !l.starts_with("~~~"))
            .map_or("", |l| {
                l.split_once(':').map_or(l, |(_, title)| title.trim())
            }),
        id if id
            .strip_prefix('b')
            .is_some_and(|n| n.parse::<u32>().is_ok()) =>
        {
            ""
        }
        title => title,
    };
    if named.is_empty() {
        return "a widget".to_owned();
    }
    let short: String = named.chars().take(60).collect();
    format!("the widget “{short}”")
}

/// What a call set out to do, in words that follow "Could not" or "Waiting for review:".
pub fn action(name: &str, input: &Value) -> Option<String> {
    if name != TOOL {
        return None;
    }
    let (widget, page) = (widget(input), page(text(input, "note")));
    Some(match text(input, "action") {
        "help" => "read how to write a widget".to_owned(),
        "list" => format!("look at the widgets of {page}"),
        "add" => format!("add {widget} to {page}"),
        "remove" => format!("take {widget} out of {page}"),
        _ => format!("change {widget} in {page}"),
    })
}

/// How a finished call went (`value` is what the tool answered); none for another tool.
pub fn told(name: &str, input: &Value, value: &Value) -> Option<Told> {
    if name != TOOL {
        return None;
    }
    let done = &value["result"];
    let title = match text(done, "title") {
        "" => page(text(input, "note")),
        title => format!("“{title}”"),
    };
    let widget = widget(input);
    let summary = match text(input, "action") {
        "help" => "Read how to write a widget".to_owned(),
        "list" => match value["widgets"].as_array().map_or(0, Vec::len) {
            1 => format!("Looked at the widget of {title}"),
            n => format!("Looked at the {n} widgets of {title}"),
        },
        "add" => format!("Added {widget} to {title}"),
        "remove" => format!("Took {widget} out of {title}"),
        _ => format!("Changed {widget} in {title}"),
    };
    let path = text(done, "path");
    let paths = (!path.is_empty()).then(|| path.to_owned());
    Some(Told {
        summary,
        paths: paths.into_iter().collect(),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn calls_read_as_a_person_would_say_them() {
        let add = json!({"action": "add", "note": "library/water.md", "widget": "```widget\ncounter: Tea\n```"});
        assert_eq!(
            action("widget", &add).as_deref(),
            Some("add the widget “Tea” to “water”")
        );
        let done =
            json!({"status": "done", "result": {"path": "library/water.md", "title": "Water"}});
        let said = told("widget", &add, &done).unwrap();
        assert_eq!(said.summary, "Added the widget “Tea” to “Water”");
        assert_eq!(said.paths, ["library/water.md"]);
        let change =
            json!({"action": "change", "note": "Water", "block": "b3", "set": {"value": 1}});
        assert_eq!(
            told("widget", &change, &done).unwrap().summary,
            "Changed a widget in “Water”"
        );
        for name in ["help", "list", "add", "change", "remove"] {
            let input = json!({ "action": name });
            assert!(!action("widget", &input).unwrap().contains('_'));
            assert!(
                !told("widget", &input, &json!({}))
                    .unwrap()
                    .summary
                    .is_empty()
            );
        }
        assert!(action("search", &json!({})).is_none());
        assert!(told("search", &json!({}), &json!({})).is_none());
    }
}
