//! A draft picture of a board as SVG text, for an agent that wants to look at
//! its own work, as `diagram_preview` does for a diagram. Boxes, words cut at
//! the edge of their box, section frames, pen strokes and straight arrows with
//! their labels; no card contents, colours as the preset names, nothing
//! from the app's theme. It shows where things are, not how the app draws them.

use super::checks::colour;
use super::geometry::{Rect, sides};
use super::view::{BoardView, NodeView};

/// The longest side of the picture, in pixels.
const LONGEST: i64 = 1200;
const MARGIN: i64 = 40;
const LINE: i64 = 20;

/// The JSON Canvas preset colours, as Obsidian shows them.
fn paint(value: Option<&str>) -> Option<String> {
    let value = colour(value?).ok()?;
    Some(
        match value {
            "1" => "#fb464c",
            "2" => "#e9973f",
            "3" => "#e0de71",
            "4" => "#44cf6e",
            "5" => "#53dfdd",
            "6" => "#a882ff",
            hex => hex,
        }
        .to_owned(),
    )
}

fn escape(text: &str) -> String {
    text.chars()
        .map(|c| match c {
            '&' => "&amp;".to_owned(),
            '<' => "&lt;".to_owned(),
            '>' => "&gt;".to_owned(),
            '"' => "&quot;".to_owned(),
            c => c.to_string(),
        })
        .collect()
}

/// `text` in lines of at most `per_line` characters, at most `rows` of them;
/// the last says "…" when words are left.
fn wrapped(text: &str, per_line: usize, rows: usize) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    for paragraph in text.split('\n') {
        let mut line = String::new();
        for word in paragraph.split_whitespace() {
            let need = line.chars().count() + word.chars().count() + usize::from(!line.is_empty());
            if need > per_line && !line.is_empty() {
                lines.push(std::mem::take(&mut line));
            }
            if !line.is_empty() {
                line.push(' ');
            }
            line.push_str(word);
            while line.chars().count() > per_line {
                let head: String = line.chars().take(per_line).collect();
                line = line.chars().skip(per_line).collect();
                lines.push(head);
            }
        }
        lines.push(line);
    }
    if lines.len() > rows {
        lines.truncate(rows.max(1));
        if let Some(last) = lines.last_mut() {
            last.push('…');
        }
    }
    lines
}

/// What a node writes inside its box.
fn words(node: &NodeView) -> String {
    match node.kind.as_str() {
        "text" => node.text.clone().unwrap_or_default(),
        "file" => node
            .title
            .clone()
            .or_else(|| node.file.clone())
            .unwrap_or_default(),
        "link" => node.url.clone().unwrap_or_default(),
        _ => String::new(),
    }
}

