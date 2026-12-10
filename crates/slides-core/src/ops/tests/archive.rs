//! Putting slides aside in the deck's archive and bringing them back: the slide goes whole, undo and redo
//! are byte exact, and nothing outside the flow of the slides can see it.

use serde_json::json;

use super::{add, bytes, engine, text_box};
use crate::canonical;
use crate::error::Error;
use crate::ops::Engine;

fn ids(e: &Engine) -> Vec<String> {
    e.deck().slides.iter().map(|s| s.id.clone()).collect()
}

/// A deck of a cover and three slides (a, b, c) that each hold a text box.
fn deck_of_three() -> (Engine, [String; 3]) {
    let mut e = engine();
    let mut made = Vec::new();
    for words in ["alpha", "beta", "gamma"] {
        let slide = add(&mut e, "title-body", json!({ "title": words }));
        text_box(&mut e, &slide, 10.0, 10.0, 100.0, 40.0, words);
        made.push(slide);
    }
    let [a, b, c]: [String; 3] = made.try_into().unwrap();
    (e, [a, b, c])
}

#[test]
fn archiving_a_slide_takes_it_out_of_the_flow_and_keeps_it_whole_in_the_deck() {
    let (mut e, [a, b, c]) = deck_of_three();
    let before = bytes(e.deck());
    let whole = e.deck().slide(&b).unwrap().clone();
    e.apply("set_slide_flags", json!({ "ids": [b], "archived": true }))
        .unwrap();
    assert_eq!(ids(&e)[1..], [a.clone(), c.clone()]);
    assert_eq!(e.deck().archive.len(), 1);
    assert_eq!(e.deck().archive[0].slide, whole, "the slide is kept whole");
    assert_eq!(e.deck().archive[0].after.as_deref(), Some(a.as_str()));
    assert!(bytes(e.deck()).contains("\"archive\""));
    // Undo and redo are byte exact.
    let after = bytes(e.deck());
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
    e.redo().unwrap();
    assert_eq!(bytes(e.deck()), after);
}

#[test]
fn a_deck_with_nothing_archived_has_no_archive_key() {
    let (e, _) = deck_of_three();
    assert!(!bytes(e.deck()).contains("archive"));
}

#[test]
fn restoring_puts_the_slide_back_at_its_old_place_or_at_the_end() {
    let (mut e, [a, b, c]) = deck_of_three();
    let original = bytes(e.deck());
    e.apply("set_slide_flags", json!({ "ids": [b], "archived": true }))
        .unwrap();
    e.apply("set_slide_flags", json!({ "ids": [b], "archived": false }))
        .unwrap();
    assert_eq!(bytes(e.deck()), original, "back where it stood, as it was");
    assert!(e.deck().archive.is_empty());

    e.apply("set_slide_flags", json!({ "ids": [a], "archived": true }))
        .unwrap();
    e.apply(
        "set_slide_flags",
        json!({ "ids": [a], "archived": false, "toEnd": true }),
    )
    .unwrap();
    assert_eq!(ids(&e)[1..], [b.clone(), c.clone(), a.clone()]);

    // The slide it followed is gone: the end is the place left.
    e.apply("set_slide_flags", json!({ "ids": [c], "archived": true }))
        .unwrap();
    e.apply("delete_slides", json!({ "ids": [b] })).unwrap();
    e.apply("set_slide_flags", json!({ "ids": [c], "archived": false }))
        .unwrap();
    assert_eq!(ids(&e).last(), Some(&c));
}

#[test]
fn a_first_slide_goes_back_first() {
    let mut e = engine();
    let first = e.deck().slides[0].id.clone();
    let b = add(&mut e, "title-body", json!({}));
    e.apply(
        "set_slide_flags",
        json!({ "ids": [first], "archived": true }),
    )
    .unwrap();
    assert_eq!(e.deck().archive[0].after, None);
    assert_eq!(ids(&e), std::slice::from_ref(&b));
    e.apply(
        "set_slide_flags",
        json!({ "ids": [first], "archived": false }),
    )
    .unwrap();
    assert_eq!(ids(&e), [first, b]);
}

