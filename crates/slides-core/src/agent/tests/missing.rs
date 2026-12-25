//! What a tool says when something it was given is not there, or does not have the form it needs.

use serde_json::{Value, json};

use super::{Kit, OUTLINE, with_picture};

/// The pictures the answer's lint says are missing: the slide's element and the words.
fn missing(answer: &Value) -> Vec<(Value, String)> {
    answer["lint"]["problems"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|p| p["rule"] == "missing-picture")
        .map(|p| {
            assert_eq!(p["severity"], "error");
            (
                p["element"].clone(),
                p["message"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

#[test]
fn a_picture_that_is_not_in_the_store_is_an_error_until_it_is_there() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    let told = kit.ok(
        "set_background",
        json!({ "deck": name, "slide": 2, "background": { "image": "assets/none.png" } }),
    );
    let found = missing(&told);
    assert_eq!(found.len(), 1, "{told}");
    assert!(found[0].0.is_null(), "a background is the slide's");
    assert!(found[0].1.contains("assets/none.png"));

    let told = kit.ok(
        "add_elements",
        json!({ "deck": name, "slide": 3, "elements": [
            { "type": "image", "src": "assets/none.png", "alt": "A lake", "x": 100, "y": 200, "w": 300, "h": 200 },
            { "type": "image", "src": "https://example.org/a.png", "alt": "Far away", "x": 500, "y": 200, "w": 300, "h": 200 },
        ] }),
    );
    let found = missing(&told);
    assert_eq!(found.len(), 1, "an address is not looked for: {told}");
    assert_eq!(found[0].0, told["result"]["ids"][0]);

    let whole = kit.call("lint_deck", json!({ "deck": name })).unwrap();
    assert_eq!(whole.text.matches("missing-picture").count(), 2);

    with_picture(&mut kit, "none.png", 40, 30);
    let whole = kit.call("lint_deck", json!({ "deck": name })).unwrap();
    assert!(!whole.text.contains("missing-picture"), "{}", whole.text);
}

#[test]
fn a_comment_that_is_not_there_is_not_called_a_fault_of_the_deck() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    let why = kit.err(
        "resolve_deck_comment",
        json!({ "deck": name, "comment": "c-none" }),
    );
    assert!(why.starts_with("There is no comment `c-none`"), "{why}");
}

#[test]
fn plain_words_where_runs_belong_are_answered_with_the_form_they_need() {
    let mut kit = Kit::new();
    let name = kit.make("# T\n\n## Table\n| A | B |\n| --- | --- |\n| 1 | 2 |\n");
    let table = kit.deck(&name).slides[1]
        .elements
        .iter()
        .find(|e| matches!(e, crate::model::Element::Table(_)))
        .map(|e| e.id().to_owned())
        .unwrap();
    let why = kit.err(
        "set_cells",
        json!({ "deck": name, "slide": 2, "id": table, "at": { "row": 1, "col": 0 }, "cells": [[{ "text": "X" }]] }),
    );
    assert!(
        why.contains("paragraphs") && why.contains("markdown"),
        "{why}"
    );
    assert!(!why.contains("struct"), "{why}");
}
