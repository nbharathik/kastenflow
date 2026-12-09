//! Tags on slides: a few words that sort slides by topic. Added to and taken from several slides at once, tidied
//! (trimmed, one of each, case aside), byte exact under undo, and written only when a slide has some.

use serde_json::json;

use super::{add, bytes, engine};

#[test]
fn tags_are_added_to_several_slides_tidied_and_taken_away() {
    let mut e = engine();
    let a = add(&mut e, "title-body", json!({ "title": "alpha" }));
    let b = add(&mut e, "title-body", json!({ "title": "beta" }));
    let before = bytes(e.deck());
    assert!(
        !before.contains("\"tags\""),
        "no tags key until a slide has tags"
    );

    e.apply(
        "set_slide_flags",
        json!({ "ids": [a, b], "addTags": [" Pricing ", "", "pricing", "Q3"] }),
    )
    .unwrap();
    assert_eq!(e.deck().slide(&a).unwrap().tags, ["Pricing", "Q3"]);
    assert_eq!(e.deck().slide(&b).unwrap().tags, ["Pricing", "Q3"]);

    e.apply(
        "set_slide_flags",
        json!({ "ids": [b], "removeTags": ["q3"] }),
    )
    .unwrap();
    assert_eq!(e.deck().slide(&b).unwrap().tags, ["Pricing"]);
    assert_eq!(e.deck().slide(&a).unwrap().tags, ["Pricing", "Q3"]);

    let after = bytes(e.deck());
    e.undo().unwrap();
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
    e.redo().unwrap();
    e.redo().unwrap();
    assert_eq!(bytes(e.deck()), after);
}

#[test]
fn tags_are_not_combined_with_archiving_and_have_a_limit() {
    let mut e = engine();
    let a = add(&mut e, "title-body", json!({ "title": "alpha" }));
    assert!(
        e.apply(
            "set_slide_flags",
            json!({ "ids": [a], "archived": true, "addTags": ["x"] })
        )
        .is_err()
    );
    let long = "x".repeat(41);
    assert!(
        e.apply("set_slide_flags", json!({ "ids": [a], "addTags": [long] }))
            .is_err()
    );
}
