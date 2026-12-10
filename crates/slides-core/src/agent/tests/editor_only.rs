//! What an assistant cannot do in a batch: the operations that are the editor's own (a slide of an older version,
//! the layouts and fonts a person chose, a page of the app) are not run for it, so it cannot write a slide whole,
//! with a mark that says a script made it.

use serde_json::json;

use super::{Kit, OUTLINE};
use crate::agent::edit::EDITOR_ONLY;
use crate::agent::instructions::instructions;
use crate::ops;

#[test]
fn an_assistant_cannot_put_a_slide_whole_into_a_deck_in_a_batch() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    let before = kit.store.decks[&name].clone();
    let mut slide = serde_json::to_value(&kit.deck(&name).slides[1]).unwrap();
    slide["id"] = json!("forged");
    slide["x-script"] = json!({ "name": "intro", "at": 1, "sig": "x" });
    let refused = kit.err(
        "update_elements",
        json!({ "deck": name, "operations": [
            { "op": "set_notes", "input": { "slide": 1, "notes": "Said first." } },
            { "op": "put_slide", "input": { "slide": slide } },
        ] }),
    );
    assert!(
        refused.contains("Operation 2") && refused.contains("the editor's own"),
        "{refused}"
    );
    assert_eq!(kit.store.decks[&name], before, "nothing was written");
}

#[test]
fn every_editor_only_operation_is_refused_in_a_batch_and_none_is_offered() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    let before = kit.store.decks[&name].clone();
    let offered = instructions();
    for op in EDITOR_ONLY {
        assert!(ops::names().contains(op), "{op} is not an operation");
        let refused = kit.err(
            "update_elements",
            json!({ "deck": name, "operations": [{ "op": op, "input": {} }] }),
        );
        assert!(refused.contains("the editor's own"), "{op}: {refused}");
        assert!(
            !refused.contains(&format!("{op},")) && !refused.contains(&format!(", {op}")),
            "{op} is not in the list the batch takes: {refused}"
        );
        assert!(!offered.contains(&format!("{op}, ")), "{op}");
    }
    assert_eq!(kit.store.decks[&name], before);
}

#[test]
fn the_operations_a_batch_takes_are_still_taken() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    kit.ok(
        "update_elements",
        json!({ "deck": name, "operations": [{ "op": "set_notes", "input": { "slide": 1, "notes": "Said first." } }] }),
    );
}