#[test]
fn a_deck_keeps_a_slide_in_its_flow_and_names_must_be_right() {
    let (mut e, [a, ..]) = deck_of_three();
    let all = ids(&e);
    assert!(matches!(
        e.apply("set_slide_flags", json!({ "ids": all, "archived": true })),
        Err(Error::Refused { .. })
    ));
    assert!(matches!(
        e.apply(
            "set_slide_flags",
            json!({ "ids": ["s-nope"], "archived": true })
        ),
        Err(Error::NoSuchSlide { .. } | Error::Refused { .. } | Error::BadInput { .. })
    ));
    // A slide that is not archived cannot be restored.
    assert!(
        e.apply("set_slide_flags", json!({ "ids": [a], "archived": false }))
            .is_err()
    );
}

#[test]
fn a_slide_made_while_it_was_away_never_takes_its_id() {
    let (mut e, [_, b, _]) = deck_of_three();
    e.apply("set_slide_flags", json!({ "ids": [b], "archived": true }))
        .unwrap();
    for _ in 0..30 {
        let id = add(&mut e, "title-body", json!({}));
        assert_ne!(id, b, "a new slide does not reuse an archived slide's id");
    }
    // A copy of the file with the id taken anyway: restoring gives the slide a new one rather than two the same.
    let mut deck = e.deck().clone();
    let mut twin = deck.archive[0].slide.clone();
    twin.id = deck.slides[1].id.clone();
    deck.archive[0].slide = twin;
    let mut e = Engine::new(deck, 9);
    let taken = e.deck().slides[1].id.clone();
    e.apply(
        "set_slide_flags",
        json!({ "ids": [taken], "archived": false }),
    )
    .unwrap();
    let all = ids(&e);
    let mut sorted = all.clone();
    sorted.sort();
    sorted.dedup();
    assert_eq!(sorted.len(), all.len(), "no id twice");
    assert!(e.deck().archive.is_empty());
}

#[test]
fn a_section_that_began_at_an_archived_slide_begins_at_the_next_slide() {
    let (mut e, [a, b, c]) = deck_of_three();
    e.apply("add_section", json!({ "at": b, "title": "Part two" }))
        .unwrap();
    e.apply("set_slide_flags", json!({ "ids": [b], "archived": true }))
        .unwrap();
    assert_eq!(e.deck().sections[0].starts_at, c);
    e.undo().unwrap();
    assert_eq!(e.deck().sections[0].starts_at, b);
    let _ = a;
}

