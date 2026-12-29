//! `duplicate_slide` with `from`: a slide of another deck.

use serde_json::json;

use super::{Kit, OUTLINE};
use crate::canonical;

#[test]
fn a_slide_of_another_deck_goes_to_the_end_and_that_deck_is_left_alone() {
    let mut kit = Kit::new();
    let from = kit.make(OUTLINE);
    let into = kit.make("# Other\n\n## Start\n- one");
    let mut source = kit.deck(&from);
    source.slides[1]
        .extra
        .insert("x-kept".into(), json!({ "name": "Why" }));
    source.slides[1]
        .extra
        .insert("x-script".into(), json!({ "name": "results" }));
    source.slides[1].extra.insert("x-own".into(), json!(1));
    let before = canonical::write(&source).unwrap();
    kit.store.decks.insert(from.clone(), before.clone());
    let id = source.slides[1].id.clone();

    let had = kit.deck(&into).slides.len();
    let made = kit.ok(
        "duplicate_slide",
        json!({ "deck": into, "slide": id, "from": from }),
    );
    let deck = kit.deck(&into);
    assert_eq!(deck.slides.len(), had + 1);
    let copy = deck.slides.last().unwrap();
    assert_eq!(made["result"]["slides"][0], copy.id.as_str());
    assert_eq!(copy.notes, source.slides[1].notes);
    assert_eq!(
        copy.extra.get("x-own"),
        Some(&json!(1)),
        "what is not known stays"
    );
    assert!(!copy.extra.contains_key("x-kept") && !copy.extra.contains_key("x-script"));
    assert_eq!(kit.store.decks[&from], before);
    // A second copy gets an id of its own.
    kit.ok(
        "duplicate_slide",
        json!({ "deck": into, "slide": id, "from": from, "count": 2 }),
    );
    let ids: std::collections::HashSet<String> =
        kit.deck(&into).slides.into_iter().map(|s| s.id).collect();
    assert_eq!(ids.len(), had + 3);
}

#[test]
fn a_slide_on_a_layout_this_deck_has_not_brings_its_own_look() {
    let mut kit = Kit::new();
    let from = kit.make(OUTLINE);
    let into = kit.make("# Other\n\n## Start\n- one");
    let mut source = kit.deck(&from);
    let mut layout = source
        .theme
        .layout(&source.slides[1].layout)
        .unwrap()
        .clone();
    layout.name = "lab".into();
    layout.label = "Lab".into();
    source.theme.layouts.push(layout);
    source.slides[1].layout = "lab".into();
    kit.store
        .decks
        .insert(from.clone(), canonical::write(&source).unwrap());
    let made = kit.ok(
        "duplicate_slide",
        json!({ "deck": into, "slide": 2, "from": from }),
    );
    assert_eq!(made["result"]["look"], "its own");
    let deck = kit.deck(&into);
    assert!(
        deck.theme
            .layout(&deck.slides.last().unwrap().layout)
            .is_some()
    );
}

#[test]
fn a_deck_or_slide_that_is_not_there_is_said() {
    let mut kit = Kit::new();
    let from = kit.make(OUTLINE);
    let into = kit.make("# Other\n\n## Start\n- one");
    kit.err(
        "duplicate_slide",
        json!({ "deck": into, "slide": 1, "from": "nowhere" }),
    );
    kit.err(
        "duplicate_slide",
        json!({ "deck": into, "slide": "s-gone0000", "from": from }),
    );
    let had = kit.deck(&into).slides.len();
    kit.ok(
        "duplicate_slide",
        json!({ "deck": into, "slide": 1, "from": into }),
    );
    assert_eq!(
        kit.deck(&into).slides.len(),
        had + 1,
        "its own slide is copied as ever"
    );
}
