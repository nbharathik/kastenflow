//! A board read as an outline, for an agent that wants its structure in few
//! words: sections as headings, what is in each as bullets in reading order
//! (top to bottom, left to right), then the arrows. Each line ends with the
//! node's id, so the next step can name it.

use std::collections::HashMap;

use super::arrange::held;
use super::geometry::Rect;
use super::view::{BoardView, NodeView};

/// The longest a name is kept, where an arrow says it again.
const LONGEST: usize = 80;
/// The longest line of a sticky, and the most lines of one; what is left out is counted.
const LONGEST_LINE: usize = 500;
const MOST_LINES: usize = 60;

fn rect(node: &NodeView) -> Rect {
    Rect::at((node.x, node.y), (node.width, node.height))
}

fn area(node: &NodeView) -> i64 {
    node.width.saturating_mul(node.height)
}

fn cut(text: &str, longest: usize) -> String {
    let mut out: String = text.chars().take(longest).collect();
    if text.chars().count() > longest {
        out.push('…');
    }
    out
}

/// What the node says or shows, first line only.
fn name(node: &NodeView, longest: usize) -> String {
    let said = node
        .title
        .as_deref()
        .or(node.label.as_deref())
        .or(node.text.as_deref())
        .or(node.url.as_deref())
        .or(node.file.as_deref())
        .map(|text| text.trim().lines().next().unwrap_or("").trim())
        .filter(|text| !text.is_empty())
        .unwrap_or("(empty)");
    cut(said, longest)
}

fn bullet(node: &NodeView) -> String {
    let what = match (node.kind.as_str(), &node.shape, &node.file) {
        ("text", Some(shape), _) => format!("{shape} shape"),
        ("text", None, _) if node.draw.is_some() => "pen stroke".to_owned(),
        ("text", None, _) => "sticky".to_owned(),
        ("file", _, Some(file)) => format!("card, {file}"),
        (kind, _, _) => kind.to_owned(),
    };
    let lock = if node.locked { ", locked" } else { "" };
    let mut out = format!(
        "- {} ({what}{lock}) [{}]",
        name(node, LONGEST_LINE),
        node.id
    );
    // The other lines of a sticky or a shape, under it.
    if node.kind == "text" && node.title.is_none() {
        let words = node.text.as_deref().unwrap_or("").trim();
        let more: Vec<&str> = words
            .lines()
            .skip(1)
            .filter(|line| !line.trim().is_empty())
            .collect();
        for line in more.iter().take(MOST_LINES) {
            out.push_str("\n  ");
            out.push_str(&cut(line.trim_end(), LONGEST_LINE));
        }
        if more.len() > MOST_LINES {
            out.push_str(&format!(
                "\n  … {} more lines, in the board itself",
                more.len() - MOST_LINES
            ));
        }
    }
    out
}

/// The board as Markdown.
pub fn outline(view: &BoardView) -> String {
    let nodes = &view.nodes;
    // The smallest section that holds each node. Of two sections of one size
    // the earlier holds the later, so a ring cannot form.
    let mut parent: HashMap<&str, &str> = HashMap::new();
    for (i, node) in nodes.iter().enumerate() {
        let best = nodes
            .iter()
            .enumerate()
            .filter(|(j, g)| {
                g.kind == "group"
                    && g.id != node.id
                    && held(rect(g), rect(node))
                    && (node.kind != "group"
                        || area(g) > area(node)
                        || (area(g) == area(node) && *j < i))
            })
            .min_by_key(|(_, g)| area(g));
        if let Some((_, group)) = best {
            parent.insert(node.id.as_str(), group.id.as_str());
        }
    }
    let mut children: HashMap<Option<&str>, Vec<&NodeView>> = HashMap::new();
    for node in nodes {
        children
            .entry(parent.get(node.id.as_str()).copied())
            .or_default()
            .push(node);
    }
    for list in children.values_mut() {
        list.sort_by_key(|node| (node.y, node.x));
    }

    let mut out = format!("# {}\n", view.title);
    let top = children.get(&None).cloned().unwrap_or_default();
    let (sections, loose): (Vec<&NodeView>, Vec<&NodeView>) =
        top.into_iter().partition(|node| node.kind == "group");
    for section in &sections {
        write_section(&mut out, section, &children, 2);
    }
    if !loose.is_empty() {
        if !sections.is_empty() {
            out.push_str("\n## Not in a section\n");
        } else {
            out.push('\n');
        }
        for node in loose {
            out.push_str(&bullet(node));
            out.push('\n');
        }
    }
    if !view.edges.is_empty() {
        out.push_str("\n## Arrows\n");
        let called: HashMap<&str, String> = nodes
            .iter()
            .map(|node| (node.id.as_str(), name(node, LONGEST)))
            .collect();
        let of = |id: &str| called.get(id).cloned().unwrap_or_else(|| id.to_owned());
        for edge in &view.edges {
            let label = edge
                .label
                .as_deref()
                .map_or(String::new(), |l| format!(": {l}"));
            out.push_str(&format!(
                "- {} -> {}{label} [{}]\n",
                of(&edge.from),
                of(&edge.to),
                edge.id
            ));
        }
    }
    out
}

