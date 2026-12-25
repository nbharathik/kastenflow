//! Designs, tables and charts in a spec and in an outline, the layout chosen when none is named, and the picture that
//! comes back with a build.

use serde_json::{Value, json};

use super::Kit;
use crate::agent::images::tests::png;
use crate::agent::{Draw, Drawn};
use crate::model::{Deck, Element, Slide};

fn built(kit: &mut Kit, slides: Value) -> Deck {
    let out = kit.ok(
        "build_deck",
        json!({ "title": "Bicycles", "slides": slides }),
    );
    kit.deck(out["deck"].as_str().unwrap())
}

/// Every word on a slide, whatever holds it.
fn words(slide: &Slide) -> String {
    serde_json::to_string(&slide.elements).unwrap()
}

fn picture() -> Drawn {
    Drawn {
        png: png(64, 36),
        width: 64,
        height: 36,
        warnings: Vec::new(),
    }
}

#[test]
fn a_design_a_table_and_a_chart_are_placed_by_the_engine_and_keep_every_word() {
    let mut kit = Kit::new();
    let deck = built(
        &mut kit,
        json!([
            { "slots": { "title": "Bicycles", "subtitle": "Two hundred years" } },
            { "slots": { "title": "It took four steps" }, "design": "steps", "items": [
                { "title": "Drais", "text": "Two wheels in line" }, { "title": "Michaux", "text": "Pedals" }, "Starley" ] },
            { "design": "quote", "items": [{ "title": "Life is like riding a bicycle.", "text": "Albert Einstein" }] },
            { "slots": { "title": "The chain won" }, "table": [["Model", "Year"], ["Rover", 1885], ["Safety", 1886]] },
            { "slots": { "title": "Sales doubled" }, "chart": { "kind": "column", "csv": "Year,Sold\n1890,10\n1895,20" } },
            { "slots": { "title": "Part two" } }
        ]),
    );
    let layouts: Vec<&str> = deck.slides.iter().map(|s| s.layout.as_str()).collect();
    assert_eq!(
        layouts,
        ["title", "title-only", "quote", "table", "chart", "section"]
    );
    for word in ["Drais", "Two wheels in line", "Pedals", "Starley"] {
        assert!(words(&deck.slides[1]).contains(word), "{word}");
    }
    assert!(words(&deck.slides[2]).contains("Albert Einstein"));
    let tables = |s: &Slide| {
        s.elements
            .iter()
            .filter(|e| matches!(e, Element::Table(_)))
            .count()
    };
    assert_eq!(tables(&deck.slides[3]), 1, "and no sample table");
    assert!(words(&deck.slides[3]).contains("1885"));
    let charts: Vec<_> = deck.slides[4]
        .elements
        .iter()
        .filter_map(|e| match e {
            Element::Chart(chart) => Some(chart),
            _ => None,
        })
        .collect();
    assert_eq!(charts.len(), 1);
    assert_eq!(charts[0].series[0].values, [10.0, 20.0]);
}

#[test]
fn a_layout_that_is_named_is_kept_and_one_that_is_not_follows_the_content() {
    let mut kit = Kit::new();
    let list = "1. Cut\n2. Weld\n3. Paint";
    let deck = built(
        &mut kit,
        json!([
            { "layout": "title-body", "slots": { "title": "Named", "body": list } },
            { "slots": { "title": "Chosen", "body": list } },
            { "slots": { "title": "73%", "body": "of riders wear a helmet" } },
            { "slots": { "title": "Rows", "body": "| A | B |\n| --- | --- |\n| one | **two** |" } }
        ]),
    );
    assert_eq!(deck.slides[0].layout, "title-body");
    assert_eq!(deck.slides[1].layout, "title-only");
    assert!(
        deck.slides[1]
            .elements
            .iter()
            .any(|e| matches!(e, Element::Group(_)))
    );
    assert_eq!(deck.slides[2].layout, "big-number");
    assert_eq!(deck.slides[3].layout, "table");
    assert!(words(&deck.slides[3]).contains("two") && !words(&deck.slides[3]).contains("**"));
}

