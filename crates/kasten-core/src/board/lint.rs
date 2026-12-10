//! Checking a board for an agent that wants to see its own work: nodes that
//! overlap, sections that cut through a node or hold nothing, words that do
//! not fit, and what Obsidian and other JSON Canvas readers would trip on
//! (arrows to nodes that are not there, unknown colours, sides and ends,
//! files outside the vault, links that are not web addresses). It reads the
//! board as `BoardView` shows it and changes nothing.

use std::collections::{BTreeMap, HashSet};

use serde::Serialize;

use super::arrange::held;
use super::checks::{colour, end, side, web_address};
use super::files::plain;
use super::geometry::Rect;
use super::text_fit::needed_height;
use super::view::{BoardView, NodeView};

/// How many findings of one kind are listed; the count says how many there are.
const LISTED: usize = 20;
/// Overlaps under this many pixels on a side are touching, not overlapping.
const TOUCH: i64 = 2;

/// One thing to fix, or to know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Finding {
    /// `overlap`, `straddle`, `empty_section`, `cut_off`, `missing_file` or `spec`.
    pub kind: &'static str,
    /// `error` (a JSON Canvas reader fails), `warning` (it looks wrong) or `info`.
    pub severity: &'static str,
    /// The nodes (or arrows) it is about, by id.
    pub nodes: Vec<String>,
    pub message: String,
}

/// What `lint` found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Lint {
    /// Nothing of severity `error` or `warning`.
    pub ok: bool,
    /// How many findings of each kind there are, listed or not.
    pub counts: BTreeMap<&'static str, usize>,
    pub findings: Vec<Finding>,
}

fn rect(node: &NodeView) -> Rect {
    Rect::at((node.x, node.y), (node.width, node.height))
}

/// What a node is called in a sentence.
fn called(node: &NodeView) -> String {
    let name = node
        .title
        .as_deref()
        .or(node.label.as_deref())
        .or(node.text.as_deref())
        .or(node.url.as_deref())
        .map(|name| name.lines().next().unwrap_or("").trim())
        .filter(|name| !name.is_empty());
    match name {
        Some(name) if name.chars().count() > 30 => {
            format!("“{}…”", name.chars().take(30).collect::<String>())
        }
        Some(name) => format!("“{name}”"),
        None => format!("the {} {}", node.kind, node.id),
    }
}

fn overlaps(a: Rect, b: Rect) -> bool {
    a.right().min(b.right()) - a.x.max(b.x) > TOUCH
        && a.bottom().min(b.bottom()) - a.y.max(b.y) > TOUCH
}

#[derive(Default)]
struct Found {
    all: Vec<Finding>,
    counts: BTreeMap<&'static str, usize>,
}

impl Found {
    fn add(
        &mut self,
        kind: &'static str,
        severity: &'static str,
        nodes: Vec<String>,
        message: String,
    ) {
        let count = self.counts.entry(kind).or_default();
        *count += 1;
        if *count <= LISTED {
            self.all.push(Finding {
                kind,
                severity,
                nodes,
                message,
            });
        }
    }
}

