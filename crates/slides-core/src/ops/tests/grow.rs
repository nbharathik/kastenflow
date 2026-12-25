//! One more item in a part, or one fewer: the others make room or close up, and keep everything.

use serde_json::{Value, json};

use super::{add, bytes, engine};
use crate::model::{Element, ImageEl, StepState};
use crate::ops::Engine;
use crate::parts::grow::{PartItems, items_on};

/// The element as it is now, to hold on to while the deck changes.
fn element(e: &Engine, slide: &str, id: &str) -> Element {
    super::element(e, slide, id).clone()
}

fn with_part(kind: &str) -> (Engine, String, String) {
    let mut e = engine();
    let slide = add(&mut e, "title-only", json!({}));
    let made = e
        .apply("add_part", json!({ "slide": slide, "part": kind }))
        .unwrap();
    let id = made.output["id"].as_str().unwrap().to_owned();
    (e, slide, id)
}

fn change(e: &mut Engine, slide: &str, id: &str, change: &str, at: Option<u32>) -> Value {
    let input = json!({ "slide": slide, "id": id, "change": change, "at": at });
    e.apply("grow_part", input).unwrap().output
}

fn refusal(e: &mut Engine, slide: &str, id: &str, change: &str) -> String {
    let input = json!({ "slide": slide, "id": id, "change": change });
    e.apply("grow_part", input).unwrap_err().to_string()
}

fn seen(e: &Engine, slide: &str, id: &str) -> Option<PartItems> {
    items_on(e.deck(), slide, id)
}

/// The boxes and words of what a part holds.
fn drawn(e: &Engine, slide: &str, id: &str) -> Vec<(String, (f64, f64, f64, f64))> {
    let part = element(e, slide, id);
    let of = |c: &Element| {
        let words = c.text().map(|t| t.plain_text()).unwrap_or_default();
        (words, c.base().rect().unwrap())
    };
    part.children().iter().map(of).collect()
}

fn patch(e: &mut Engine, slide: &str, id: &str, patch: Value) {
    let input = json!({ "slide": slide, "patches": [{ "id": id, "patch": patch }] });
    e.apply("patch_elements", input).unwrap();
}

#[test]
fn every_part_takes_one_more_and_gives_it_back_and_ends_as_it_was() {
    for kind in ["agenda", "timeline", "steps", "comparison", "team"] {
        let (mut e, s, id) = with_part(kind);
        let was = seen(&e, &s, &id).unwrap();
        let (before, whole) = (bytes(e.deck()), drawn(&e, &s, &id));
        let made = change(&mut e, &s, &id, "add", None);
        assert_eq!(made["item"], was.items.len(), "{kind}");
        let now = seen(&e, &s, &id).expect(kind);
        assert_eq!(now.items.len(), was.items.len() + 1, "{kind}");
        assert_eq!(made["title"], now.items.last().unwrap().title.as_str());
        // Nothing leaves the room the part had.
        let (x, y, w, h) = element(&e, &s, &id).base().rect().unwrap();
        for (words, r) in drawn(&e, &s, &id) {
            let inside = r.0 >= x - 0.1 && r.1 >= y - 0.1;
            let ends = r.0 + r.2 <= x + w + 0.1 && r.1 + r.3 <= y + h + 0.1;
            assert!(inside && ends, "{kind} {words}: {r:?}");
        }
        e.undo().unwrap();
        assert_eq!(bytes(e.deck()), before, "{kind}: one undo");
        e.redo().unwrap();

        change(&mut e, &s, &id, "remove", None);
        for (a, b) in whole.iter().zip(drawn(&e, &s, &id)) {
            assert_eq!(a.0, b.0, "{kind}");
            let (a, b) = (a.1, b.1);
            for (p, q) in [(a.0, b.0), (a.1, b.1), (a.2, b.2), (a.3, b.3)] {
                assert!((p - q).abs() < 0.1, "{kind}: {a:?} is {b:?}");
            }
        }
    }
}

