//! The rules about dull and tiring slides, and that a careful deck gives none of them.

use serde_json::{Value, json};

use super::speed::fixtures;
use super::{Bench, bench, image, of_rule, shape, styled, text};
use crate::canonical;
use crate::lint::{DESIGN, Severity, lint_deck, lint_slide, rules};
use crate::model::{Background, Deck};
use crate::ops::{Engine, NewDeck};
use crate::themes;

/// What the design rules find: the rule and the slide's number.
fn design(deck: &Deck) -> Vec<(String, usize)> {
    lint_deck(deck, None)
        .issues
        .iter()
        .filter(|i| DESIGN.contains(&i.rule.as_str()))
        .map(|i| (i.rule.clone(), deck.index_of(&i.slide).unwrap() + 1))
        .collect()
}

fn count(b: &Bench, rule: &str) -> usize {
    of_rule(&b.report(), rule).len()
}

fn points(b: &mut Bench, title: &str, layout: &str) -> String {
    let body = "- The first point of this slide\n- The second point of this slide\n- The third point of this slide\n- The fourth point of this slide";
    b.add_slide(layout, json!({ "title": title, "body": body }))
        .0
}

#[test]
fn the_design_rules_are_in_the_table_and_only_info() {
    for name in DESIGN {
        let rule = rules().iter().find(|r| r.name == name);
        assert_eq!(rule.map(|r| r.severity), Some(Severity::Info), "{name}");
    }
}

