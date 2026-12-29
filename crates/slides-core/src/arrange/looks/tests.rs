use serde_json::json;

use super::*;
use crate::ops::Engine;

/// A deck whose second slide has the layout, the words and what else is asked for.
fn deck(layout: &str, content: serde_json::Value, more: serde_json::Value) -> (Engine, String) {
    let mut engine = Engine::create("t", "Light", 5).expect("a deck");
    let id = engine
        .apply("add_slide", json!({ "layout": layout, "content": content }))
        .expect("a slide")
        .output["slide"]
        .as_str()
        .expect("an id")
        .to_owned();
    if more.as_array().is_some_and(|m| !m.is_empty()) {
        engine
            .apply("add_elements", json!({ "slide": id, "elements": more }))
            .expect("the elements");
    }
    (engine, id)
}

fn looks(engine: &Engine, id: &str) -> Vec<Look> {
    ideas(engine.deck(), id).iter().map(|i| i.look).collect()
}

fn words(elements: &[Element], out: &mut String) {
    for e in elements {
        match e {
            Element::Text(t) => out.push_str(&t.text.plain_text()),
            Element::Table(t) => {
                for cell in t.rows.iter().flat_map(|r| &r.cells) {
                    out.push_str(&cell.text.plain_text());
                    out.push(' ');
                }
            }
            _ => words(e.children(), out),
        }
        out.push(' ');
    }
}

#[test]
fn a_list_can_be_steps_columns_or_a_table() {
    let body = "- Cut: the tubes\n- Weld: the frame\n- Paint: two coats\n- Ride: at last";
    let (engine, id) = deck(
        "title-body",
        json!({ "title": "Made", "body": body }),
        json!([]),
    );
    assert_eq!(
        looks(&engine, &id),
        [Look::Steps, Look::TwoByTwo, Look::Table, Look::Columns]
    );
    for idea in ideas(engine.deck(), &id) {
        let mut said = String::new();
        words(&idea.slide.elements, &mut said);
        for word in ["Made", "Cut", "tubes", "Weld", "coats", "Ride", "last"] {
            assert!(said.contains(word), "{:?} lost {word}: {said}", idea.look);
        }
    }
}

#[test]
fn dates_are_offered_as_a_timeline() {
    let body = "- 1817: Drais rides\n- 1885: the Rover\n- 1888: the tyre";
    let (engine, id) = deck(
        "title-body",
        json!({ "title": "When", "body": body }),
        json!([]),
    );
    assert_eq!(looks(&engine, &id), [Look::Timeline, Look::Table]);
}

#[test]
fn a_picture_with_words_can_change_sides_and_one_with_a_title_can_fill_the_slide() {
    let photo =
        json!([{ "type": "image", "src": "assets/a.png", "x": 100, "y": 200, "w": 300, "h": 200 }]);
    let both = json!({ "title": "The frame", "body": "- light" });
    let (engine, id) = deck("title-body", both, photo.clone());
    assert_eq!(looks(&engine, &id), [Look::PictureRight, Look::PictureLeft]);
    let (engine, id) = deck("title-only", json!({ "title": "The frame" }), photo);
    assert_eq!(looks(&engine, &id), [Look::PictureFull, Look::PictureLarge]);
}

#[test]
fn a_figure_and_a_quotation_stand_on_their_own() {
    let body = "73% of riders wear a helmet";
    let (engine, id) = deck(
        "title-body",
        json!({ "title": "Safe", "body": body }),
        json!([]),
    );
    assert_eq!(looks(&engine, &id), [Look::KeyNumber]);
    let body = "\u{201c}It has done more than anything else.\u{201d}";
    let (engine, id) = deck("title-body", json!({ "body": body }), json!([]));
    let found = ideas(engine.deck(), &id);
    assert_eq!(found[0].look, Look::Quote);
    assert_eq!(found[0].slide.layout, "quote");
}

#[test]
fn a_slide_arranged_by_hand_and_an_empty_one_get_no_ideas() {
    let shape =
        json!([{ "type": "shape", "shape": "rect", "x": 100, "y": 200, "w": 300, "h": 200 }]);
    let body = json!({ "title": "Made", "body": "- a\n- b\n- c" });
    let (engine, id) = deck("title-body", body, shape);
    assert!(looks(&engine, &id).is_empty());
    let (engine, id) = deck("title-body", json!({}), json!([]));
    assert!(looks(&engine, &id).is_empty());
}

#[test]
fn a_look_is_one_step_and_undo_takes_it_back() {
    let body = json!({ "title": "Made", "body": "- a\n- b\n- c" });
    let (mut engine, id) = deck("title-body", body, json!([]));
    let before = engine.deck().slide(&id).cloned();
    engine
        .apply("rearrange_slide", json!({ "slide": id, "look": "steps" }))
        .expect("it fits");
    assert_ne!(engine.deck().slide(&id), before.as_ref());
    engine.undo().expect("a step");
    assert_eq!(engine.deck().slide(&id), before.as_ref());
    assert!(
        engine
            .apply("rearrange_slide", json!({ "slide": id, "look": "quote" }))
            .is_err()
    );
}
