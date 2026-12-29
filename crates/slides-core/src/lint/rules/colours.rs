//! Whether the slide keeps to a few colours.

use crate::model::Element;

use super::super::color::Rgb;
use super::super::scene::{Leaf, Scene};
use super::super::texts::{parts, shown_runs, style_of};
use super::{Found, Sink};

/// The most strong colours a slide holds before it is a paint box.
const MOST: usize = 3;
/// How far a colour is from grey, from 0 to 1, before anybody would call it a colour from the back of a room.
const STRONG: f64 = 0.3;
/// Hues closer than this, in degrees, are shades of one colour.
const APART: f64 = 25.0;
/// The colours a theme sets words and grounds in.
const QUIET: [&str; 4] = ["text1", "text2", "bg1", "bg2"];

/// The hue of a strong colour, in degrees.
fn hue(Rgb(r, g, b): Rgb) -> Option<f64> {
    let most = r.max(g).max(b);
    let range = most - r.min(g).min(b);
    if range < STRONG {
        return None;
    }
    let sixth = if most == r {
        ((g - b) / range).rem_euclid(6.0)
    } else if most == g {
        (b - r) / range + 2.0
    } else {
        (r - g) / range + 4.0
    };
    Some(sixth * 60.0)
}

/// The colours a leaf is filled with and written in, with how solid each is.
fn colours(scene: &Scene, leaf: &Leaf) -> Vec<(String, f64)> {
    let style = leaf.el.base().style.as_ref();
    let whole = style.and_then(|s| s.opacity).unwrap_or(1.0);
    let mut out = Vec::new();
    if matches!(leaf.el, Element::Text(_) | Element::Shape(_))
        && let Some(fill) = style.and_then(|s| s.fill.as_ref())
    {
        out.push((fill.color.clone(), fill.alpha.unwrap_or(1.0) * whole));
    }
    for part in parts(scene, leaf) {
        if let Some(fill) = part.cell_fill {
            out.push((fill.color.clone(), fill.alpha.unwrap_or(1.0) * whole));
        }
        for paragraph in &part.text.paragraphs {
            let style = style_of(&scene.deck.theme, &part.base, paragraph);
            for run in shown_runs(paragraph) {
                let named = run.color.as_deref().or(style.map(|s| s.color.as_str()));
                out.extend(named.map(|color| (color.to_owned(), whole)));
            }
        }
    }
    out
}

pub fn many_colours(scene: &Scene, sink: &mut Sink) {
    let paper = scene.paper.unwrap_or(Rgb(1.0, 1.0, 1.0));
    let mut hues: Vec<(f64, Rgb)> = Vec::new();
    // A chart, code or a conversation has colours of its own that mean something; cards are only boxes.
    let plain = |l: &&Leaf| !l.undrawn && l.owner.is_none_or(|o| o.kind == "card-grid");
    for leaf in scene.leaves.iter().filter(plain) {
        for (name, alpha) in colours(scene, leaf) {
            if QUIET.contains(&name.as_str()) {
                continue;
            }
            let hex = scene.deck.theme.resolve_color(&name);
            let Some(seen) = hex
                .and_then(|h| Rgb::parse(&h))
                .map(|c| c.over(alpha, paper))
            else {
                continue;
            };
            let Some(hue) = hue(seen) else { continue };
            let near = |other: f64| {
                let apart = (hue - other).abs();
                apart.min(360.0 - apart) < APART
            };
            if !hues.iter().any(|(other, _)| near(*other)) {
                hues.push((hue, seen));
            }
        }
    }
    if hues.len() <= MOST {
        return;
    }
    let named: Vec<String> = hues.iter().map(|(_, c)| c.hex()).collect();
    sink.add(Found {
        rule: "many-colours",
        order: 0,
        key: "slide",
        rank: 0.0,
        element: None,
        message: format!(
            "This slide uses {} strong colours ({}), so none of them points at anything.",
            hues.len(),
            named.join(", ")
        ),
        hint: "Keep accent1 for the one thing that matters, and set the rest to text1, text2 and bg2 (patch_elements).",
    });
}