#[test]
fn a_part_that_grew_is_drawn_as_one_made_with_as_many_items() {
    let long = "A heading of quite a few words";
    for (kind, title, text) in [
        ("steps", "Next", Some("What is done, in a line or two")),
        ("steps", long, Some("What is done, in a line or two")),
        ("team", "Name Surname", Some("Role")),
        ("timeline", "Fifth date", Some("What happened")),
    ] {
        let n = if kind == "timeline" { 4 } else { 3 };
        let entry = |t: &str| json!({ "title": t, "text": text });
        let (mut e, s, _) = with_part("quote");
        let mut entries = vec![entry(title); n];
        let make = |e: &mut Engine, entries: &[Value]| {
            let input = json!({ "slide": s, "part": kind, "items": entries });
            let made = e.apply("add_part", input).unwrap().output;
            made["id"].as_str().unwrap().to_owned()
        };
        let grown = make(&mut e, &entries);
        change(&mut e, &s, &grown, "add", None);
        entries.push(entry(title));
        let fresh = make(&mut e, &entries);
        let boxes = |id: &str| -> Vec<_> {
            let mut all: Vec<_> = drawn(&e, &s, id).into_iter().map(|d| d.1).collect();
            all.sort_by(|a, b| a.partial_cmp(b).unwrap());
            all
        };
        for (a, b) in boxes(&grown).iter().zip(boxes(&fresh)) {
            for (p, q) in [(a.0, b.0), (a.1, b.1), (a.2, b.2), (a.3, b.3)] {
                assert!((p - q).abs() < 0.1, "{kind} {title}: {a:?} is {b:?}");
            }
        }
    }
}

#[test]
fn what_a_person_changed_stays_and_the_new_item_looks_like_its_neighbour() {
    let (mut e, s, id) = with_part("steps");
    let was = seen(&e, &s, &id).unwrap();
    let last = was.items[2].title.clone();
    let words = json!({ "paragraphs": [{ "style": "label", "runs": [
        { "t": "Ask ", "color": "accent2", "i": true },
        { "t": "them", "link": "https://example.org" },
    ]}]});
    patch(
        &mut e,
        &s,
        &last,
        json!({ "text": words, "stepStates": { "0": "hidden" }, "name": "Mine",
            "link": "https://example.org/a" }),
    );
    patch(&mut e, &s, &id, json!({ "name": "Our way of working" }));
    let kept = element(&e, &s, &last);
    let made = change(&mut e, &s, &id, "add", None);

    let mut now = element(&e, &s, &last);
    let base = now.base_mut();
    (base.x, base.w, base.y, base.h) = {
        let b = kept.base();
        (b.x, b.w, b.y, b.h)
    };
    assert_eq!(now, kept, "all but its box is as it was");
    let new = element(&e, &s, made["title"].as_str().unwrap());
    let run = &new.text().unwrap().paragraphs[0].runs;
    assert_eq!((run.len(), run[0].t.as_str()), (1, "Next"));
    assert_eq!(run[0].color.as_deref(), Some("accent2"));
    assert!(run[0].italic && run[0].link.is_none());
    assert_eq!(new.base().step_states.get(&0), Some(&StepState::Hidden));
    assert!(new.base().link.is_none() && new.base().name.is_none());
    let figures: Vec<String> = drawn(&e, &s, &id)
        .into_iter()
        .map(|d| d.0)
        .filter(|w| w.parse::<u32>().is_ok())
        .collect();
    assert_eq!(figures, ["1", "2", "3", "4"]);

    // One in the middle goes: the rest close up, count again, and keep their words.
    change(&mut e, &s, &id, "remove", Some(1));
    let words: Vec<String> = drawn(&e, &s, &id).into_iter().map(|d| d.0).collect();
    assert!(words.contains(&"Ask them".to_owned()) && !words.contains(&"Then".to_owned()));
    assert!(words.contains(&"3".to_owned()) && !words.contains(&"4".to_owned()));
    assert_eq!(
        element(&e, &s, &id).base().name.as_deref(),
        Some("Our way of working")
    );
}

