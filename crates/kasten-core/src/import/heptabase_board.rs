//! A Heptabase whiteboard as a board: its sections, cards, texts and
//! connections where they were.

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value, json};

use super::heptabase::{Backup, text};
use super::prosemirror::content_markdown;
use crate::board::{Canvas, EXTRAS};
use crate::error::Result;

fn number(v: &Value, key: &str) -> Option<i64> {
    v.get(key).and_then(Value::as_f64).map(|n| n.round() as i64)
}

/// Heptabase's colour names as JSON Canvas's colour presets.
fn color(v: &Value) -> Option<&'static str> {
    match text(v, "color")? {
        "red" => Some("1"),
        "orange" | "brown" => Some("2"),
        "yellow" => Some("3"),
        "green" => Some("4"),
        "blue" | "cyan" => Some("5"),
        "purple" | "pink" => Some("6"),
        _ => None,
    }
}

/// A node at a whiteboard item's place, with a size when it has none.
fn placed(item: &Value, id: &str, kind: &str, size: (i64, i64)) -> Map<String, Value> {
    let mut node = Map::new();
    node.insert("id".to_owned(), json!(id));
    node.insert("type".to_owned(), json!(kind));
    node.insert("x".to_owned(), json!(number(item, "x").unwrap_or(0)));
    node.insert("y".to_owned(), json!(number(item, "y").unwrap_or(0)));
    node.insert(
        "width".to_owned(),
        json!(number(item, "width").unwrap_or(size.0)),
    );
    node.insert(
        "height".to_owned(),
        json!(number(item, "height").unwrap_or(size.1)),
    );
    if let Some(color) = color(item) {
        node.insert("color".to_owned(), json!(color));
    }
    node
}

/// Everything on the whiteboard `id`, to tell one state of it from another.
pub(super) fn held(backup: &Backup, id: &str) -> String {
    [
        &backup.sections,
        &backup.instances,
        &backup.texts,
        &backup.connections,
    ]
    .iter()
    .flat_map(|list| list.iter())
    .filter(|v| text(v, "whiteboardId") == Some(id))
    .map(Value::to_string)
    .collect::<Vec<_>>()
    .join("\n")
}

/// The whiteboard `id`, called `name`. `path_of` gives a card's place in the
/// vault, `title_of` its title, by its id in Heptabase.
pub(super) fn canvas(
    backup: &Backup,
    id: &str,
    name: &str,
    path_of: &dyn Fn(&str) -> Option<String>,
    title_of: &dyn Fn(&str) -> Option<String>,
) -> Result<String> {
    let on = |v: &&Value| text(v, "whiteboardId") == Some(id);
    let mut nodes: Vec<Value> = Vec::new();
    for section in backup.sections.iter().filter(on) {
        let Some(sid) = text(section, "id") else {
            continue;
        };
        let mut node = placed(section, sid, "group", (600, 400));
        if let Some(label) = text(section, "title").filter(|t| !t.trim().is_empty()) {
            node.insert("label".to_owned(), json!(label));
        }
        nodes.push(Value::Object(node));
    }
    // Connections name a card's place on the board, or the card itself.
    let mut here: HashSet<String> = HashSet::new();
    let mut place_of: HashMap<&str, &str> = HashMap::new();
    for instance in backup.instances.iter().filter(on) {
        let (Some(iid), Some(card)) = (text(instance, "id"), text(instance, "cardId")) else {
            continue;
        };
        let Some(path) = path_of(card) else { continue };
        let mut node = placed(instance, iid, "file", (360, 240));
        node.insert("file".to_owned(), json!(path));
        nodes.push(Value::Object(node));
        here.insert(iid.to_owned());
        place_of.insert(card, iid);
    }
    for item in backup.texts.iter().filter(on) {
        let Some(tid) = text(item, "id") else {
            continue;
        };
        let words = content_markdown(item.get("content").unwrap_or(&Value::Null), title_of);
        let mut node = placed(item, tid, "text", (240, 80));
        node.insert("text".to_owned(), json!(words.trim_end()));
        nodes.push(Value::Object(node));
        here.insert(tid.to_owned());
    }
    let end = |key: &str, c: &Value| {
        let id = text(c, key)?;
        if here.contains(id) {
            Some(id.to_owned())
        } else {
            place_of.get(id).map(|p| (*p).to_owned())
        }
    };
    let edges: Vec<Value> = backup
        .connections
        .iter()
        .filter(on)
        .filter_map(|c| {
            let (from, to) = (end("beginId", c)?, end("endId", c)?);
            let mut edge = Map::new();
            edge.insert("id".to_owned(), json!(text(c, "id").unwrap_or("edge")));
            edge.insert("fromNode".to_owned(), json!(from));
            edge.insert("toNode".to_owned(), json!(to));
            if text(c, "type") == Some("line") {
                edge.insert("toEnd".to_owned(), json!("none"));
            }
            if let Some(color) = color(c) {
                edge.insert("color".to_owned(), json!(color));
            }
            Some(Value::Object(edge))
        })
        .collect();
    let doc = json!({"nodes": nodes, "edges": edges, EXTRAS: {"title": name}});
    Ok(Canvas::from_value(doc)?.to_text())
}