fn write_section(
    out: &mut String,
    section: &NodeView,
    children: &HashMap<Option<&str>, Vec<&NodeView>>,
    level: usize,
) {
    let marks = "#".repeat(level.min(6));
    let fold = if section.collapsed { ", folded" } else { "" };
    let lock = if section.locked { ", locked" } else { "" };
    out.push_str(&format!(
        "\n{marks} {} (section{fold}{lock}) [{}]\n",
        name(section, LONGEST),
        section.id
    ));
    let inside = children
        .get(&Some(section.id.as_str()))
        .cloned()
        .unwrap_or_default();
    for node in inside.iter().filter(|node| node.kind != "group") {
        out.push_str(&bullet(node));
        out.push('\n');
    }
    for nested in inside.iter().filter(|node| node.kind == "group") {
        write_section(out, nested, children, level + 1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::view::EdgeView;

    fn node(id: &str, kind: &str, at: (i64, i64), size: (i64, i64), words: &str) -> NodeView {
        let mut node = NodeView {
            id: id.into(),
            kind: kind.into(),
            x: at.0,
            y: at.1,
            width: size.0,
            height: size.1,
            ..NodeView::default()
        };
        match kind {
            "group" => node.label = Some(words.into()),
            _ => node.text = Some(words.into()),
        }
        node
    }

    #[test]
    fn sections_hold_their_nodes_in_reading_order_and_arrows_come_last() {
        let view = BoardView {
            path: "library/t.canvas".into(),
            title: "Plan".into(),
            nodes: vec![
                node("g", "group", (0, 0), (700, 300), "Ideas"),
                node("b", "text", (340, 80), (260, 120), "Second"),
                node("a", "text", (40, 80), (260, 120), "First"),
                node("c", "text", (2000, 0), (260, 120), "Alone"),
            ],
            edges: vec![EdgeView {
                id: "e".into(),
                from: "a".into(),
                to: "b".into(),
                label: Some("then".into()),
                color: None,
                from_side: None,
                to_side: None,
                from_end: None,
                to_end: None,
                line: None,
                dash: false,
            }],
            source: None,
        };
        let text = outline(&view);
        let first = text.find("First").unwrap();
        assert!(text.find("## Ideas (section) [g]").unwrap() < first);
        assert!(first < text.find("Second").unwrap());
        assert!(text.find("## Not in a section").unwrap() > text.find("Second").unwrap());
        assert!(text.ends_with("- First -> Second: then [e]\n"), "{text}");
    }

    #[test]
    fn every_line_of_a_sticky_is_there() {
        let view = BoardView {
            path: "library/t.canvas".into(),
            title: "Plan".into(),
            nodes: vec![node("s", "text", (0, 0), (9, 9), "One\n\n- two\n  - three")],
            edges: Vec::new(),
            source: None,
        };
        assert_eq!(
            outline(&view),
            "# Plan\n\n- One (sticky) [s]\n  - two\n    - three\n"
        );
    }
}
