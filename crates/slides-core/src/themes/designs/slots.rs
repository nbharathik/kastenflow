//! The pieces a layout is put together from: slots for words, lists and pictures.

use super::grid::Rect;
use crate::model::{Background, Extra, Layout, ListKind, PlaceholderDef, PlaceholderKind, VAlign};

/// The space a text box keeps between its edge and its words, across and down.
const ACROSS: f64 = 9.6;
const DOWN: f64 = 4.8;
/// One slot as a layout lists it: the role, the text style, the words it asks for.
pub(super) struct Slot(pub &'static str, pub &'static str, pub &'static str);

pub(super) fn ground(color: &'static str) -> Background {
    Background {
        color: Some(color.to_owned()),
        image: None,
        extra: Extra::new(),
    }
}

pub(super) fn layout(name: &str, label: &str, placeholders: Vec<PlaceholderDef>) -> Layout {
    Layout {
        name: name.to_owned(),
        label: label.to_owned(),
        placeholders,
        hide_master: false,
        elements: Vec::new(),
        background: None,
        extra: Extra::new(),
    }
}

/// A slot whose box is exactly `at`.
pub(super) fn bare(Slot(role, style, prompt): &Slot, (x, y, w, h): Rect) -> PlaceholderDef {
    PlaceholderDef {
        role: (*role).to_owned(),
        kind: PlaceholderKind::Text,
        x,
        y,
        w,
        h,
        style: Some((*style).to_owned()),
        valign: Some(VAlign::Top),
        list: None,
        prompt: (*prompt).to_owned(),
        extra: Extra::new(),
    }
}

/// A slot whose words have the room `at`: its box reaches past it by the space a text box keeps.
pub(super) fn slot(what: &Slot, (x, y, w, h): Rect, valign: VAlign) -> PlaceholderDef {
    let round = |v: f64| (v * 100.0).round() / 100.0;
    PlaceholderDef {
        valign: Some(valign),
        ..bare(
            what,
            (
                round(x - ACROSS),
                round(y - DOWN),
                round(w + 2.0 * ACROSS),
                round(h + 2.0 * DOWN),
            ),
        )
    }
}

/// A list: what is typed into it becomes bullets.
pub(super) fn bullets(role: &'static str, prompt: &'static str, at: Rect) -> PlaceholderDef {
    PlaceholderDef {
        list: Some(ListKind::Bullet),
        ..slot(&Slot(role, "body", prompt), at, VAlign::Top)
    }
}

/// A picture. It names a text style like every placeholder does, so code that reads one never has to
/// ask whether a style is there.
pub(super) fn picture(at: Rect) -> PlaceholderDef {
    PlaceholderDef {
        kind: PlaceholderKind::Image,
        valign: Some(VAlign::Middle),
        ..bare(
            &Slot(
                "image",
                "caption",
                "Click to add a picture, or drop one here",
            ),
            at,
        )
    }
}
