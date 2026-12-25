//! A note as `read_note` tells it: what it is, then its words. A long note
//! comes in parts, cut at the end of a line, and each part says how to get the
//! next, so one page never fills an agent's memory and none of it is out of
//! reach.

use kasten_core::extract::{Heading, extract};
use kasten_core::frontmatter::{read_map, split};
use kasten_core::sections::section_span;
use kasten_core::{NoteFile, Result};
use serde_json::{Map, Value, json};

/// The most characters of a note's text in one answer.
const PART: usize = 24_000;
/// The most headings named when a note is cut.
const MOST_HEADINGS: usize = 60;

/// Which part of a note is wanted: the section under a heading, from a line on, so many lines.
#[derive(Debug, Clone, Default)]
pub(crate) struct Wanted {
    pub heading: Option<String>,
    pub from: Option<usize>,
    pub limit: Option<usize>,
}

/// Keys of the frontmatter that are told by a name of their own.
const TOLD: [&str; 11] = [
    "id",
    "title",
    "type",
    "tags",
    "props",
    "parent",
    "created",
    "updated",
    "locked",
    "children_order",
    "project",
];

/// The rest of the frontmatter: an icon, a cover, keys of other programs.
fn other_keys(prefix: &str) -> Map<String, Value> {
    let mut keys = read_map(prefix).unwrap_or_default();
    keys.retain(|key, value| !TOLD.contains(&key.as_str()) && !value.is_null());
    keys
}

fn is_empty(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::Array(list) => list.is_empty(),
        Value::Object(map) => map.is_empty(),
        Value::String(text) => text.is_empty(),
        _ => false,
    }
}

/// `out` without the keys that say nothing.
pub(crate) fn without_empty(mut out: Value) -> Value {
    if let Value::Object(map) = &mut out {
        map.retain(|_, value| !is_empty(value));
    }
    out
}

/// What the note is, for the first part of it.
fn about(note: &NoteFile) -> Value {
    let meta = &note.meta;
    without_empty(json!({
        "path": meta.path,
        "id": meta.id,
        "title": meta.title,
        "type": meta.kind,
        "tags": meta.tags,
        "props": meta.props,
        "parent": meta.parent,
        "locked": meta.locked.then_some(true),
        "hash": note.hash,
        "created": meta.created,
        "updated": meta.updated,
        "other": other_keys(split(&note.text).prefix),
    }))
}

/// The lines from `from` on that fit in one answer: where they end, and whether the last was cut inside.
fn fitting(lines: &[&str], from: usize, to: usize) -> (usize, bool) {
    let mut room = PART;
    let mut at = from;
    while at < to {
        let size = lines[at].len();
        if size > room {
            // One line longer than a whole part is given cut: nothing else could be done with it.
            return if at == from {
                (at + 1, true)
            } else {
                (at, false)
            };
        }
        room -= size;
        at += 1;
    }
    (at, false)
}

/// The headings of the note with their lines, for choosing where to read on.
fn headings(all: &[Heading]) -> Vec<String> {
    all.iter()
        .take(MOST_HEADINGS)
        .map(|h| {
            let marks = "#".repeat(usize::from(h.level));
            format!("{}: {marks} {}", h.line + 1, h.text)
        })
        .collect()
}

