//! The day a deck is given as a talk: kept in the file, one step of undo, and this deck's alone.

use serde_json::json;

use super::{bytes, engine};
use crate::canonical;
use crate::ops::{Engine, template_of};

fn given() -> serde_json::Value {
    json!({ "talkDay": { "day": "2026-10-09", "time": "10:00", "minutes": 15, "place": "Room 4" } })
}

#[test]
fn a_day_is_set_moved_and_taken_away_each_as_one_step_of_undo() {
    let mut e = engine();
    let before = bytes(e.deck());
    assert!(
        !before.contains("talkDay"),
        "a deck without one says nothing"
    );
    e.apply("set_present", given()).unwrap();
    let with = bytes(e.deck());
    assert_eq!(bytes(&canonical::parse(&with).unwrap()), with);
    assert!(with.contains("\"formatVersion\": 1"));
    e.apply("set_present", json!({ "talkDay": { "day": "" } }))
        .unwrap();
    assert_eq!(bytes(e.deck()), before);
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), with);
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn another_setting_leaves_the_day_and_its_unknown_fields() {
    let mut e = engine();
    e.apply("set_present", given()).unwrap();
    let newer = bytes(e.deck()).replace(
        "\"time\": \"10:00\"",
        "\"time\": \"10:00\",\n      \"zoom\": 7",
    );
    assert!(newer.contains("zoom"));
    let mut e = Engine::new(canonical::parse(&newer).unwrap(), 5);
    assert_eq!(bytes(e.deck()), newer);
    e.apply("set_present", json!({ "loop": true })).unwrap();
    e.apply("set_present", json!({ "loop": false })).unwrap();
    assert_eq!(bytes(e.deck()), newer);
    // A caller that sends only the fields it knows takes nothing away either.
    e.apply("set_present", given()).unwrap();
    assert_eq!(bytes(e.deck()), newer);
}

#[test]
fn what_is_no_day_time_or_length_is_refused_and_changes_nothing() {
    let mut e = engine();
    let before = bytes(e.deck());
    for wrong in [
        json!({ "day": "2026-02-29" }),
        json!({ "day": "friday" }),
        json!({ "day": "2026-10-0é" }),
        json!({ "day": "2026-10-09", "time": "25:00" }),
        json!({ "day": "2026-10-09", "time": "1é:0" }),
        json!({ "day": "2026-10-09", "minutes": 0 }),
        json!({ "day": "2026-10-09", "handIn": { "file": " " } }),
        json!({ "day": "2026-10-09", "handIn": { "file": "a.pdf", "by": "soon" } }),
    ] {
        assert!(
            e.apply("set_present", json!({ "talkDay": wrong })).is_err(),
            "{wrong}"
        );
    }
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn a_copy_and_a_template_start_without_the_day_and_new_content_keeps_it() {
    let mut e = engine();
    e.apply("set_present", given()).unwrap();
    let day = e.deck().present.talk_day.clone();
    let template = template_of(e.deck(), "Look", true, 3);
    assert_eq!(template.present.talk_day, None);
    let copy = Engine::create_from_template(e.deck(), "Copy", true, 4).unwrap();
    assert_eq!(copy.deck().present.talk_day, None);
    let other = serde_json::to_value(copy.deck()).unwrap();
    e.apply("replace_deck", json!({ "deck": other })).unwrap();
    assert_eq!(e.deck().present.talk_day, day);
}