/// The findings for `view`.
pub fn lint(view: &BoardView) -> Lint {
    let mut found = Found::default();
    let nodes = &view.nodes;
    let ids: HashSet<&str> = nodes.iter().map(|node| node.id.as_str()).collect();
    if ids.len() < nodes.len() {
        found.add(
            "spec",
            "error",
            vec![],
            "Two nodes share an id; JSON Canvas needs every id to be its own".to_owned(),
        );
    }
    for node in nodes {
        node_spec(node, &mut found);
    }
    for edge in &view.edges {
        for (what, node) in [("starts at", &edge.from), ("ends at", &edge.to)] {
            if !ids.contains(node.as_str()) {
                found.add(
                    "spec",
                    "error",
                    vec![edge.id.clone()],
                    format!(
                        "The arrow {} {what} a node that is not on the board",
                        edge.id
                    ),
                );
            }
        }
        let bad_side = [&edge.from_side, &edge.to_side]
            .into_iter()
            .flatten()
            .any(|s| side(s).is_err());
        let bad_end = [&edge.from_end, &edge.to_end]
            .into_iter()
            .flatten()
            .any(|e| end(e).is_err());
        let bad_colour = edge.color.as_deref().is_some_and(|c| colour(c).is_err());
        if bad_side || bad_end || bad_colour {
            found.add(
                "spec",
                "warning",
                vec![edge.id.clone()],
                format!(
                    "The arrow {} has a side, end or colour JSON Canvas does not know",
                    edge.id
                ),
            );
        }
    }

    let solid = |node: &&NodeView| node.kind != "group" && node.draw.is_none();
    let things: Vec<&NodeView> = nodes.iter().filter(solid).collect();
    for (i, a) in things.iter().enumerate() {
        for b in &things[i + 1..] {
            if overlaps(rect(a), rect(b)) {
                found.add(
                    "overlap",
                    "warning",
                    vec![a.id.clone(), b.id.clone()],
                    format!(
                        "{} and {} overlap; move one, or lay the nodes out with the arrange step",
                        called(a),
                        called(b)
                    ),
                );
            }
        }
    }

    for group in nodes
        .iter()
        .filter(|node| node.kind == "group" && !node.collapsed)
    {
        let outer = rect(group);
        let mut inside = 0;
        for other in nodes.iter().filter(|other| other.id != group.id) {
            let inner = rect(other);
            if held(outer, inner) {
                inside += 1;
            } else if overlaps(outer, inner) && !held(inner, outer) && other.draw.is_none() {
                found.add(
                    "straddle",
                    "warning",
                    vec![group.id.clone(), other.id.clone()],
                    format!(
                        "{} crosses the edge of the section {}; move it wholly in or out, or resize the section to hold it",
                        called(other),
                        called(group)
                    ),
                );
            }
        }
        if inside == 0 {
            found.add(
                "empty_section",
                "info",
                vec![group.id.clone()],
                format!("The section {} holds nothing", called(group)),
            );
        }
    }

    for node in nodes
        .iter()
        .filter(|node| node.kind == "text" && node.draw.is_none())
    {
        let text = node.text.as_deref().unwrap_or("");
        let needed = needed_height(text, node.width, node.shape.as_deref());
        if needed > node.height + node.height / 10 {
            found.add(
                "cut_off",
                "warning",
                vec![node.id.clone()],
                format!(
                    "{} is {} px tall and its words need about {needed}; make it taller or use the fit step",
                    called(node),
                    node.height
                ),
            );
        }
    }

    let ok = !found
        .all
        .iter()
        .any(|f| matches!(f.severity, "error" | "warning"));
    Lint {
        ok,
        counts: found.counts,
        findings: found.all,
    }
}

