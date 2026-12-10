//! The script mark must still hold after the deck is saved and opened again: the file writes keys sorted and whole
//! numbers without a fraction, so the signature cannot depend on either.

use serde_json::json;

use super::{is_untouched, signature, stamp_script};
use crate::canonical;
use crate::ops::Engine;

#[test]
fn a_slide_a_script_made_is_still_untouched_after_the_deck_is_saved_and_opened_again() {
    let mut e = Engine::create("Script marks", "Light", 3).unwrap();
    let id = e
        .apply("add_slide", json!({ "layout": "blank" }))
        .unwrap()
        .output["slide"]
        .as_str()
        .unwrap()
        .to_owned();
    let mut deck = e.deck().clone();
    {
        // Fields this build does not list, written out of order and with a whole number as a float.
        let slide = deck.slide_mut(&id).unwrap();
        slide
            .extra
            .insert("zeta".to_owned(), json!({ "b": 1.0, "a": [2.0, 3.5] }));
        slide.extra.insert("alpha".to_owned(), json!(4.0));
        stamp_script(slide, "demo", 1_762_000_000_000);
        assert!(is_untouched(slide, "demo"), "as the script left it");
    }
    let before = signature(deck.slide(&id).unwrap());

    let reopened = canonical::parse(&canonical::write(&deck).unwrap()).unwrap();
    let slide = reopened.slide(&id).unwrap();
    assert_eq!(
        signature(slide),
        before,
        "the same content, the same signature"
    );
    assert!(is_untouched(slide, "demo"), "after save and reopen");
}
