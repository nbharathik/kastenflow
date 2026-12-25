//! A deck sent to PowerPoint and read back as a new version of itself keeps the identity of
//! everything the file still has: slides, and the elements on them. Edits made in the file
//! (a box moved, a word changed, a slide added or dropped) reach the deck and leave the rest be.

mod common;

use std::fs;
use std::path::PathBuf;

use slides_core::{Deck, Element};
use slides_pptx::import::{ImportOptions, import, merge_with_report};
use slides_pptx::{Options, export};

use common::pictures::pictures_for;
use common::{Files, decks, variety};

fn fixtures() -> Vec<(String, Deck)> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/decks");
    let mut found: Vec<PathBuf> = fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "deck"))
        .collect();
    found.sort();
    found
        .into_iter()
        .map(|path| {
            let text =
                fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
            let deck =
                slides_core::parse(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
            (
                path.file_name()
                    .map_or_else(String::new, |n| n.to_string_lossy().into_owned()),
                deck,
            )
        })
        .collect()
}

fn ids(list: &[Element], out: &mut Vec<String>) {
    for e in list {
        out.push(e.id().to_owned());
        ids(e.children(), out);
    }
}

/// Every slide goes in the file, the hidden ones too.
fn whole() -> Options {
    Options {
        include_hidden: true,
        ..Options::default()
    }
}

/// The deck exported and imported, then merged back into itself.
fn back(deck: &Deck, files: Files) -> (Deck, Vec<String>) {
    let files = pictures_for(deck, files);
    let exported = export(deck, &files, &whole()).unwrap_or_else(|e| panic!("{e}"));
    // The markers say which slide each page is.
    let options = ImportOptions {
        markers: true,
        ..ImportOptions::default()
    };
    let imported = import(&exported.bytes, &options).unwrap_or_else(|e| panic!("{e}"));
    let merged = merge_with_report(deck, imported.deck);
    (merged.deck, merged.notes)
}

fn assert_ids_survive(name: &str, deck: &Deck, files: Files) {
    let (merged, notes) = back(deck, files);
    // Only slides with steps are set aside; no slide is new and none is missing.
    assert!(
        notes.iter().all(|n| n.contains("with steps")),
        "{name}: {notes:?}"
    );
    assert_eq!(
        merged
            .slides
            .iter()
            .map(|s| s.id.clone())
            .collect::<Vec<_>>(),
        deck.slides.iter().map(|s| s.id.clone()).collect::<Vec<_>>(),
        "{name}: slide ids"
    );
    for (m, d) in merged.slides.iter().zip(&deck.slides) {
        let (mut got, mut want) = (Vec::new(), Vec::new());
        ids(&m.elements, &mut got);
        ids(&d.elements, &mut want);
        // A step-by-step slide comes back from its last page; a composite's parts come back as it was.
        assert_eq!(got, want, "{name}: element ids of slide {}", d.id);
        assert_eq!(m.steps, d.steps, "{name}: steps of {}", d.id);
    }
}

#[test]
fn every_fixture_deck_keeps_all_its_ids_through_a_file_and_back() {
    let all = fixtures();
    assert!(all.len() >= 5);
    for (name, deck) in all {
        assert_ids_survive(&name, &deck, Files::default());
    }
}

#[test]
fn the_demo_and_the_text_heavy_deck_keep_their_ids_too() {
    let (deck, files) = decks::demo();
    assert_ids_survive("demo", &deck, files);
    let (deck, files) = variety::text_heavy();
    assert_ids_survive("text heavy", &deck, files);
}

/// A deck whose first slide is hidden, so that PowerPoint would count otherwise, with the theme's number on every slide
/// and one a slide holds itself.
fn numbered() -> Deck {
    let mut engine = slides_core::Engine::create("t", "Light", 3).unwrap_or_else(|e| panic!("{e}"));
    for title in ["One", "Two"] {
        let slide = serde_json::json!({ "layout": "title-only", "content": { "title": title }, "notes": "Say it. [click] Show it." });
        engine
            .apply("add_slide", slide)
            .unwrap_or_else(|e| panic!("{e}"));
    }
    let mut deck = engine.into_deck();
    deck.present.slide_numbers = true;
    deck.slides[1].hidden = true;
    let mut own = Element::text_el(
        slides_core::Base::new("e-own").place(64.0, 200.0, 200.0, 40.0),
        slides_core::Text::plain("2"),
    );
    if let Element::Text(t) = &mut own {
        t.text.paragraphs[0].runs[0].field = Some("slideNumber".to_owned());
    }
    deck.slides[2].elements.push(own);
    deck
}

#[test]
fn hidden_slides_that_stayed_out_of_the_file_are_still_there_when_it_comes_back() {
    let deck = numbered();
    let file =
        export(&deck, &Files::default(), &Options::default()).unwrap_or_else(|e| panic!("{e}"));
    let options = ImportOptions {
        markers: true,
        ..ImportOptions::default()
    };
    let read = import(&file.bytes, &options).unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(read.deck.slides.len(), deck.slides.len() - 1);
    let merged = merge_with_report(&deck, read.deck).deck;
    let names = |d: &Deck| -> Vec<String> { d.slides.iter().map(|s| s.id.clone()).collect() };
    assert_eq!(names(&merged), names(&deck));
    assert!(merged.slides[1].hidden);
}

#[test]
fn a_number_is_a_number_again_and_no_extra_box_where_the_pages_are_counted_otherwise() {
    let deck = numbered();
    let exported = export(&deck, &Files::default(), &whole()).unwrap_or_else(|e| panic!("{e}"));
    let imported =
        import(&exported.bytes, &ImportOptions::default()).unwrap_or_else(|e| panic!("{e}"));
    let is_number = |e: &&Element| slides_core::shows_field(e, "slideNumber");
    let on_theme = imported.deck.theme.master.iter().filter(is_number).count();
    assert_eq!(on_theme, 1, "the theme draws the number again");
    // An empty slot of the first slide is not written.
    for (got, want) in imported.deck.slides.iter().zip(&deck.slides).skip(1) {
        assert_eq!(got.elements.len(), want.elements.len());
        assert_eq!(
            got.elements.iter().filter(is_number).count(),
            want.elements.iter().filter(is_number).count()
        );
    }
    let (merged, _) = back(&deck, Files::default());
    for (got, want) in merged.slides.iter().zip(&deck.slides) {
        assert_eq!(got.elements.len(), want.elements.len());
        assert_eq!(got.notes, want.notes, "the clicks stay in the deck's notes");
    }
    let own = merged.slides[2].elements.last();
    assert!(own.is_some_and(|e| slides_core::shows_field(e, "slideNumber")));
}

#[test]
fn a_new_version_does_not_write_the_decks_footer_date_and_section_on_the_slides_a_second_time() {
    for date in [
        serde_json::json!({ "text": "1 May" }),
        serde_json::json!({ "format": "yyyy" }),
    ] {
        let (mut deck, files) = decks::demo();
        deck.present.header_footer =
            serde_json::from_value(serde_json::json!({ "footer": "Review", "date": date }))
                .unwrap_or_else(|e| panic!("{e}"));
        deck.sections = vec![slides_core::Section {
            title: "Part one".to_owned(),
            starts_at: deck.slides[0].id.clone(),
            extra: slides_core::Extra::new(),
        }];
        assert_ids_survive("with a footer", &deck, files);
    }
}
