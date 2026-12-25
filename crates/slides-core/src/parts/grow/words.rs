//! The words a new item starts with, and the look it takes from the item beside it.

use super::shape::number_of;
use crate::model::{Base, Element, ImageEl, Text};
use crate::parts::PartKind;

const ORDER: [&str; 8] = [
    "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth",
];

/// The name of a new item that becomes number `n`, from 1.
pub(super) fn title(kind: PartKind, n: usize) -> String {
    let nth = ORDER[n.clamp(1, ORDER.len()) - 1];
    match kind {
        PartKind::Agenda => "What comes next".to_owned(),
        PartKind::Timeline => format!("{nth} date"),
        PartKind::Steps => "Next".to_owned(),
        PartKind::Comparison => format!("The {}", nth.to_lowercase()),
        _ => kind
            .starter()
            .first()
            .map_or_else(String::new, |i| i.title.clone()),
    }
}

/// What is said about a new item: the starter's.
pub(super) fn said(kind: PartKind) -> String {
    let first = kind.starter().into_iter().next();
    first.and_then(|i| i.text).unwrap_or_default()
}

/// Puts `words` in place of what a text says, a paragraph for each line, each set as the paragraph
/// that was there. Links, formulas and fields belonged to the old words.
pub(super) fn write(text: &mut Text, words: &str) {
    let was = std::mem::take(&mut text.paragraphs);
    let paragraphs = words.lines().enumerate().filter_map(|(i, line)| {
        let mut p = was.get(i).or(was.last())?.clone();
        let mut run = p
            .runs
            .iter()
            .find(|r| !r.t.trim().is_empty())
            .or(p.runs.first())
            .cloned()
            .unwrap_or_else(|| crate::model::Run::plain(""));
        run.t = line.to_owned();
        run.link = None;
        run.field = None;
        run.math = false;
        p.runs = vec![run];
        p.start = None;
        Some(p)
    });
    text.paragraphs = paragraphs.collect();
    if text.paragraphs.is_empty() {
        text.paragraphs = Text::plain(words).paragraphs;
    }
}

/// Writes a number over a number, in the look it has.
pub(super) fn renumber(text: &mut Text, from: u32, to: u32) {
    let shown = text.plain_text().trim().to_owned();
    if number_of(text) != Some(from) || from == to {
        return;
    }
    let wide = if shown.starts_with('0') {
        shown.len()
    } else {
        0
    };
    let mut number = Some(format!("{to:0wide$}"));
    for run in text.paragraphs.iter_mut().flat_map(|p| &mut p.runs) {
        // The figures may be in runs of their own: the first takes the whole number.
        run.t = match run.t.trim().is_empty() {
            true => String::new(),
            false => number.take().unwrap_or_default(),
        };
    }
}

pub(super) fn text_mut(e: &mut Element) -> Option<&mut Text> {
    match e {
        Element::Text(t) => Some(&mut t.text),
        Element::Shape(s) => s.text.as_mut(),
        _ => None,
    }
}

/// The same thing for another item: its look, its place and the steps it is shown at, without what
/// ties the first to a page, a link or a picture.
pub(super) fn like(e: &Element, kind: PartKind) -> Element {
    let mut made = e.clone();
    let base = made.base_mut();
    *base = Base {
        id: String::new(),
        placeholder: None,
        name: None,
        alt: None,
        locked: false,
        link: None,
        morph_id: None,
        source: None,
        ..base.clone()
    };
    if let Some(children) = made.children_mut() {
        for child in children {
            *child = like(child, kind);
        }
    }
    if let Element::Image(image) = &mut made {
        let mut slot = ImageEl::slot(image.base.clone());
        slot.base.alt = Some(format!("Picture of {}", title(kind, 1)));
        slot.mask = image.mask.clone();
        made = Element::Image(slot);
    }
    made
}