#[test]
fn a_picture_and_whatever_else_stands_in_the_part_are_kept() {
    let (mut e, s, id) = with_part("team");
    let part = element(&e, &s, &id);
    let first = part.children()[0].clone();
    assert!(matches!(&first, Element::Image(_)));
    let (x, y, w, h) = part.base().rect().unwrap();
    let note = json!({ "type": "text", "id": "note", "x": x, "y": y + h + 4.0, "w": w, "h": 24,
        "text": { "paragraphs": [{ "runs": [{ "t": "All of them" }] }] } });
    let mut children: Vec<Value> = part.children().iter().map(|c| json!(c)).collect();
    children[0]["src"] = json!("assets/ada.png");
    children[0]["mask"] = json!("ellipse");
    children.push(note);
    e.apply("delete_elements", json!({ "slide": s, "ids": [id] }))
        .unwrap();
    let group = json!({ "type": "group", "id": id, "x": x, "y": y, "w": w, "h": h + 28.0,
        "children": children });
    e.apply("add_elements", json!({ "slide": s, "elements": [group] }))
        .unwrap();

    let made = change(&mut e, &s, &id, "add", Some(1));
    let note = element(&e, &s, "note");
    assert_eq!(note.base().rect(), Some((x, y + h + 4.0, w, 24.0)));
    let Element::Image(kept) = element(&e, &s, first.id()) else {
        panic!("a picture")
    };
    assert_eq!(kept.src, "assets/ada.png");
    let new = made["ids"][0].as_str().unwrap();
    let Element::Image(ImageEl { src, mask, .. }) = element(&e, &s, new) else {
        panic!("a place for a picture")
    };
    assert!(src.is_empty() && mask == kept.mask);
}

#[test]
fn a_part_that_is_uneven_full_or_down_to_two_says_so_and_is_left_alone() {
    let (mut e, s, id) = with_part("steps");
    for _ in 0..2 {
        change(&mut e, &s, &id, "add", None);
    }
    assert!(seen(&e, &s, &id).unwrap().end.is_none());
    assert!(refusal(&mut e, &s, &id, "add").contains("at most 5"));
    for _ in 0..3 {
        change(&mut e, &s, &id, "remove", Some(0));
    }
    assert!(!seen(&e, &s, &id).unwrap().can_remove);
    assert!(refusal(&mut e, &s, &id, "remove").contains("fewest"));

    let (mut e, s, id) = with_part("steps");
    let second = seen(&e, &s, &id).unwrap().items[1].title.clone();
    let x = element(&e, &s, &second).base().x.unwrap();
    patch(&mut e, &s, &second, json!({ "x": x + 30.0 }));
    let before = bytes(e.deck());
    assert!(seen(&e, &s, &id).is_none());
    assert!(refusal(&mut e, &s, &id, "add").contains("evenly"));
    assert_eq!(bytes(e.deck()), before);

    for kind in ["two-by-two", "quote", "key-number"] {
        let (e, s, id) = with_part(kind);
        assert!(seen(&e, &s, &id).is_none(), "{kind}");
    }
}

#[test]
fn an_agenda_keeps_its_points_and_its_count() {
    let (mut e, s, id) = with_part("agenda");
    let list = element(&e, &s, &id).children()[0].id().to_owned();
    let line = |t: &str, level: u8, start: Option<u32>| {
        let mut p = json!({ "list": "number", "level": level, "runs": [{ "t": t }] });
        if let Some(n) = start {
            p["start"] = json!(n);
        }
        p
    };
    let text = json!({ "paragraphs": [
        line("One", 0, Some(3)), line("under one", 1, None), line("Two", 0, None), line("Three", 0, None),
    ]});
    patch(&mut e, &s, &list, json!({ "text": text }));
    let words = |e: &Engine| element(e, &s, &list).text().unwrap().plain_text();
    let made = change(&mut e, &s, &id, "add", Some(1));
    assert_eq!(made["title"], list.as_str());
    assert_eq!(words(&e), "One\nunder one\nWhat comes next\nTwo\nThree");
    change(&mut e, &s, &id, "remove", Some(0));
    assert_eq!(words(&e), "What comes next\nTwo\nThree");
    let text = element(&e, &s, &list).text().cloned().unwrap();
    assert_eq!(text.paragraphs[0].start, Some(3));
}

