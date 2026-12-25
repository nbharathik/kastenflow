//! What fills a slot and is not words: a chart, a table, a picture put in the
//! slot for text. It has a box of its own (a picture keeps its shape, a table
//! its rows), so it is moved here when its slot moves.

use super::geometry::{centre, set_rect};
use crate::model::{Element, PlaceholderDef, PlaceholderKind};
use crate::resolve::Rect;

/// The least height of a table's row, in slide units: one line of its words and the room round them.
const LEAST_ROW: f64 = 40.0;

/// What a thing does with the slot it is in.
#[derive(Clone, Copy, PartialEq)]
enum Fit {
    /// It takes all of the slot.
    Fill,
    /// It takes the slot's width, and is as tall as its rows.
    Wide,
    /// It keeps its own shape inside the slot.
    Contain,
}

fn fit_of(e: &Element) -> Option<Fit> {
    match e {
        // Words with a box of their own were moved by hand; without one they are where the slot is. A group is where its parts are.
        Element::Text(_) | Element::Group(_) | Element::Line(_) | Element::Connector(_) => None,
        Element::Table(_) => Some(Fit::Wide),
        Element::Chart(_)
        | Element::Code(_)
        | Element::Chat(_)
        | Element::TokenProbs(_)
        | Element::CardGrid(_)
        | Element::Citation(_)
        | Element::Shape(_) => Some(Fit::Fill),
        _ => Some(Fit::Contain),
    }
}

fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1.0
}

fn own_box(e: &Element) -> Option<Rect> {
    e.base().rect().map(|(x, y, w, h)| Rect { x, y, w, h })
}

/// Whether an element that fills no slot has just the box of the slot at `slot`, and is not turned.
pub(super) fn lies_in(e: &Element, slot: Rect) -> bool {
    let sides = |r: Rect| [r.x, r.y, r.w, r.h];
    let base = e.base();
    base.placeholder.is_none()
        && base.rotation.is_none_or(|turn| turn == 0.0)
        && own_box(e).is_some_and(|r| {
            sides(r)
                .iter()
                .zip(sides(slot))
                .all(|(a, b)| (a - b).abs() < 0.1)
        })
}

pub(super) fn slot_rect(def: &PlaceholderDef) -> Rect {
    Rect {
        x: def.x,
        y: def.y,
        w: def.w,
        h: def.h,
    }
}

/// How a box sits in its slot.
#[derive(Clone, Copy, PartialEq)]
enum Seat {
    /// At the slot's top left.
    Corner,
    /// In its middle, as a picture in a slot for one.
    Middle,
}

/// How `r` sits in `slot`; `None` when it was moved out of it, or made larger than it, by hand.
fn seat_of(fit: Fit, r: Rect, slot: Rect) -> Option<Seat> {
    let within = r.w <= slot.w + 1.0 && (fit == Fit::Wide || r.h <= slot.h + 1.0);
    let ((x, y), (sx, sy)) = (centre(r), centre(slot));
    if !within {
        None
    } else if near(r.x, slot.x) && near(r.y, slot.y) {
        Some(Seat::Corner)
    } else if near(x, sx) && near(y, sy) {
        Some(Seat::Middle)
    } else {
        None
    }
}

/// The box of `e`, now `r`, in the slot at `to`. What took the whole of a side of the slot it was in
/// (`from`) takes the whole of it again; anything smaller is only made smaller.
fn seated(e: &Element, fit: Fit, r: Rect, from: Option<Rect>, to: Rect, seat: Seat) -> Rect {
    let was_wide = from.is_some_and(|slot| near(r.w, slot.w));
    let was_tall = from.is_some_and(|slot| near(r.h, slot.h));
    let side = |now: f64, whole: bool, room: f64| if whole { room } else { now.min(room) };
    let (w, h) = match fit {
        Fit::Fill => (side(r.w, was_wide, to.w), side(r.h, was_tall, to.h)),
        Fit::Wide => {
            let rows = match e {
                Element::Table(table) => table.rows.len(),
                _ => 0,
            };
            (
                side(r.w, was_wide, to.w),
                r.h.min(to.h.max(rows as f64 * LEAST_ROW)),
            )
        }
        Fit::Contain => {
            let most = (to.w / r.w.max(1.0)).min(to.h / r.h.max(1.0));
            let scale = if was_wide || was_tall {
                most
            } else {
                most.min(1.0)
            };
            (r.w * scale, r.h * scale)
        }
    };
    let (x, y) = match seat {
        Seat::Corner => (to.x, to.y),
        Seat::Middle => (to.x + (to.w - w) / 2.0, to.y + (to.h - h) / 2.0),
    };
    Rect { x, y, w, h }
}

/// Moves what fills a slot with the slot, which was at `from` and is at `to` now. What a person
/// moved out of its slot stays where it is.
pub(super) fn follow(e: &mut Element, from: Rect, to: Rect) {
    let (Some(fit), Some(r)) = (fit_of(e), own_box(e)) else {
        return;
    };
    if from != to
        && let Some(seat) = seat_of(fit, r, from)
    {
        let there = seated(e, fit, r, Some(from), to, seat);
        set_rect(e, there);
    }
}

/// Puts what fills a slot back in it. Gives whether it had been moved or resized.
pub(super) fn put_back(e: &mut Element, def: &PlaceholderDef) -> bool {
    let base = e.base();
    if (base.x, base.y, base.w, base.h) == (None, None, None, None) {
        return false;
    }
    let slot = slot_rect(def);
    let picture = matches!(def.kind, PlaceholderKind::Image);
    match (fit_of(e), own_box(e)) {
        // A picture in a slot for one is cut to fill it, so it needs no box, and neither does what takes all of its slot.
        (Some(fit), Some(r))
            if fit != Fit::Fill && !(picture && matches!(e, Element::Image(_))) =>
        {
            if seat_of(fit, r, slot).is_some() && (fit != Fit::Wide || near(r.w, slot.w)) {
                return false;
            }
            let seat = if picture { Seat::Middle } else { Seat::Corner };
            // A table is as wide as its slot again.
            let from = (fit == Fit::Wide).then_some(Rect { w: r.w, ..slot });
            let there = seated(e, fit, r, from, slot, seat);
            set_rect(e, there);
        }
        _ => {
            let base = e.base_mut();
            (base.x, base.y, base.w, base.h) = (None, None, None, None);
        }
    }
    true
}
