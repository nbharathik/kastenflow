//! Where a slide was taken from: kept by a copy, by a change of page size and in the file, and written only when
//! there is one.

use serde_json::json;

use super::{add, bytes, engine};

#[test]
fn a_slide_keeps_where_it_came_from() {
    let mut e = engine();
    add(&mut e, "title-body", json!({ "title": "alpha" }));
    let before = bytes(e.deck());
    assert!(
        !before.contains("\"origin\""),
        "no origin until a slide has one"
    );

    let origin =
        json!({ "deck": "talks/a.deck", "deckId": "d-other", "slide": "s-there", "title": "A" });
    e.apply(
        "add_slides",
        json!({ "slides": [{ "id": "s-taken", "layout": "blank", "elements": [], "origin": origin }] }),
    )
    .unwrap();
    let copy = e
        .apply("duplicate_slides", json!({ "ids": ["s-taken"] }))
        .unwrap();
    let copy = copy.output["slides"][0].as_str().unwrap().to_owned();
    e.apply("set_page_size", json!({ "preset": "4:3" }))
        .unwrap();

    let read = crate::parse(&bytes(e.deck())).unwrap();
    for id in ["s-taken", copy.as_str()] {
        let kept = serde_json::to_value(&read.slide(id).unwrap().origin).unwrap();
        assert_eq!(kept, origin, "{id}");
    }

    for _ in 0..3 {
        e.undo().unwrap();
    }
    assert_eq!(bytes(e.deck()), before);
}