#[test]
fn a_card_grid_takes_a_card_and_gives_it_back() {
    let mut e = engine();
    let s = add(&mut e, "blank", json!({}));
    let grid = json!({ "type": "card-grid", "id": "cards", "x": 60, "y": 60, "w": 800, "h": 200,
        "cards": [{ "title": "Plan", "body": "First." }, { "title": "Act" }] });
    e.apply("add_elements", json!({ "slide": s, "elements": [grid] }))
        .unwrap();
    let before = bytes(e.deck());
    change(&mut e, &s, "cards", "add", Some(1));
    let titles = |e: &Engine| match element(e, &s, "cards") {
        Element::CardGrid(g) => g.cards.into_iter().map(|c| c.title).collect::<Vec<_>>(),
        _ => Vec::new(),
    };
    assert_eq!(titles(&e), ["Plan", "Card 3", "Act"]);
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
    change(&mut e, &s, "cards", "remove", Some(0));
    assert_eq!(titles(&e), ["Act"]);
    refusal(&mut e, &s, "cards", "remove");
}

/// The parts an earlier version drew: discs with figures, dates above and below their line, a coloured
/// round for a face, headings in filled shapes.
#[test]
fn the_parts_of_older_decks_grow_too() {
    let text = |t: &str, x: f64, y: f64, w: f64, h: f64| {
        json!({ "type": "text", "id": "", "x": x, "y": y, "w": w, "h": h,
            "text": { "paragraphs": [{ "runs": [{ "t": t }] }] } })
    };
    let shape = |kind: &str, t: Option<&str>, x: f64, y: f64, w: f64, h: f64| {
        let mut made =
            json!({ "type": "shape", "id": "", "shape": kind, "x": x, "y": y, "w": w, "h": h });
        if let Some(t) = t {
            made["text"] = json!({ "paragraphs": [{ "runs": [{ "t": t }] }] });
        }
        made
    };
    let mut agenda = vec![text("Agenda", 80.0, 80.0, 670.0, 60.0)];
    let mut dates = vec![json!({ "type": "line", "id": "", "x": 98, "y": 200, "w": 767, "h": 0 })];
    let mut team = Vec::new();
    for i in 0..4 {
        let k = f64::from(i);
        let y = (163.0 + k * 73.7).round();
        agenda.push(shape(
            "ellipse",
            Some(&(i + 1).to_string()),
            80.0,
            y,
            60.0,
            60.0,
        ));
        agenda.push(text("A part", 167.0, y, 580.0, 60.0));
        let (x, up) = ((113.0 + k * 196.0).round(), i % 2 == 0);
        dates.push(shape("ellipse", None, x + 69.0, 187.0, 34.0, 26.0));
        dates.push(text("2022", x, if up { 113.0 } else { 234.0 }, 171.0, 30.0));
        dates.push(text("What", x, if up { 143.0 } else { 264.0 }, 171.0, 43.0));
        if i < 3 {
            let x = 80.0 + (k * 261.0).round();
            team.push(shape("ellipse", None, x + 61.0, 100.0, 138.0, 97.0));
            team.push(text("Name", x, 213.0, 246.0, 49.0));
            team.push(text("Role", x, 267.0, 246.0, 43.0));
        }
    }
    for (what, children, n) in [
        ("agenda", agenda, 4),
        ("dates", dates, 4),
        ("team", team, 3),
    ] {
        let mut e = engine();
        let s = add(&mut e, "blank", json!({}));
        let group = json!({ "type": "group", "id": "part", "x": 80, "y": 80, "w": 800, "h": 380,
            "children": children });
        e.apply("add_elements", json!({ "slide": s, "elements": [group] }))
            .unwrap();
        assert_eq!(
            seen(&e, &s, "part").map(|p| p.items.len()),
            Some(n),
            "{what}"
        );
        change(&mut e, &s, "part", "add", None);
        assert_eq!(
            seen(&e, &s, "part").map(|p| p.items.len()),
            Some(n + 1),
            "{what}"
        );
        change(&mut e, &s, "part", "remove", Some(1));
        assert_eq!(
            seen(&e, &s, "part").map(|p| p.items.len()),
            Some(n),
            "{what}"
        );
        let part = element(&e, &s, "part");
        assert_eq!(part.children().len(), children.len(), "{what}");
    }
}
