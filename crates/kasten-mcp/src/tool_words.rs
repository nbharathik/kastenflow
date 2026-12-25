//! A tool call in words for the person: what it set out to do ("edit the page
//! “Plan”"), and what an agent is doing while it runs ("Changing “Plan”").
//! What an agent is doing is kept in a file others read, so it carries names
//! of pages and never text that goes into them.

use kasten_core::Kasten;
use serde_json::{Map, Value};

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default().trim()
}

fn quoted(name: &str) -> String {
    format!("“{}”", name.trim())
}

fn count(n: usize, what: &str) -> String {
    format!("{n} {what}{}", if n == 1 { "" } else { "s" })
}

fn tags(input: &Value) -> String {
    let tags = input["tags"].as_array().into_iter().flatten();
    let tags: Vec<String> = tags
        .filter_map(Value::as_str)
        .map(|t| format!("#{}", t.trim_start_matches('#')))
        .collect();
    tags.join(" ")
}

fn len(value: &Value) -> usize {
    value.as_array().map_or(0, Vec::len)
}

/// At most `max` characters, on one line.
fn clip(words: &str, max: usize) -> String {
    let line = words.lines().next().unwrap_or_default().trim();
    match line.char_indices().nth(max) {
        Some((at, _)) => format!("{}…", &line[..at]),
        None => line.to_owned(),
    }
}

/// What the call set out to do: "create card “X”", in words that follow "Could not".
pub fn action(name: &str, input: &Value) -> String {
    // The tools with words of their own, beside the tools themselves.
    let own = crate::decks::words::action(name, input)
        .or_else(|| crate::diagram_words::action(name, input))
        .or_else(|| crate::latex_words::action(name, input))
        .or_else(|| crate::smart_words::action(name, input))
        .or_else(|| crate::studio_words::action(name, input))
        .or_else(|| crate::widget_words::action(name, input))
        .or_else(|| crate::animation_words::action(name, input))
        .or_else(|| crate::parity_words::action(name, input));
    if let Some(words) = own {
        return words;
    }
    let note = quoted(text(input, "note"));
    let board = quoted(text(input, "board"));
    let or = |key: &str, default: &str| match text(input, key) {
        "" => default.to_owned(),
        given => given.to_owned(),
    };
    match name {
        "search" => format!("search for {}", quoted(text(input, "query"))),
        "read_note" => format!("read {note}"),
        "query_tag" => format!("read #{}", text(input, "tag").trim_start_matches('#')),
        "get_journal" => format!("read the journal for {}", or("date", "today")),
        "get_history" => format!("read the history of {note}"),
        "read_board" => format!("read the board {board}"),
        "capture" => format!("capture {}", quoted(&clip(text(input, "markdown"), 60))),
        "create_note" => format!(
            "create {} {}",
            or("type", "note"),
            quoted(text(input, "title"))
        ),
        "append" => format!("add to {note}"),
        "replace_section" => format!("replace “{}” in {note}", text(input, "heading")),
        "update_props" => format!("set properties of {note}"),
        "add_tags" => format!("tag {note} {}", tags(input)),
        "remove_tags" => format!("remove {} from {note}", tags(input)),
        "rename_note" => format!("rename {note} to {}", quoted(text(input, "title"))),
        "move_note" => format!("move {note} to {}", or("project", "the library")),
        "journal_append" => match text(input, "project") {
            "" => format!("add to the journal for {}", or("date", "today")),
            project => format!(
                "add to the journal of {project} for {}",
                or("date", "today")
            ),
        },
        "batch" => format!("make {} as one batch", count(len(&input["ops"]), "change")),
        "trash_note" => format!("move {note} to the trash"),
        "propose_edit" => format!("rewrite {note}"),
        "update_tag_schema" => format!(
            "change the schema of #{}",
            text(input, "tag").trim_start_matches('#')
        ),
        "create_board" => format!("create the board {}", quoted(text(input, "title"))),
        "add_to_board" => format!("put {} on {board}", count(len(&input["notes"]), "card")),
        "connect" => format!(
            "connect {} to {} on {board}",
            quoted(text(input, "from")),
            quoted(text(input, "to"))
        ),
        "group_on_board" => format!("group nodes as {} on {board}", quoted(text(input, "title"))),
        // list_notes, list_tags, list_boards.
        other => other.replace('_', " "),
    }
}

/// What an agent does while a call runs, and the file it is about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Doing {
    pub words: String,
    pub path: Option<String>,
}

/// Arguments that name things: the only ones whose text may be told on.
const NAMES: [&str; 20] = [
    "note",
    "parent",
    "title",
    "board",
    "deck",
    "diagram",
    "project",
    "doc",
    "page",
    "file",
    "path",
    "tag",
    "name",
    "collection",
    "view",
    "date",
    "type",
    "template",
    "kind",
    "format",
];

/// The input with its names and the length of its lists, and none of its text.
fn names_only(input: &Value) -> Value {
    let Some(given) = input.as_object() else {
        return Value::Object(Map::new());
    };
    let mut out = Map::new();
    for (key, value) in given {
        let kept = match value {
            Value::Bool(_) | Value::Number(_) => value.clone(),
            Value::Array(list) => Value::Array(vec![Value::Null; list.len()]),
            Value::String(name) if NAMES.contains(&key.as_str()) => clip(name, 80).into(),
            _ => continue,
        };
        out.insert(key.clone(), kept);
    }
    Value::Object(out)
}

