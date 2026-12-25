//! Slides and elements from another deck that keep the look they had there, and code that comes to a
//! slot for code.

use serde_json::{Value, json};

use super::{add, bytes, engine};
use crate::model::{Element, Slide, Theme};
use crate::ops::Engine;
use crate::resolve::background_of;

/// A deck in another theme, with a slide on `layout` and what its slots hold.
fn other(theme: &str, layout: &str, content: Value) -> (Theme, Slide) {
    let mut deck = Engine::create("Other", theme, 11).unwrap_or_else(|e| panic!("{e}"));
    let id = add(&mut deck, layout, content);
    let slide = deck.deck().slide(&id).cloned();
    (
        deck.deck().theme.clone(),
        slide.unwrap_or_else(|| panic!("the slide is there")),
    )
}

fn apply(e: &mut Engine, op: &str, input: Value) -> Value {
    e.apply(op, input)
        .unwrap_or_else(|err| panic!("{err}"))
        .output
}

#[test]
fn slides_that_keep_their_look_bring_a_layout_with_its_ground_and_type() {
    let mut e = engine();
    let (theme, slide) = other(
        "Dark",
        "title-body",
        json!({ "title": "T", "body": "- one" }),
    );
    let before = bytes(e.deck());
    let layouts = e.deck().theme.layouts.len();
    let input = json!({ "slides": [slide], "ownLook": theme });
    let out = apply(&mut e, "add_slides", input.clone());
    let id = out["slides"][0].as_str().unwrap_or_default().to_owned();
    let deck = e.deck();
    let pasted = deck.slide(&id).unwrap_or_else(|| panic!("pasted"));
    let ground = background_of(&deck.theme, pasted).and_then(|b| b.color.clone());
    assert_eq!(ground.as_deref(), Some(theme.colors.bg1.as_str()));
    let layout = deck.theme.layout(&pasted.layout);
    let title = layout
        .and_then(|l| l.placeholder("title")?.style.clone())
        .and_then(|name| deck.theme.text_style(&name).cloned())
        .unwrap_or_else(|| panic!("the title has its style"));
    assert_eq!(title.color, theme.colors.text1);
    assert_eq!(title.font, theme.fonts.heading.family);
    // The words are still the title's and the body's, in their slots.
    assert_eq!(
        pasted.elements[0].base().placeholder.as_deref(),
        Some("title")
    );
    // The deck's own colours are untouched, and a second paste uses the same layout.
    assert_ne!(deck.theme.colors.bg1, theme.colors.bg1);
    assert_eq!(deck.theme.layouts.len(), layouts + 1);
    apply(&mut e, "add_slides", input);
    assert_eq!(e.deck().theme.layouts.len(), layouts + 1);
    e.undo();
    e.undo();
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn elements_that_keep_their_look_say_their_colour_and_typeface_themselves() {
    let mut e = engine();
    let slide = add(&mut e, "blank", json!({}));
    let (theme, _) = other("Dark", "blank", json!({}));
    let elements = json!([
        { "type": "text", "id": "a", "x": 10, "y": 10, "w": 200, "h": 40,
          "text": { "paragraphs": [{ "runs": [{ "t": "text1" }] }] } },
        { "type": "shape", "id": "b", "shape": "rect", "x": 10, "y": 90, "w": 90, "h": 40,
          "style": { "fill": { "color": "accent2" } } }
    ]);
    apply(
        &mut e,
        "paste_elements",
        json!({ "slide": slide, "elements": elements, "ownLook": theme }),
    );
    let on = &e
        .deck()
        .slide(&slide)
        .unwrap_or_else(|| panic!("there"))
        .elements;
    let Element::Text(words) = &on[0] else {
        panic!("words")
    };
    let run = &words.text.paragraphs[0].runs[0];
    assert_eq!(run.t, "text1");
    assert_eq!(run.color.as_deref(), Some(theme.colors.text1.as_str()));
    assert_eq!(run.font.as_deref(), Some(theme.fonts.body.family.as_str()));
    let fill = on[1].base().style.as_ref().and_then(|s| s.fill.clone());
    assert_eq!(fill.map(|f| f.color), Some(theme.colors.accent2.clone()));
}

#[test]
fn code_for_a_slot_of_code_is_a_block_of_code() {
    let mut e = engine();
    for (words, language, code) in [
        ("def f():\n    return 1", "python", "def f():\n    return 1"),
        ("```rust\nfn main() {}\n```", "rust", "fn main() {}"),
        ("Just some words", "text", "Just some words"),
    ] {
        let id = add(&mut e, "code", json!({ "title": "C", "code": words }));
        let slide = e.deck().slide(&id).unwrap_or_else(|| panic!("there"));
        let block = slide.elements.iter().find_map(|e| match e {
            Element::Code(c) => Some(c),
            _ => None,
        });
        let block = block.unwrap_or_else(|| panic!("a block for {words}"));
        assert_eq!(
            (block.language.as_str(), block.code.as_str()),
            (language, code)
        );
        assert_eq!(block.base.placeholder.as_deref(), Some("code"));
    }
    // An empty slot is still one to write in.
    let id = add(&mut e, "code", json!({ "title": "C" }));
    let slide = e.deck().slide(&id).unwrap_or_else(|| panic!("there"));
    assert!(slide.elements.iter().all(|e| matches!(e, Element::Text(_))));
}
