//! Whether the words of a table fit it: every word its column, and the rows the table's height.

use crate::model::TableEl;
use crate::resolve::Rect;
use crate::table_fit;
use crate::text_fit::ESTIMATE_SLACK;

use super::super::estimate::{text_size, widest_word};
use super::super::geometry::units;
use super::super::model::Measure;
use super::super::scene::{Leaf, Scene, is_blank};
use super::super::texts::{describe_leaf, parts, sentence};
use super::text::SLACK;
use super::{Found, Sink, element_of};

/// How many units a measured word may be wider than its column: what rounding makes of an exact fit.
const ROUNDING: f64 = 1.0;

/// The word that lacks the most room in its cell.
fn cut_word(scene: &Scene, leaf: &Leaf, table_width: f64) -> Option<String> {
    let theme = &scene.deck.theme;
    let mut worst: Option<(f64, String)> = None;
    for part in parts(scene, leaf).iter().filter(|p| !is_blank(&p.text)) {
        let room = part.width.unwrap_or(table_width);
        let short = text_size(theme, &part.base, &part.text, room).width / room.max(1.0);
        if worst.as_ref().is_none_or(|(most, _)| short > *most)
            && let Some(word) = widest_word(theme, &part.base, &part.text)
        {
            worst = Some((short, word));
        }
    }
    worst.map(|(_, word)| word)
}

/// A table is as tall as its rows, which grow with their words, and a word wider than its column is cut in two.
/// There is little slack for a word, unlike in a text box: a column is narrow, so a few units are a letter.
pub fn overflow(
    scene: &Scene,
    leaf: &Leaf,
    table: &TableEl,
    rect: Rect,
    m: &Measure,
    estimated: bool,
    sink: &mut Sink,
) {
    let area_w = m.area_width.unwrap_or(rect.w);
    let rows = table_fit::rows(&scene.deck.theme, table, rect.w, rect.h);
    let grown: f64 = rows.iter().sum();
    let tall = grown > rect.h * SLACK + 1e-6;
    let slack = if estimated { ESTIMATE_SLACK } else { 1.0 };
    let wide = m.text_width > area_w * slack + ROUNDING;
    if !tall && !wide {
        return;
    }
    let who = describe_leaf(leaf);
    let maybe = if estimated { "probably " } else { "" };
    let mut what = Vec::new();
    let mut fix = Vec::new();
    if wide {
        let word = cut_word(scene, leaf, rect.w).map_or_else(
            || "a word".to_owned(),
            |word| format!("the word \"{word}\""),
        );
        what.push(format!(
            "{word} in {who} is {maybe}cut in two: it needs {} units and its column has {}",
            units(m.text_width),
            units(area_w)
        ));
        fix.push("Give that column more of the width (patch_elements, `columns`), make the table wider (transform_elements), or use a shorter word.");
    }
    if tall {
        what.push(format!(
            "the rows of {who} {maybe}need {} units of height but its box is {} tall",
            units(grown),
            units(rect.h)
        ));
        fix.push("Make the table taller (transform_elements), say less in its cells (set_cells), or move some rows to a second slide.");
    }
    let worst = (grown / rect.h.max(1.0)).max(m.text_width / area_w.max(1.0));
    sink.add(Found {
        rule: "text-overflow",
        order: leaf.z + 1,
        key: leaf.owner.map_or(leaf.el.id(), |o| o.id),
        rank: -worst,
        element: Some(element_of(scene, leaf.unit)),
        message: format!("{}.", sentence(&what.join(", and "))),
        hint: &fix.join(" "),
    });
}