/// The part of `note` that is wanted.
pub(crate) fn part(note: &NoteFile, wanted: &Wanted) -> Result<Value> {
    let body = split(&note.text).body;
    let lines: Vec<&str> = body.split_inclusive('\n').collect();
    let section = match wanted.heading.as_deref().map(str::trim) {
        Some(heading) if !heading.is_empty() => section_span(body, heading)?,
        _ => 0..lines.len(),
    };
    // Lines are counted from 1 in the note's text, whatever part was asked for.
    let start = wanted
        .from
        .map_or(section.start, |from| from.saturating_sub(1))
        .max(section.start)
        .min(section.end);
    let most = wanted
        .limit
        .map_or(section.end, |limit| start.saturating_add(limit.max(1)))
        .min(section.end);
    let (end, inside) = fitting(&lines, start, most);
    let mut text = lines[start..end].concat();
    if inside {
        let cut = (0..=PART).rev().find(|at| text.is_char_boundary(*at));
        text.truncate(cut.unwrap_or_default());
    }
    let first = start == 0;
    let mut out = if first {
        about(note)
    } else {
        json!({ "path": note.meta.path, "title": note.meta.title, "hash": note.hash })
    };
    let whole = first && end == lines.len();
    if !whole {
        out["lines"] = json!(format!("{} to {end} of {}", start + 1, lines.len()));
    }
    out["body"] = json!(text);
    if inside {
        out["cut"] = json!("The last line is longer than one answer; only its beginning is here");
    }
    if end < section.end {
        out["next"] = json!({ "from": end + 1 });
        out["more"] = json!(format!(
            "This is not the end: call read_note again with from {}, or with one of the headings",
            end + 1
        ));
        out["headings"] = json!(headings(&extract(body).headings));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use kasten_core::{Kasten, NoteFile, ulid_at};

    use super::*;

    fn note(body: &str) -> NoteFile {
        let dir = std::env::temp_dir().join(format!(
            "kasten-mcp-part-{}",
            ulid_at(kasten_core::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join(".kasten")).unwrap();
        std::fs::create_dir_all(dir.join("library")).unwrap();
        let text = format!("---\ntitle: Long\ntype: page\nicon: 🌱\nmy-key: 3\n---\n{body}");
        std::fs::write(dir.join("library/long.md"), text).unwrap();
        let note = Kasten::open(&dir).unwrap().read("library/long.md").unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        note
    }

    #[test]
    fn a_short_note_comes_whole_with_its_frontmatter_once() {
        let told = part(&note("One.\n\nTwo.\n"), &Wanted::default()).unwrap();
        assert_eq!(told["body"], "One.\n\nTwo.\n");
        assert_eq!(told["other"], json!({"icon": "🌱", "my-key": 3}));
        for key in ["next", "lines", "frontmatter", "tags", "props", "locked"] {
            assert!(told.get(key).is_none(), "{key}: {told}");
        }
    }

    #[test]
    fn a_long_note_is_read_to_its_end_in_parts_that_end_at_a_line() {
        let line = "Näher betrachtet ist jeder Satz gleich lang. ".repeat(4);
        let body: String = (0..600).map(|n| format!("{n} {line}\n")).collect();
        let note = note(&format!("# Start\n{body}## End\nLast.\n"));
        let mut wanted = Wanted::default();
        let (mut read, mut parts) = (String::new(), 0);
        loop {
            let told = part(&note, &wanted).unwrap();
            let text = told["body"].as_str().unwrap();
            assert!(text.len() <= PART && text.ends_with('\n'));
            assert_eq!(told.get("title").is_some(), true);
            read.push_str(text);
            parts += 1;
            match told["next"]["from"].as_u64() {
                Some(from) => wanted.from = Some(from as usize),
                None => break,
            }
        }
        assert!(parts > 3);
        assert_eq!(read, split(&note.text).body);
        // Or straight to a heading, or to a few lines.
        let end = part(
            &note,
            &Wanted {
                heading: Some("End".into()),
                ..Wanted::default()
            },
        )
        .unwrap();
        assert_eq!(end["body"], "## End\nLast.\n");
        assert!(end.get("next").is_none(), "{end}");
        let few = part(
            &note,
            &Wanted {
                from: Some(2),
                limit: Some(2),
                ..Wanted::default()
            },
        )
        .unwrap();
        assert_eq!(few["lines"], "2 to 3 of 603");
        assert_eq!(few["next"]["from"], 4);
        assert_eq!(few["headings"][1], "602: ## End");
    }
}