/// The file a call is about, by the first argument that names one.
fn file_of(kasten: &Kasten, input: &Value) -> Option<(&'static str, String)> {
    let found = |key: &'static str, path: kasten_core::Result<String>| Some((key, path.ok()?));
    match () {
        _ if !text(input, "note").is_empty() => found("note", kasten.resolve(text(input, "note"))),
        _ if !text(input, "board").is_empty() => {
            found("board", kasten.resolve_board(text(input, "board")))
        }
        _ if !text(input, "deck").is_empty() => {
            found("deck", kasten.resolve_deck(text(input, "deck")))
        }
        _ if !text(input, "diagram").is_empty() => {
            found("diagram", kasten.resolve_diagram(text(input, "diagram")))
        }
        _ if !text(input, "page").is_empty() => found("page", kasten.resolve(text(input, "page"))),
        _ => None,
    }
}

/// The -ing form of the verbs the tools' words start with.
fn ing(verb: &str) -> String {
    match verb {
        "put" | "set" | "swap" | "tag" => {
            let last = &verb[verb.len() - 1..];
            format!("{verb}{last}ing")
        }
        "see" => "seeing".to_owned(),
        _ => match verb.strip_suffix('e') {
            Some(stem) => format!("{stem}ing"),
            None => format!("{verb}ing"),
        },
    }
}

fn upper_first(words: &str) -> String {
    let mut chars = words.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

/// What an agent does while it calls `name` with `input`. A page is named by its title, whatever the call names it by.
pub fn doing(kasten: &Kasten, name: &str, input: &Value) -> Doing {
    let mut names = names_only(input);
    let found = file_of(kasten, input);
    if let Some((key, path)) = &found
        && kasten_core::note_name::is_note(path)
        && let Ok(note) = kasten.read(path)
    {
        names[*key] = clip(&note.meta.title, 80).into();
    }
    let note = quoted(text(&names, "note"));
    let words = match name {
        "search" => "Searching the vault".to_owned(),
        "capture" => "Adding to the inbox".to_owned(),
        "server_status" => "Looking how the server is doing".to_owned(),
        "read_note" | "read_page_blocks" => format!("Reading {note}"),
        "edit_page" | "append" | "replace_section" | "propose_edit" | "update_props"
        | "set_note_meta" => format!("Changing {note}"),
        "add_tags" | "remove_tags" => format!("Changing the tags of {note}"),
        "connect" | "group_on_board" => {
            format!("Changing the board {}", quoted(text(&names, "board")))
        }
        "rename_tag" => "Renaming a tag".to_owned(),
        "add_reference" => "Adding a reference".to_owned(),
        "diagram_find_shapes" => "Looking for diagram shapes".to_owned(),
        _ => {
            let words = action(name, &names);
            let (verb, rest) = words.split_once(' ').unwrap_or((&words, ""));
            upper_first(format!("{} {rest}", ing(verb)).trim_end())
        }
    };
    // A name that was not given leaves empty quotes: the plain words then.
    let words = if words.contains("“”") {
        "Working in the vault".to_owned()
    } else {
        words
    };
    Doing {
        words,
        path: found.map(|(_, path)| path),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn says_what_is_being_done_with_names_and_never_with_text() {
        let dir = std::env::temp_dir().join(format!(
            "kasten-mcp-words-{}",
            kasten_core::ulid_at(kasten_core::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join(".kasten")).unwrap();
        std::fs::create_dir_all(dir.join("library")).unwrap();
        std::fs::write(
            dir.join("library/plan.md"),
            "---\ntitle: The plan\n---\nText\n",
        )
        .unwrap();
        let kasten = Kasten::open(&dir).unwrap();
        let words = |name: &str, input: Value| doing(&kasten, name, &input);
        let plan = Some("library/plan.md".to_owned());

        // Named by its path, told by its title.
        let on = words("edit_page", json!({"note": "library/plan.md", "steps": []}));
        assert_eq!(
            (on.words.as_str(), &on.path),
            ("Changing “The plan”", &plan)
        );
        let on = words("read_note", json!({"note": "The plan"}));
        assert_eq!((on.words.as_str(), &on.path), ("Reading “The plan”", &plan));
        assert_eq!(
            words("set_parent", json!({"note": "The plan", "parent": "Home"})).words,
            "Putting “The plan” inside “Home”"
        );
        assert_eq!(words("list_tags", json!({})).words, "Listing tags");
        assert_eq!(words("append", json!({})).words, "Working in the vault");

        // No tool tells the text it was given, whichever argument holds it.
        for spec in crate::tools::specs() {
            let mut input = json!({"note": "The plan"});
            for key in [
                "markdown", "query", "text", "heading", "body", "value", "from", "to",
            ] {
                input[key] = json!("a secret");
            }
            let told = words(&spec.name, input).words;
            assert!(!told.contains("secret"), "{}: {told}", spec.name);
            assert!(!told.is_empty(), "{}", spec.name);
        }
        drop(kasten);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
