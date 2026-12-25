//! What fills a slot and is not words goes with the slot: to another layout,
//! to a layout designed anew, and back when a slide is reset.

use serde_json::{Value, json};

use super::{add, element, engine};
use crate::ops::Engine;

type Box4 = (f64, f64, f64, f64);

fn slot(e: &Engine, layout: &str, role: &str) -> Box4 {
    let def = e.deck().theme.layout(layout).unwrap();
    let def = def.placeholder(role).unwrap();
    (def.x, def.y, def.w, def.h)
}

/// A slide on `title-body` whose text slot is taken by `thing`, in a box made from the slot's.
fn filled(e: &mut Engine, mut thing: Value, seat: impl Fn(Box4) -> Box4) -> (String, String) {
    let s = add(e, "title-body", json!({ "title": "T" }));
    let empty = e.deck().slide(&s).unwrap().elements[1].id().to_owned();
    let (x, y, w, h) = seat(slot(e, "title-body", "body"));
    for (key, value) in [("x", x), ("y", y), ("w", w), ("h", h)] {
        thing[key] = json!(value);
    }
    thing["placeholder"] = json!("body");
    let out = e
        .apply("add_elements", json!({ "slide": s, "elements": [thing] }))
        .unwrap();
    let id = out.output["ids"][0].as_str().unwrap().to_owned();
    e.apply("delete_elements", json!({ "slide": s, "ids": [empty] }))
        .unwrap();
    (s, id)
}

fn relayout(e: &mut Engine, slide: &str, layout: &str) {
    e.apply("set_layout", json!({ "slide": slide, "layout": layout }))
        .unwrap();
}

fn box_of(e: &Engine, slide: &str, id: &str) -> Option<Box4> {
    element(e, slide, id).base().rect()
}

fn chart() -> Value {
    json!({ "type": "chart", "kind": "bar", "categories": ["a"], "series": [{ "name": "s", "values": [1.0] }] })
}

fn table() -> Value {
    let row = json!({ "height": 44.0, "cells": [{ "text": { "paragraphs": [] } }, { "text": { "paragraphs": [] } }] });
    json!({ "type": "table", "columns": [100.0, 100.0], "rows": [row, row, row] })
}

fn picture() -> Value {
    json!({ "type": "image", "src": "assets/a.png" })
}

#[test]
fn a_chart_takes_all_of_the_slot_in_the_new_layout_and_undo_brings_it_back() {
    let mut e = engine();
    let (s, id) = filled(&mut e, chart(), |slot| slot);
    let was = box_of(&e, &s, &id);
    relayout(&mut e, &s, "title-image");
    assert_eq!(
        box_of(&e, &s, &id),
        Some(slot(&e, "title-image", "body")),
        "beside the picture's slot, not over it"
    );
    e.undo().unwrap();
    assert_eq!(box_of(&e, &s, &id), was);
}

#[test]
fn a_table_takes_the_width_and_keeps_its_rows() {
    let mut e = engine();
    let (s, id) = filled(&mut e, table(), |(x, y, w, _)| (x, y, w, 132.0));
    relayout(&mut e, &s, "title-image");
    let (x, y, w, _) = slot(&e, "title-image", "body");
    assert_eq!(box_of(&e, &s, &id), Some((x, y, w, 132.0)));
}

#[test]
fn a_picture_keeps_its_shape() {
    let mut e = engine();
    // As tall as the slot is.
    let (s, id) = filled(&mut e, picture(), |(x, y, _, h)| (x, y, h * 1.5, h));
    relayout(&mut e, &s, "title-image");
    let (x, y, w, _) = slot(&e, "title-image", "body");
    let (px, py, pw, ph) = box_of(&e, &s, &id).unwrap();
    assert_eq!((px, py, pw), (x, y, w));
    assert!((pw / ph - 1.5).abs() < 0.01, "{pw} x {ph}");
}

#[test]
fn what_was_moved_out_of_its_slot_by_hand_stays() {
    let mut e = engine();
    let (s, id) = filled(&mut e, chart(), |(x, y, ..)| {
        (x + 60.0, y + 90.0, 300.0, 200.0)
    });
    let was = box_of(&e, &s, &id);
    relayout(&mut e, &s, "title-image");
    assert_eq!(box_of(&e, &s, &id), was);
}

#[test]
fn a_reset_slide_has_it_in_the_slot_again_in_its_own_shape() {
    let mut e = engine();
    let (x, y, w, h) = slot(&e, "title-body", "body");
    for (thing, size, back) in [
        (chart(), (300.0, 200.0), None),
        (table(), (300.0, 132.0), Some((x, y, w, 132.0))),
        (picture(), (300.0, 200.0), Some((x, y, 300.0, 200.0))),
    ] {
        let (s, id) = filled(&mut e, thing, |_| {
            (x + 90.0, y + h - size.1, size.0, size.1)
        });
        let mut reset = || {
            let out = e.apply("reset_slides", json!({ "ids": [s] })).unwrap();
            out.output["reset"].clone()
        };
        assert_eq!(reset(), 1);
        assert_eq!(reset(), 0, "nothing to do the second time");
        assert_eq!(box_of(&e, &s, &id), back);
    }
}