fn shape(node: &NodeView, fill: &str, stroke: &str) -> String {
    let (x, y, w, h) = (node.x, node.y, node.width, node.height);
    let look = format!(r#"fill="{fill}" stroke="{stroke}" stroke-width="2""#);
    let polygon = |points: &[(i64, i64)]| {
        let list: Vec<String> = points.iter().map(|(a, b)| format!("{a},{b}")).collect();
        format!(r#"<polygon points="{}" {look}/>"#, list.join(" "))
    };
    match node.shape.as_deref() {
        Some("ellipse") => format!(
            r#"<ellipse cx="{}" cy="{}" rx="{}" ry="{}" {look}/>"#,
            x + w / 2,
            y + h / 2,
            w / 2,
            h / 2
        ),
        Some("diamond") => polygon(&[
            (x + w / 2, y),
            (x + w, y + h / 2),
            (x + w / 2, y + h),
            (x, y + h / 2),
        ]),
        Some("parallelogram") => polygon(&[
            (x + w / 5, y),
            (x + w, y),
            (x + w - w / 5, y + h),
            (x, y + h),
        ]),
        Some("hexagon") => polygon(&[
            (x + w / 5, y),
            (x + w - w / 5, y),
            (x + w, y + h / 2),
            (x + w - w / 5, y + h),
            (x + w / 5, y + h),
            (x, y + h / 2),
        ]),
        Some("triangle") => polygon(&[(x + w / 2, y), (x + w, y + h), (x, y + h)]),
        other => {
            let round = if matches!(other, Some("rounded" | "cylinder")) {
                14
            } else {
                6
            };
            format!(r#"<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{round}" {look}/>"#)
        }
    }
}

/// The side of `r` an arrow leaves or enters.
fn anchor(r: Rect, side: &str) -> (i64, i64) {
    match side {
        "top" => (r.x + r.width / 2, r.y),
        "bottom" => (r.x + r.width / 2, r.bottom()),
        "left" => (r.x, r.y + r.height / 2),
        _ => (r.right(), r.y + r.height / 2),
    }
}

/// The board as an SVG picture.
pub fn svg(view: &BoardView) -> String {
    let rects: Vec<Rect> = view
        .nodes
        .iter()
        .map(|n| Rect::at((n.x, n.y), (n.width, n.height)))
        .collect();
    let all = rects
        .iter()
        .copied()
        .reduce(Rect::union)
        .unwrap_or(Rect::at((0, 0), (240, 80)));
    let (vx, vy) = (all.x - MARGIN, all.y - MARGIN);
    let (vw, vh) = (all.width + 2 * MARGIN, all.height + 2 * MARGIN);
    let scale = (LONGEST as f64 / vw.max(vh) as f64).min(1.0);
    let mut out = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vx} {vy} {vw} {vh}" width="{}" height="{}" font-family="sans-serif" font-size="14"><defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#666"/></marker></defs><rect x="{vx}" y="{vy}" width="{vw}" height="{vh}" fill="#fff"/>"##,
        (vw as f64 * scale).round(),
        (vh as f64 * scale).round()
    );
    if view.nodes.is_empty() {
        out.push_str(r##"<text x="20" y="40" fill="#888">Empty board</text>"##);
    }
    for node in &view.nodes {
        let colour = paint(node.color.as_deref());
        let stroke = colour.as_deref().unwrap_or("#888");
        let (x, y, w, h) = (node.x, node.y, node.width, node.height);
        if node.kind == "group" {
            let height = if node.collapsed { h.min(40) } else { h };
            out.push_str(&format!(
                r#"<rect x="{x}" y="{y}" width="{w}" height="{height}" rx="10" fill="{stroke}" fill-opacity="0.07" stroke="{stroke}" stroke-width="2" stroke-dasharray="8 6"/>"#
            ));
            let label = node.label.as_deref().unwrap_or("");
            out.push_str(&format!(
                r##"<text x="{}" y="{}" font-weight="bold" fill="#333">{}</text>"##,
                x + 12,
                y + 22,
                escape(label)
            ));
            continue;
        }
        if let Some(draw) = &node.draw {
            let points: Vec<&str> = draw
                .points
                .split_whitespace()
                .filter(|p| {
                    p.split_once(',')
                        .is_some_and(|(a, b)| a.parse::<i64>().is_ok() && b.parse::<i64>().is_ok())
                })
                .collect();
            out.push_str(&format!(
                r#"<polyline transform="translate({x},{y})" points="{}" fill="none" stroke="{stroke}" stroke-width="{}" stroke-linecap="round"/>"#,
                points.join(" "),
                draw.size.clamp(1, 32)
            ));
            continue;
        }
        let fill = colour
            .as_deref()
            .map_or("#fff".to_owned(), |_| stroke.to_owned());
        let boxed = shape(node, &fill, stroke);
        // A colour fills its box lightly.
        out.push_str(&boxed.replacen(
            &format!(r#"fill="{fill}""#),
            &format!(
                r#"fill="{fill}" fill-opacity="{}""#,
                if colour.is_some() { "0.25" } else { "1" }
            ),
            1,
        ));
        let per_line = (((w - 28) * 10) / 72).max(1) as usize;
        let rows = ((h - 16) / LINE).max(1) as usize;
        for (i, line) in wrapped(&words(node), per_line, rows).iter().enumerate() {
            out.push_str(&format!(
                r##"<text x="{}" y="{}" fill="#222">{}</text>"##,
                x + 14,
                y + 26 + i as i64 * LINE,
                escape(line)
            ));
        }
    }
    let at = |id: &str| view.nodes.iter().position(|n| n.id == id);
    for edge in &view.edges {
        let (Some(a), Some(b)) = (at(&edge.from), at(&edge.to)) else {
            continue;
        };
        let (facing_from, facing_to) = sides(rects[a], rects[b]);
        let start = anchor(rects[a], edge.from_side.as_deref().unwrap_or(facing_from));
        let finish = anchor(rects[b], edge.to_side.as_deref().unwrap_or(facing_to));
        let stroke = paint(edge.color.as_deref()).unwrap_or_else(|| "#666".to_owned());
        let marks = format!(
            "{}{}",
            if edge.from_end.as_deref() == Some("arrow") {
                r#" marker-start="url(#a)""#
            } else {
                ""
            },
            if edge.to_end.as_deref() == Some("none") {
                ""
            } else {
                r#" marker-end="url(#a)""#
            }
        );
        let dash = if edge.dash {
            r#" stroke-dasharray="6 4""#
        } else {
            ""
        };
        out.push_str(&format!(
            r#"<line x1="{}" y1="{}" x2="{}" y2="{}" stroke="{stroke}" stroke-width="2"{dash}{marks}/>"#,
            start.0, start.1, finish.0, finish.1
        ));
        if let Some(label) = &edge.label {
            out.push_str(&format!(
                r##"<text x="{}" y="{}" text-anchor="middle" fill="#333" stroke="#fff" stroke-width="4" paint-order="stroke">{}</text>"##,
                (start.0 + finish.0) / 2,
                (start.1 + finish.1) / 2 - 4,
                escape(label)
            ));
        }
    }
    out.push_str("</svg>");
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_wrap_and_are_cut_with_an_ellipsis() {
        assert_eq!(wrapped("one two three", 7, 5), ["one two", "three"]);
        assert_eq!(wrapped("a b c d e f", 3, 2), ["a b", "c d…"]);
        assert_eq!(wrapped("abcdefgh", 3, 5), ["abc", "def", "gh"]);
    }

    /// How many corners the polygon of a node of this shape has.
    fn corners(shape: &str) -> usize {
        let node = NodeView {
            id: "a".into(),
            kind: "text".into(),
            width: 200,
            height: 100,
            shape: Some(shape.into()),
            ..NodeView::default()
        };
        let picture = shape_of(&node);
        let points = picture.split("points=\"").nth(1).unwrap();
        points.split('"').next().unwrap().split_whitespace().count()
    }

    fn shape_of(node: &NodeView) -> String {
        shape(node, "#fff", "#888")
    }

    #[test]
    fn shapes_are_drawn_with_their_own_number_of_corners() {
        assert_eq!(corners("hexagon"), 6);
        assert_eq!(corners("diamond"), 4);
        assert_eq!(corners("parallelogram"), 4);
        assert_eq!(corners("triangle"), 3);
    }

    #[test]
    fn a_board_draws_and_escapes_its_words() {
        let mut a = NodeView {
            id: "a".into(),
            kind: "text".into(),
            width: 200,
            height: 100,
            color: Some("4".into()),
            ..NodeView::default()
        };
        a.text = Some("R&D <plan>".into());
        let view = BoardView {
            path: "library/t.canvas".into(),
            title: "T".into(),
            nodes: vec![a],
            edges: vec![],
            source: None,
        };
        let picture = svg(&view);
        assert!(picture.starts_with("<svg ") && picture.ends_with("</svg>"));
        assert!(picture.contains("R&amp;D &lt;plan&gt;"), "{picture}");
        assert!(picture.contains("#44cf6e"));
        assert!(
            svg(&BoardView {
                nodes: vec![],
                ..view
            })
            .contains("Empty board")
        );
    }
}
