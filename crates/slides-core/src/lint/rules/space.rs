//! Whether the slide is used: content that stops high up leaves an audience looking at nothing.

use crate::model::{Element, Text};
use crate::resolve::{box_in, layout_of};

use super::super::extent;
use super::super::geometry::{bottom, units};
use super::super::scene::{Kind, Leaf, Scene, title_of};
use super::super::texts::{parts, shown_runs, size_of};
use super::flow::ASIDES;
use super::{Found, Sink};

/// Layouts that are mostly empty on purpose, besides the slides that are no content of the talk.
const SPARE: [&str; 2] = ["quote", "big-number"];
/// Content that ends above this share of the slide's height leaves most of the lower part empty.
const LOW: f64 = 0.45;
/// A page taller for its width than this has room under its words by its shape, since they are set as
/// large as on a wide slide: it is judged as if it were no taller.
const TALLEST: f64 = 0.65;
/// A title that ends below this share stands in the middle of its slide, which is built around it.
const TITLE_LOW: f64 = 0.4;
/// What starts below this share and is no taller than `FOOT_TALL` is a source or a footer, not content.
const FOOT: f64 = 0.8;
const FOOT_TALL: f64 = 0.12;
/// Type this big, in points, is a statement the slide is built around, and the room about it is meant.
const STATEMENT: f64 = 32.0;

/// Whether some words of a leaf are set as large as a statement.
fn is_statement(scene: &Scene, leaf: &Leaf) -> bool {
    let theme = &scene.deck.theme;
    let large = STATEMENT * (scene.width / 960.0).clamp(0.05, 1.0);
    parts(scene, leaf).iter().any(|part| {
        let text: &Text = &part.text;
        text.paragraphs
            .iter()
            .any(|p| shown_runs(p).any(|r| size_of(theme, &part.base, p, r) >= large))
    })
}

/// How far down the slide's content reaches, its title counted and its footers left out.
fn reach(scene: &Scene, title: &Leaf) -> f64 {
    let foot = |y: f64, h: f64| y >= scene.height * FOOT && h <= scene.height * FOOT_TALL;
    // What the layout draws, such as a picture down one side, fills the slide too; a ground across all of it does not.
    let drawn = layout_of(&scene.deck.theme, scene.slide)
        .into_iter()
        .flat_map(|layout| &layout.elements)
        .filter_map(|e| box_in(&scene.deck.theme, &scene.slide.layout, e))
        .filter(|r| r.h < scene.height * 0.98 || r.w < scene.width * 0.98);
    scene
        .leaves
        .iter()
        .filter(|l| !l.undrawn && scene.units[l.unit].kind != Kind::Line)
        .filter(|l| !is_ground(scene, l))
        .filter_map(|l| extent::of_leaf(scene, l))
        .chain(drawn)
        .filter(|r| !foot(r.y, r.h))
        .map(bottom)
        .chain(extent::of_words(scene, title).map(bottom))
        .fold(0.0, f64::max)
}

/// A plain shape over the whole slide is its background, not its content.
fn is_ground(scene: &Scene, leaf: &Leaf) -> bool {
    matches!(leaf.el, Element::Shape(_))
        && leaf
            .bounds
            .is_some_and(|b| b.w >= scene.width * 0.98 && b.h >= scene.height * 0.98)
}

pub fn half_empty(scene: &Scene, sink: &mut Sink) {
    let layout = scene.slide.layout.as_str();
    // An empty slot is said by a rule of its own, and a picture behind everything fills the slide.
    if ASIDES.contains(&layout)
        || SPARE.contains(&layout)
        || scene.paper.is_none()
        || scene.leaves.iter().any(|l| l.undrawn)
    {
        return;
    }
    let Some((title, _)) = title_of(scene) else {
        return;
    };
    let title_ends = extent::of_words(scene, title).map_or(0.0, bottom);
    let stated = scene
        .leaves
        .iter()
        .any(|l| l.z != title.z && is_statement(scene, l));
    if title_ends > scene.height * TITLE_LOW || stated {
        return;
    }
    let ends = reach(scene, title);
    if ends >= scene.height.min(scene.width * TALLEST) * LOW {
        return;
    }
    let share = (ends / scene.height * 100.0).round();
    sink.add(Found {
        rule: "half-empty",
        order: 0,
        key: "slide",
        rank: 0.0,
        element: None,
        message: format!("Everything on this slide ends {} percent of the way down, and the rest of it is empty.", units(share)),
        hint: "Show the point as well as saying it: a picture (place_image), a chart, or a ready-made part such as steps or a timeline (add_part). Or give what is there a look that fills the slide (rearrange_slide), or join it with the slide before.",
    });
}