#[test]
fn two_sections_whose_slides_go_together_never_begin_at_the_same_slide() {
    let (mut e, [a, b, c]) = deck_of_three();
    e.apply("add_section", json!({ "at": a, "title": "One" }))
        .unwrap();
    e.apply("add_section", json!({ "at": b, "title": "Two" }))
        .unwrap();
    let before = bytes(e.deck());
    e.apply(
        "set_slide_flags",
        json!({ "ids": [a, b], "archived": true }),
    )
    .unwrap();
    let starts: Vec<&str> = e
        .deck()
        .sections
        .iter()
        .map(|s| s.starts_at.as_str())
        .collect();
    // Both began at slides that went, and the next slide left is `c` for each: it is the first one's, and the second goes.
    assert_eq!(starts, [c.as_str()]);
    assert_eq!(e.deck().sections[0].title, "One");
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn deleting_slides_passes_their_sections_on_one_to_a_slide() {
    let (mut e, [a, b, c]) = deck_of_three();
    e.apply("add_section", json!({ "at": a, "title": "One" }))
        .unwrap();
    e.apply("add_section", json!({ "at": b, "title": "Two" }))
        .unwrap();
    e.apply("delete_slides", json!({ "ids": [a, b] })).unwrap();
    let starts: Vec<&str> = e
        .deck()
        .sections
        .iter()
        .map(|s| s.starts_at.as_str())
        .collect();
    assert_eq!(starts, [c.as_str()]);
}

#[test]
fn the_changes_it_reports_carry_the_archive_to_a_copy_of_the_deck() {
    let (mut e, [_, b, _]) = deck_of_three();
    let mut mirror = e.deck().clone();
    for input in [
        json!({ "ids": [b], "archived": true }),
        json!({ "ids": [b], "archived": false, "toEnd": true }),
    ] {
        let applied = e.apply("set_slide_flags", input).unwrap();
        applied.changes.apply_to(&mut mirror);
        assert_eq!(bytes(&mirror), bytes(e.deck()));
    }
}

#[test]
fn an_archived_slide_keeps_what_this_build_does_not_know_and_reads_back_the_same_bytes() {
    let (mut e, [_, b, _]) = deck_of_three();
    e.apply("set_slide_flags", json!({ "ids": [b], "archived": true }))
        .unwrap();
    let mut value = canonical::to_value(e.deck()).unwrap();
    value["archive"][0]["slide"]["future"] = json!({ "kept": true });
    value["archive"][0]["alsoFuture"] = json!(7);
    canonical::canonicalize(&mut value);
    let text = format!("{}\n", serde_json::to_string_pretty(&value).unwrap());
    let read = canonical::parse(&text).unwrap();
    assert_eq!(bytes(&read), text, "unknown fields come back byte for byte");
}

#[test]
fn bringing_a_whole_version_back_keeps_what_is_archived_and_never_repeats_an_id() {
    let (mut e, [a, b, c]) = deck_of_three();
    let old = e.deck().clone();
    e.apply("set_slide_flags", json!({ "ids": [c], "archived": true }))
        .unwrap();
    e.apply("delete_slides", json!({ "ids": [b] })).unwrap();
    e.apply("replace_deck", json!({ "deck": old.clone() }))
        .unwrap();
    // `c` is in the old version's flow, so it is no longer also in the archive.
    assert!(e.deck().archive.is_empty());
    assert_eq!(ids(&e)[1..], [a.clone(), b.clone(), c.clone()]);
    // A slide archived now that the old version never had stays archived.
    let extra = add(&mut e, "title-body", json!({}));
    e.apply(
        "set_slide_flags",
        json!({ "ids": [extra], "archived": true }),
    )
    .unwrap();
    e.apply("delete_slides", json!({ "ids": [b] })).unwrap();
    e.apply("replace_deck", json!({ "deck": old })).unwrap();
    assert_eq!(ids(&e)[1..], [a.clone(), b.clone(), c.clone()]);
    assert_eq!(e.deck().archive.len(), 1);
    assert_eq!(e.deck().archive[0].slide.id, extra);
    e.undo().unwrap();
    assert_eq!(ids(&e)[1..], [a, c]);
    assert_eq!(e.deck().archive.len(), 1);
}

#[test]
fn put_slide_takes_a_layout_that_exists_for_a_slide_whose_layout_was_deleted_since() {
    let (mut e, [_, b, _]) = deck_of_three();
    let mut older = e.deck().slide(&b).unwrap().clone();
    older.layout = "deleted-since".into();
    older.notes = "from the old version".into();
    let before = bytes(e.deck());
    // Like bringing the slide back from the archive, it keeps its own elements and gets a layout the theme has.
    e.apply("put_slide", json!({ "slide": older, "after": null }))
        .unwrap();
    let put = e.deck().slide(&b).unwrap();
    assert_eq!(put.notes, "from the old version");
    assert!(e.deck().theme.layout(&put.layout).is_some());
    assert_eq!(put.elements.len(), older.elements.len());
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn put_slide_replaces_a_slide_with_an_older_one_or_puts_a_removed_one_back() {
    let (mut e, [a, b, c]) = deck_of_three();
    let older = e.deck().slide(&b).unwrap().clone();
    e.apply("set_notes", json!({ "slide": b, "notes": "changed since" }))
        .unwrap();
    let changed = bytes(e.deck());
    e.apply("put_slide", json!({ "slide": older, "after": a }))
        .unwrap();
    assert_eq!(e.deck().slide(&b).unwrap().notes, "");
    assert_eq!(ids(&e)[1..], [a.clone(), b.clone(), c.clone()], "in place");
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), changed);

    // A slide that is gone comes back after the slide it followed, or at the end when that is gone too.
    e.apply("delete_slides", json!({ "ids": [b] })).unwrap();
    e.apply("put_slide", json!({ "slide": older, "after": a }))
        .unwrap();
    assert_eq!(ids(&e)[1..], [a.clone(), b.clone(), c.clone()]);
    e.apply("delete_slides", json!({ "ids": [b, a] })).unwrap();
    e.apply("put_slide", json!({ "slide": older, "after": a }))
        .unwrap();
    assert_eq!(ids(&e).last(), Some(&b));
}
