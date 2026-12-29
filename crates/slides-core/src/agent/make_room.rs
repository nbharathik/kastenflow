//! Room for a picture on a slide whose few words fill it: the words, which were spread over the slide because there was
//! nothing else, move to its left side. Nothing is said otherwise, and only what stands alone under a title moves.

use serde_json::{Value, json};

use super::place::free_space;
use crate::model::{Deck, Element, Slide, VAlign};
use crate::resize::round2;
use crate::resolve::{Rect, box_in};

/// The share of their room the words keep, and the part of it that stays free beside them.
const WORDS: f64 = 0.54;
const REST_FROM: f64 = 0.58;
/// How much larger the picture has to get for the words to move.
const WORTH: f64 = 1.5;
/// The space between two fields that stand one under the other.
const BETWEEN: f64 = 10.0;

/// The one thing on the slide under its title.
fn alone(slide: &Slide) -> Option<&Element> {
    let is_title = |e: &&Element| e.base().placeholder.as_deref() == Some("title");
    let mut rest = slide.elements.iter().filter(|e| !is_title(e));
    let only = rest.next().filter(|_| rest.next().is_none())?;
    let is_spread = match only {
        Element::Text(t) => {
            let spaced = t.text.paragraphs.iter().any(|p| p.space_after.is_some());
            spaced || t.text.valign == Some(VAlign::Middle)
        }
        Element::Group(g) => {
            let is_ours =
                |e: &Element| matches!(e, Element::Text(_) | Element::Shape(_) | Element::Line(_));
            g.children.iter().all(is_ours)
        }
        _ => false,
    };
    (is_spread && slide.steps == 0).then_some(only)
}

/// Fields that stand side by side, one under the other in `narrow`; none for anything else.
fn stacked(only: &Element, narrow: Rect) -> Option<Vec<Value>> {
    let fields = only.children();
    let boxes: Vec<Rect> = fields
        .iter()
        .filter(|e| matches!(e, Element::Shape(_)))
        .filter_map(|e| e.base().rect())
        .map(|(x, y, w, h)| Rect { x, y, w, h })
        .collect();
    let (first, second) = (boxes.first()?, boxes.get(1)?);
    if boxes.len() != fields.len() || (first.y - second.y).abs() > 1.0 {
        return None;
    }
    let n = boxes.len() as f64;
    let h = (narrow.h - BETWEEN * (n - 1.0)) / n;
    let place = |(i, e): (usize, &Element)| {
        let y = narrow.y + (h + BETWEEN) * i as f64;
        json!({ "id": e.id(), "x": round2(narrow.x), "y": round2(y), "w": round2(narrow.w), "h": round2(h) })
    };
    Some(fields.iter().enumerate().map(place).collect())
}

/// Where a picture goes beside the few words of a slide, and how these move for it, when that gives it clearly more
/// room than `free`.
pub(super) fn beside(
    deck: &Deck,
    slide: &Slide,
    aspect: f64,
    bounds: Rect,
    free: Option<Rect>,
) -> Option<(Rect, Vec<Value>)> {
    let only = alone(slide)?;
    let at = box_in(&deck.theme, &slide.layout, only)?;
    let narrow = Rect {
        w: at.w * WORDS,
        ..at
    };
    let rest = Rect {
        x: at.x + at.w * REST_FROM,
        y: at.y.max(bounds.y),
        w: at.w * (1.0 - REST_FROM),
        h: (at.y + at.h).min(bounds.y + bounds.h) - at.y.max(bounds.y),
    };
    let place = free_space(aspect, rest, &[])?;
    let enough = free.is_none_or(|f| place.w * place.h > f.w * f.h * WORTH);
    let moves = stacked(only, narrow).unwrap_or_else(|| {
        vec![json!({ "id": only.id(), "x": round2(at.x), "y": round2(at.y), "w": round2(narrow.w), "h": round2(at.h) })]
    });
    enough.then_some((place, moves))
}