#[test]
fn the_example_decks_of_every_theme_and_the_fixtures_give_no_design_hint() {
    let mut wrong = Vec::new();
    for theme in themes::all() {
        let engine = Engine::create_with(&NewDeck {
            title: "A short history of the bicycle",
            theme: &theme.name,
            size: None,
            examples: true,
            seed: 3,
        })
        .unwrap();
        wrong.extend(
            design(engine.deck())
                .into_iter()
                .map(|f| (theme.name.clone(), f)),
        );
    }
    for (name, text) in fixtures() {
        let deck = canonical::parse(&text).unwrap();
        // The fixtures are made to hold every kind of element, not to be shown. These slides are a title and at most
        // a line or two, which is what the rule is for; everything else must be quiet.
        let bare: &[usize] = match name.as_str() {
            "agent-marks.deck" => &[2, 3, 4],
            "highlight-citations.deck" => &[2],
            "text-heavy.deck" => &[6],
            _ => &[],
        };
        let expected: Vec<_> = bare.iter().map(|n| ("half-empty".to_owned(), *n)).collect();
        // `word-count` is older than the others, and some fixtures are full of words on purpose.
        let mut found = design(&deck);
        assert!(
            expected.iter().all(|f| found.contains(f)),
            "{name}: {found:?}"
        );
        found.retain(|f| f.0 != "word-count" && !expected.contains(f));
        wrong.extend(found.into_iter().map(|f| (name.clone(), f)));
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

#[test]
fn half_empty_is_a_title_with_little_under_it() {
    let mut b = bench();
    b.add_slide(
        "title-body",
        json!({ "title": "Costs fell", "body": "One short line." }),
    );
    assert_eq!(count(&b, "half-empty"), 1);
    let hint = b.report().issues[0].hint.clone().unwrap();
    assert!(
        hint.contains("add_part") && hint.contains("rearrange_slide"),
        "{hint}"
    );

    // Slides that are spare on purpose, one built around a statement, and one with a picture.
    let mut b = bench();
    b.add_slide(
        "section",
        json!({ "title": "Part two", "subtitle": "What we did" }),
    );
    b.add_slide(
        "quote",
        json!({ "quote": "Less is more.", "caption": "Mies" }),
    );
    b.add_slide(
        "big-number",
        json!({ "number": "73%", "label": "of riders" }),
    );
    let (stated, _) = b.add_slide("title-only", json!({ "title": "One thing" }));
    let (pictured, _) = b.add_slide("title-only", json!({ "title": "The bridge" }));
    for (slide, elements) in [
        (
            stated,
            json!([styled(
                "big",
                64.0,
                130.0,
                800.0,
                70.0,
                "Ask first.",
                json!({ "size": 44 })
            )]),
        ),
        (
            pictured,
            json!([image("photo", 64.0, 130.0, 800.0, 350.0, Some("A bridge"))]),
        ),
    ] {
        b.engine
            .apply(
                "add_elements",
                json!({ "slide": slide, "elements": elements }),
            )
            .unwrap();
    }
    assert_eq!(count(&b, "half-empty"), 0, "{:#?}", b.report().issues);
}

#[test]
fn repeats_title_is_a_text_that_says_the_title_and_no_more() {
    let mut b = bench();
    b.add_slide(
        "title-body",
        json!({ "title": "Costs fell", "body": "Costs fell." }),
    );
    assert_eq!(count(&b, "repeats-title"), 1);
    let mut b = bench();
    b.add_slide(
        "title-body",
        json!({ "title": "Costs fell", "body": "Costs fell by a third." }),
    );
    assert_eq!(count(&b, "repeats-title"), 0);
}

#[test]
fn same_layout_is_said_once_for_a_run_on_its_third_slide() {
    let mut b = bench();
    for title in ["One", "Two", "Three", "Four"] {
        points(&mut b, title, "title-body");
    }
    // The title slide and the blank one come first.
    assert_eq!(design(b.deck()), [("same-layout".to_owned(), 5)]);
    let whole = b.report();
    for slide in &b.deck().slides {
        let one = lint_slide(b.deck(), &slide.id, None).unwrap();
        let of_deck: Vec<_> = whole.of_slide(&slide.id).cloned().collect();
        assert_eq!(one.issues, of_deck);
    }
    // One of another shape in between ends the run.
    let mut b = bench();
    points(&mut b, "One", "title-body");
    points(&mut b, "Two", "title-body");
    b.add_slide(
        "quote",
        json!({ "quote": "Less is more.", "caption": "Mies" }),
    );
    points(&mut b, "Three", "title-body");
    assert_eq!(count(&b, "same-layout"), 0);
}

#[test]
fn copies_that_build_one_thing_up_are_one_slide() {
    let mut b = bench();
    let slide = points(&mut b, "One", "title-body");
    let slides = &b.deck().slides;
    let copies: Vec<_> = (0..4)
        .map(|n| {
            let mut copy = slides.last().unwrap().clone();
            copy.id = format!("{slide}-{n}");
            copy
        })
        .collect();
    let deck = b.changed(|d| d.slides.extend(copies));
    assert_eq!(design(&deck), vec![]);
}

#[test]
fn only_bullets_is_said_once_on_the_first_slide_of_points() {
    let mut b = bench();
    b.engine
        .apply("delete_slides", json!({ "ids": [b.slide] }))
        .unwrap();
    for (n, layout) in [
        "title-body",
        "two-columns",
        "title-body",
        "two-columns",
        "title-body",
    ]
    .into_iter()
    .enumerate()
    {
        assert_eq!(count(&b, "only-bullets"), 0, "{n} content slides");
        points(&mut b, &format!("Slide {n}"), layout);
    }
    let found = design(b.deck());
    assert!(found.contains(&("only-bullets".to_owned(), 2)), "{found:?}");
    assert_eq!(count(&b, "only-bullets"), 1);

    // Two slides with something to look at are enough.
    for id in ["a", "b"] {
        let (slide, _) = b.add_slide("title-only", json!({ "title": "The bridge" }));
        b.engine
            .apply("add_elements", json!({ "slide": slide, "elements": [image(id, 64.0, 130.0, 800.0, 350.0, Some("A bridge"))] }))
            .unwrap();
    }
    assert_eq!(count(&b, "only-bullets"), 0);
}

#[test]
fn many_colours_counts_strong_hues_and_not_shades_tints_or_greys() {
    let boxes = |fills: &[&str]| -> Value {
        let list = fills.iter().enumerate().map(|(i, fill)| {
            shape(
                &format!("s{i}"),
                "rect",
                40.0 + i as f64 * 110.0,
                100.0,
                90.0,
                300.0,
                fill,
            )
        });
        json!(list.collect::<Vec<_>>())
    };
    let mut b = bench();
    b.add(boxes(&["#c0392b", "#1a73e8", "#1e8e3e", "#8e44ad"]));
    assert_eq!(count(&b, "many-colours"), 1);
    let mut b = bench();
    b.add(boxes(&[
        "#c0392b", "#1a73e8", "#0b3d91", "#1e8e3e", "#888888", "#fbeeee", "text1", "bg2",
    ]));
    assert_eq!(count(&b, "many-colours"), 0);
}

#[test]
fn text_on_picture_is_words_with_nothing_solid_under_them() {
    let photo = || image("photo", 0.0, 0.0, 960.0, 540.0, Some("A bridge"));
    let white = || {
        styled(
            "words",
            64.0,
            200.0,
            500.0,
            60.0,
            "On the bridge",
            json!({ "color": "#ffffff" }),
        )
    };
    let shade = |alpha: f64| {
        let mut shade = shape("shade", "rect", 40.0, 180.0, 600.0, 120.0, "#000000");
        shade["style"]["fill"]["alpha"] = json!(alpha);
        shade
    };
    for (elements, expected) in [
        (json!([photo(), white()]), 1),
        (json!([photo(), shade(0.15), white()]), 1),
        (json!([photo(), shade(0.7), white()]), 0),
        (json!([photo(), shade(1.0), white()]), 0),
        (
            json!([
                image("side", 600.0, 100.0, 300.0, 300.0, Some("A bridge")),
                text("beside", 64.0, 200.0, 500.0, 60.0, "Next to it")
            ]),
            0,
        ),
    ] {
        let mut b = bench();
        b.add(elements.clone());
        assert_eq!(count(&b, "text-on-picture"), expected, "{elements}");
    }

    // A picture behind the whole slide counts too.
    let mut b = bench();
    b.add(json!([white()]));
    let mut background: Background = serde_json::from_value(json!({})).unwrap();
    background.image = Some("assets/figure.png".to_owned());
    let deck = b.changed(|d| d.slides[1].background = Some(background));
    assert_eq!(of_rule(&lint_deck(&deck, None), "text-on-picture").len(), 1);

    // The layout for a large picture has a place for its line.
    let mut b = bench();
    let (slide, slots) = b.add_slide("image-full", json!({ "title": "The bridge at night" }));
    b.engine
        .apply("patch_elements", json!({ "slide": slide, "patches": [{ "id": slots["image"], "patch": { "src": "assets/figure.png" } }] }))
        .unwrap();
    assert_eq!(count(&b, "text-on-picture"), 0);
}

#[test]
fn word_count_leaves_out_code_and_what_is_looked_up_in_a_table() {
    let cell = |words: &str| json!({ "text": { "paragraphs": [{ "runs": [{ "t": words }] }] } });
    let table = |words: &str| {
        let rows: Vec<Value> = (0..12)
            .map(|_| json!({ "cells": [cell(words), cell(words), cell(words)] }))
            .collect();
        json!([{ "type": "table", "id": "grid", "x": 64, "y": 60, "w": 800, "h": 420, "columns": [260, 270, 270], "rows": rows }])
    };
    let mut b = bench();
    b.add(table("12.5 per cent"));
    assert_eq!(count(&b, "word-count"), 0);
    let mut b = bench();
    b.add(table("a sentence set in a cell"));
    assert_eq!(count(&b, "word-count"), 1);
}

/// The hint with everything in brackets left out: what the editor shows a person, who has no tools.
fn without_brackets(hint: &str) -> String {
    let mut depth = 0;
    hint.chars()
        .filter(|c| {
            depth += i32::from(*c == '(');
            let keep = depth == 0;
            depth -= i32::from(*c == ')');
            keep
        })
        .collect()
}

#[test]
fn a_hint_names_tools_only_in_brackets() {
    let mut b = bench();
    b.add_slide("title-image", json!({ "title": "A picture is missing" }));
    for _ in 0..4 {
        points(&mut b, "The same again", "title-body");
    }
    let mut reports = vec![b.report()];
    for (_, text) in fixtures() {
        reports.push(lint_deck(&canonical::parse(&text).unwrap(), None));
    }
    let hints: Vec<_> = reports
        .iter()
        .flat_map(|r| r.issues.iter())
        .filter_map(|i| i.hint.as_deref().map(without_brackets))
        .collect();
    assert!(hints.len() > 5);
    for hint in hints {
        let tool = |word: &str| {
            word.contains('_') && word.chars().all(|c| c.is_ascii_lowercase() || c == '_')
        };
        assert!(!hint.split_whitespace().any(tool), "{hint}");
    }
}