/// What one node needs to be valid JSON Canvas, and to show something.
fn node_spec(node: &NodeView, found: &mut Found) {
    let one = vec![node.id.clone()];
    if !matches!(node.kind.as_str(), "text" | "file" | "link" | "group") {
        found.add(
            "spec",
            "warning",
            one.clone(),
            format!(
                "The node {} is of the type “{}”, which JSON Canvas readers other than KastenFlow may not show",
                node.id, node.kind
            ),
        );
    }
    if node.width <= 0 || node.height <= 0 {
        found.add(
            "spec",
            "warning",
            one.clone(),
            format!("{} has no width or height, or a negative one", called(node)),
        );
    }
    if node.color.as_deref().is_some_and(|c| colour(c).is_err()) {
        found.add(
            "spec",
            "warning",
            one.clone(),
            format!(
                "{} has a colour that is not 1 to 6 or #rrggbb",
                called(node)
            ),
        );
    }
    if node.missing {
        found.add(
            "missing_file",
            "warning",
            one.clone(),
            format!(
                "The card shows {}, which is not in the vault",
                node.file.as_deref().unwrap_or("a file")
            ),
        );
    }
    if node.file.as_deref().is_some_and(|file| !plain(file)) {
        found.add(
            "spec",
            "error",
            one.clone(),
            format!("{} shows a file outside the vault", called(node)),
        );
    }
    if node
        .url
        .as_deref()
        .is_some_and(|url| web_address(url).is_err())
    {
        found.add(
            "spec",
            "warning",
            one,
            format!("{} is not a web address (https://…)", called(node)),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: &str, kind: &str, at: (i64, i64), size: (i64, i64)) -> NodeView {
        NodeView {
            id: id.into(),
            kind: kind.into(),
            x: at.0,
            y: at.1,
            width: size.0,
            height: size.1,
            ..NodeView::default()
        }
    }

    fn board(nodes: Vec<NodeView>) -> BoardView {
        BoardView {
            path: "library/t.canvas".into(),
            title: "T".into(),
            nodes,
            edges: vec![],
            source: None,
        }
    }

    fn kinds(lint: &Lint) -> Vec<&'static str> {
        lint.findings.iter().map(|f| f.kind).collect()
    }

    #[test]
    fn a_tidy_board_is_ok() {
        let mut group = node("g", "group", (0, 0), (700, 300));
        group.label = Some("Plan".into());
        let mut a = node("a", "text", (40, 80), (260, 120));
        a.text = Some("Short".into());
        let mut b = node("b", "text", (340, 80), (260, 120));
        b.text = Some("Also short".into());
        let lint = lint(&board(vec![group, a, b]));
        assert!(lint.ok, "{lint:?}");
        assert!(lint.findings.is_empty());
    }

    #[test]
    fn overlaps_empty_sections_straddles_and_cut_off_words_are_found() {
        let mut a = node("a", "text", (0, 0), (260, 120));
        a.text = Some("x".repeat(400));
        let b = node("b", "text", (100, 50), (260, 120));
        let empty = node("e", "group", (2000, 2000), (300, 200));
        let mut wide = node("w", "group", (0, 0), (200, 100));
        wide.label = Some("Narrow".into());
        let lint = lint(&board(vec![a, b, empty, wide]));
        assert!(!lint.ok);
        let found = kinds(&lint);
        for kind in ["overlap", "straddle", "empty_section", "cut_off"] {
            assert!(found.contains(&kind), "{kind} in {found:?}");
        }
        assert_eq!(lint.counts["overlap"], 1);
    }

    #[test]
    fn touching_nodes_do_not_overlap_and_listing_is_capped() {
        let two = lint(&board(vec![
            node("a", "text", (0, 0), (100, 100)),
            node("b", "text", (100, 0), (100, 100)),
        ]));
        assert!(!kinds(&two).contains(&"overlap"));
        let many: Vec<NodeView> = (0..30)
            .map(|i| node(&format!("n{i}"), "text", (0, 0), (100, 100)))
            .collect();
        let lint = lint(&board(many));
        assert_eq!(lint.counts["overlap"], 30 * 29 / 2);
        assert_eq!(lint.findings.len(), LISTED);
    }

    #[test]
    fn json_canvas_problems_are_named() {
        let mut b = board(vec![node("a", "text", (0, 0), (100, 100))]);
        b.nodes[0].color = Some("purple".into());
        b.edges.push(super::super::view::EdgeView {
            id: "e".into(),
            from: "a".into(),
            to: "gone".into(),
            label: None,
            color: None,
            from_side: Some("middle".into()),
            to_side: None,
            from_end: None,
            to_end: None,
            line: None,
            dash: false,
        });
        let lint = lint(&b);
        assert_eq!(lint.counts["spec"], 3);
        assert!(lint.findings.iter().any(|f| f.severity == "error"));
    }

    #[test]
    fn a_node_with_no_size_or_a_negative_one_is_named() {
        let lint = lint(&board(vec![
            node("a", "text", (0, 0), (0, 100)),
            node("b", "text", (0, 300), (-5, 100)),
            node("c", "text", (0, 600), (100, -1)),
        ]));
        assert_eq!(lint.counts["spec"], 3, "{lint:?}");
    }
}
