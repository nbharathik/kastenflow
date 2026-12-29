//! The deck's choice of slide numbers reaches the exported file: with them off no master or layout
//! carries a number field, with them on the master does, and a number a slide holds as its own text
//! is written whatever the deck says.

mod common;

use slides_core::{Base, Deck, Element, Run, Text};
use slides_pptx::import::{ImportOptions, import};
use slides_pptx::{Options, StepsMode, export};

use common::inspect;
use common::{Files, decks, variety};

/// The parts of the exported package that hold a slide number field. Each slide is one page here, so
/// PowerPoint counts as the deck does.
fn parts_with_number(deck: &Deck, files: &Files) -> Vec<String> {
    let options = Options {
        steps: StepsMode::Animate,
        include_hidden: true,
        ..Options::default()
    };
    let exported = export(deck, files, &options).unwrap_or_else(|e| panic!("{e}"));
    let package = inspect::open(&exported.bytes);
    package
        .parts
        .iter()
        .filter(|(name, _)| inspect::is_xml(name))
        .filter(|(_, bytes)| String::from_utf8_lossy(bytes).contains(r#"type="slidenum""#))
        .map(|(name, _)| name.clone())
        .collect()
}

fn with_numbers((mut deck, files): (Deck, Files), on: bool) -> (Deck, Files) {
    deck.present.slide_numbers = on;
    (deck, files)
}

#[test]
fn a_deck_without_slide_numbers_exports_no_number_in_its_master_or_layouts() {
    for theme in ["Light", "Dark", "Serif", "Lecture"] {
        let (deck, files) = with_numbers(decks::every_element(theme), false);
        let found = parts_with_number(&deck, &files);
        assert!(
            found.iter().all(|name| name.starts_with("ppt/slides/")),
            "{theme}: a master or layout still draws the number: {found:?}"
        );
    }
}

#[test]
fn a_new_deck_exports_without_numbers_and_one_that_asks_for_them_has_them_on_the_master() {
    let (deck, files) = decks::demo();
    // The decks the tests make are new decks: they start without numbers.
    assert!(!deck.present.slide_numbers);
    assert!(
        parts_with_number(&deck, &files)
            .iter()
            .all(|n| n.starts_with("ppt/slides/"))
    );
    for theme in ["Light", "Dark", "Serif", "Lecture"] {
        let (deck, files) = with_numbers(decks::every_element(theme), true);
        let found = parts_with_number(&deck, &files);
        assert!(
            found
                .iter()
                .any(|name| name.starts_with("ppt/slideMasters/")),
            "{theme}: the master has no number: {found:?}"
        );
    }
}

#[test]
fn a_number_a_slide_holds_as_its_own_text_is_written_whatever_the_deck_says() {
    let (mut deck, files) = with_numbers(variety::text_heavy(), false);
    // With a hidden slide on the way the number is written as words: PowerPoint would count that slide.
    for slide in &mut deck.slides {
        slide.hidden = false;
    }
    let found = parts_with_number(&deck, &files);
    assert!(
        found.iter().any(|name| name.starts_with("ppt/slides/")),
        "the slide's own field is gone: {found:?}"
    );
    assert!(
        found.iter().all(|name| name.starts_with("ppt/slides/")),
        "{found:?}"
    );
}

/// The words of the slide parts that are only a number, by part.
fn numbers_of(deck: &Deck, files: &Files, steps: StepsMode) -> Vec<String> {
    let options = Options {
        steps,
        include_hidden: true,
        ..Options::default()
    };
    let exported = export(deck, files, &options).unwrap_or_else(|e| panic!("{e}"));
    let package = inspect::open(&exported.bytes);
    (1..)
        .map_while(|n| package.parts.get(&format!("ppt/slides/slide{n}.xml")))
        .map(|bytes| {
            let xml = String::from_utf8_lossy(bytes).into_owned();
            let last = xml.rfind("<a:t>").map_or("", |at| &xml[at + 5..]);
            last.split('<').next().unwrap_or_default().to_owned()
        })
        .collect()
}

#[test]
fn a_slide_keeps_its_number_when_its_steps_are_pages_and_a_hidden_one_is_not_counted() {
    let (mut deck, files) = with_numbers(decks::every_element("Light"), true);
    deck.slides.truncate(3);
    let ids: Vec<String> = deck.slides.iter().map(|s| s.id.clone()).collect();
    assert_eq!(ids.len(), 3);
    for slide in &mut deck.slides {
        slide.steps = 0;
        slide.hidden = false;
        slide.elements.clear();
        slide.layout = "title-body".to_owned();
    }
    deck.slides[0].steps = 2;
    assert_eq!(
        numbers_of(&deck, &files, StepsMode::Expand),
        ["1", "1", "1", "2", "3"]
    );
    deck.slides[1].hidden = true;
    assert_eq!(numbers_of(&deck, &files, StepsMode::Final), ["1", "2", "2"]);
}

#[test]
fn a_number_written_as_words_is_the_decks_own_number_when_the_file_is_read_again() {
    let (mut deck, files) = with_numbers(decks::every_element("Light"), true);
    deck.slides.truncate(3);
    for slide in &mut deck.slides {
        slide.steps = 0;
        slide.hidden = false;
        slide.elements.clear();
        slide.layout = "title-body".to_owned();
    }
    deck.slides[0].hidden = true;
    let mut own = Text::plain("Page ");
    own.paragraphs[0].runs.push(Run {
        field: Some("slideNumber".to_owned()),
        ..Run::plain("7")
    });
    let base = Base::new("e-own").place(40.0, 40.0, 200.0, 40.0);
    deck.slides[2].elements.push(Element::text_el(base, own));

    let whole = Options {
        include_hidden: true,
        ..Options::default()
    };
    let bytes = export(&deck, &files, &whole)
        .unwrap_or_else(|e| panic!("{e}"))
        .bytes;
    let read = import(&bytes, &ImportOptions::default())
        .unwrap_or_else(|e| panic!("{e}"))
        .deck;
    let counts: Vec<usize> = read.slides.iter().map(|s| s.elements.len()).collect();
    assert_eq!(
        counts,
        [0, 0, 1],
        "no slide has a box for the theme's number"
    );
    let numbered = |e: &&Element| slides_core::shows_field(e, "slideNumber");
    assert_eq!(read.theme.master.iter().filter(numbered).count(), 1);
    let own = &read.slides[2].elements[0];
    assert!(numbered(&own), "{own:?}");
    assert_eq!(own.text().map(Text::plain_text).as_deref(), Some("Page 2"));
}