#[test]
fn what_is_wrong_with_a_design_is_said_and_nothing_is_written() {
    let mut kit = Kit::new();
    let why = kit.err(
        "build_deck",
        json!({ "title": "X", "slides": [
            { "design": "cards", "items": ["a"] },
            { "design": "steps" },
            { "design": "steps", "items": ["1", "2", "3", "4", "5", "6"] },
            { "table": [] },
            { "chart": { "colour": "red" } },
            { "design": "steps", "items": ["a"], "table": [["b"]] },
            { "items": ["a"] }
        ] }),
    );
    for wanted in [
        "`slides[0].design` is one of: agenda",
        "`slides[1].items` must be a list",
        "at most 5",
        "`slides[3].table`",
        "`slides[4].chart`",
        "`slides[5]` has more than one",
        "`slides[6].items`",
    ] {
        assert!(why.contains(wanted), "{wanted} in {why}");
    }
    assert!(kit.store.decks.is_empty());
}

#[test]
fn an_outline_may_name_a_design_and_a_table_in_it_loses_no_word() {
    let mut kit = Kit::new();
    let name = kit.make(
        "# D\n\n## Order <!-- layout: steps -->\n- Cut\n- Weld\n\n## Figures\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n## Both\n- a point\n- another\n\n> said\n\n| Cee | Dee |\n| --- | --- |\n| 3 | 4 |",
    );
    let deck = kit.deck(&name);
    assert_eq!(deck.slides[1].layout, "title-only");
    assert!(words(&deck.slides[1]).contains("Weld"));
    assert_eq!(deck.slides[2].layout, "table");
    let both = words(&deck.slides[3]);
    for word in ["a point", "said", "Cee", "4"] {
        assert!(both.contains(word), "{word}");
    }
}

#[test]
fn a_build_answers_with_a_picture_unless_it_is_turned_off_and_never_fails_for_want_of_one() {
    let slides = json!([{ "slots": { "title": "A" } }]);
    let mut kit = Kit::new();
    let out = kit
        .call("build_deck", json!({ "title": "X", "slides": slides }))
        .unwrap();
    assert!(out.images.is_empty());
    assert!(
        out.data.unwrap()["picture"]
            .as_str()
            .unwrap()
            .contains("lint")
    );

    kit.store.picture = Some(picture());
    for (tool, mut args) in [
        ("build_deck", json!({ "title": "X", "slides": slides })),
        ("create_deck", json!({ "outline": "# D\n\n## A\n- x" })),
    ] {
        let out = kit.call(tool, args.clone()).unwrap();
        assert_eq!(out.images.len(), 1, "{tool}");
        assert_eq!(kit.store.drawn.pop(), Some(Draw::Grid));
        args["picture"] = json!(false);
        let out = kit.call(tool, args).unwrap();
        assert!(
            out.images.is_empty() && kit.store.drawn.is_empty(),
            "{tool}"
        );
    }
}

#[test]
fn words_that_only_say_the_title_again_are_left_out_and_a_few_points_are_set_larger() {
    let mut kit = Kit::new();
    let deck = built(
        &mut kit,
        json!([
            { "slots": { "title": "Bicycles" } },
            { "layout": "title-body", "slots": { "title": "Introduction", "body": "Introduction" } },
            { "slots": { "title": "Parts", "body": "- Frame\n- Wheels" } }
        ]),
    );
    assert_eq!(deck.slides[1].layout, "section");
    assert_eq!(words(&deck.slides[1]).matches("Introduction").count(), 1);
    assert!(words(&deck.slides[2]).contains("\"agenda\""));
}

#[test]
fn a_figure_in_a_title_a_quotation_with_its_source_and_a_second_cover_are_seen_for_what_they_are() {
    let mut kit = Kit::new();
    let name = kit.make(
        "# Bicycles\n\n## Bicycles\nBicycles.\n\n## 27% of all trips are made by bicycle\n\n## A word\n> Keep moving. -- Albert Einstein\n\n## 5 reasons to ride\n\n## Less is more\n> Less is more. -- Mies\n",
    );
    let deck = kit.deck(&name);
    let layouts: Vec<&str> = deck.slides.iter().map(|s| s.layout.as_str()).collect();
    assert_eq!(
        layouts,
        ["title", "big-number", "title-only", "section", "quote"]
    );
    let figure = words(&deck.slides[1]);
    assert!(figure.contains("\"27%\"") && figure.contains("of all trips are made by bicycle"));
    let quote = words(&deck.slides[2]);
    assert!(quote.contains("A word") && quote.contains("Albert Einstein") && !quote.contains("--"));
    let once = words(&deck.slides[4]);
    assert!(once.matches("Less is more").count() == 1 && once.contains("\"Mies\""));
}
