//! Where the words of an element come out, which is often much less than its box: a slot is as tall as
//! the slide allows, and three short points fill the top of it. Worked out from the estimate, so every
//! host finds the same.

use crate::model::{Align, Element, VAlign};
use crate::resolve::{Rect, placeholder_of};

use super::estimate::{area_of, text_size};
use super::scene::{Leaf, Scene, is_blank};
use super::texts::{parts, style_of};

/// Whether an element paints its box, so the box is seen and not only the words in it.
fn paints(el: &Element) -> bool {
    let style = el.base().style.as_ref();
    style.is_some_and(|s| s.fill.is_some() || s.gradient.is_some() || s.stroke.is_some())
}

/// The box the words of a text box or a shape take up in it.
pub fn of_words(scene: &Scene, leaf: &Leaf) -> Option<Rect> {
    let rect = leaf.rect?;
    let theme = &scene.deck.theme;
    let part = parts(scene, leaf).into_iter().next()?;
    if is_blank(&part.text) {
        return None;
    }
    let (area_w, area_h) = area_of(leaf.el, rect.w, rect.h);
    let size = text_size(theme, &part.base, &part.text, area_w);
    let columns = match leaf.el {
        Element::Text(t) => f64::from(t.columns.unwrap_or(1).max(1)),
        _ => 1.0,
    };
    let h = (size.height / columns).min(area_h);
    let w = if columns > 1.0 {
        area_w
    } else {
        size.natural.min(area_w)
    };
    let slot = placeholder_of(theme, scene.slide, leaf.el).and_then(|def| def.valign.as_ref());
    let down = match part.text.valign.as_ref().or(slot) {
        Some(VAlign::Middle) => 0.5,
        Some(VAlign::Bottom) => 1.0,
        Some(VAlign::Top) | None => 0.0,
    };
    let align = part.text.paragraphs.iter().find_map(|p| {
        let style = style_of(theme, &part.base, p).and_then(|s| s.align.as_ref());
        p.align.as_ref().or(style)
    });
    let across = match align {
        Some(Align::Center) => 0.5,
        Some(Align::Right) => 1.0,
        _ => 0.0,
    };
    Some(Rect {
        x: rect.x + (rect.w - area_w) / 2.0 + (area_w - w) * across,
        y: rect.y + (rect.h - area_h) / 2.0 + (area_h - h) * down,
        w,
        h,
    })
}

/// The box an audience sees something in: the words of a text that paints nothing, else the whole element.
pub fn of_leaf(scene: &Scene, leaf: &Leaf) -> Option<Rect> {
    match leaf.el {
        Element::Text(_) | Element::Shape(_) if !paints(leaf.el) => of_words(scene, leaf),
        _ => leaf.bounds,
    }
}
