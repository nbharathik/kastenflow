//! Every kind of element, one of each in `fixtures/exports/everything.deck`, leaves something to
//! see in the PowerPoint file: words, a picture, a table, a chart or a drawn shape, and never a box
//! that only names its kind.

mod common;

use std::collections::BTreeSet;
use std::fs;
use std::path::PathBuf;

use slides_core::citations::Refs;
use slides_core::{Deck, Element};
use slides_pptx::{Options, StepsMode, export_with};

use common::Files;
use common::inspect::{self, Package};
use common::pictures::pictures_for;

fn folder() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/exports")
}

fn read(name: &str) -> String {
    fs::read_to_string(folder().join(name)).unwrap_or_else(|e| panic!("{name}: {e}"))
}

fn everything() -> Deck {
    slides_core::parse(&read("everything.deck")).unwrap_or_else(|e| panic!("{e}"))
}

/// The pictures beside the fixture, and one for each formula, as an app draws them.
fn pictures(deck: &Deck) -> Files {
    let mut files = Files::default();
    for entry in fs::read_dir(folder().join("assets")).unwrap_or_else(|e| panic!("{e}")) {
        let path = entry.unwrap_or_else(|e| panic!("{e}")).path();
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned());
        let bytes = fs::read(&path).unwrap_or_else(|e| panic!("{e}"));
        files
            .0
            .insert(format!("assets/{}", name.unwrap_or_default()), bytes);
    }
    // The twin of a drawing, for programs that cannot show an SVG.
    let still = files.0["assets/garden.png"].clone();
    for name in ["mark", "ball.animation"] {
        files.0.insert(format!("assets/{name}.png"), still.clone());
    }
    pictures_for(deck, files)
}

/// What the file is to hold for an element of each kind. A new kind has no answer until one is written here, and then
/// the fixture has to hold one of it.
fn wanted(el: &Element) -> (&'static str, &'static str) {
    const WORDS: &str = "<a:t>";
    const DRAWN: &str = "<p:sp>";
    const PICTURE: &str = "<p:pic>";
    match el {
        Element::Text(_) => ("text", WORDS),
        Element::Shape(_) => ("shape", DRAWN),
        Element::Line(_) => ("line", "<a:ln"),
        Element::Connector(_) => ("connector", "<p:cxnSp>"),
        Element::Image(_) => ("image", PICTURE),
        Element::Group(_) => ("group", "<p:grpSp>"),
        Element::Table(_) => ("table", "<a:tbl>"),
        Element::Raw(raw) if raw.preview.is_some() => ("raw", PICTURE),
        Element::Raw(_) => ("raw", DRAWN),
        Element::Code(_) => ("code", WORDS),
        Element::Math(_) => ("math", PICTURE),
        Element::Chat(_) => ("chat", WORDS),
        Element::TokenProbs(_) => ("token-probs", WORDS),
        Element::CardGrid(_) => ("card-grid", WORDS),
        Element::Citation(_) => ("citation", WORDS),
        Element::StepLabel(_) => ("step-label", WORDS),
        Element::Embed(_) => ("embed", DRAWN),
        Element::Video(_) => ("video", DRAWN),
        Element::Chart(_) => ("chart", "<c:chart "),
        Element::Timer(_) => ("timer", WORDS),
        Element::Qr(_) => ("qr", DRAWN),
        Element::Audio(_) => ("audio", WORDS),
    }
}

/// How many kinds `wanted` has an answer for.
const KINDS: usize = 21;

fn exported(deck: &Deck, files: &Files, steps: StepsMode) -> (Package, Vec<String>) {
    let refs = Refs::from_bibtex(&read("references.bib"));
    let options = Options {
        steps,
        include_hidden: true,
        ..Options::default()
    };
    let made = export_with(deck, files, &options, Some(&refs)).unwrap_or_else(|e| panic!("{e}"));
    let warnings = made.warnings.iter().map(|w| w.message.clone()).collect();
    (inspect::open(&made.bytes), warnings)
}

fn slide_of(package: &Package, number: usize) -> String {
    String::from_utf8_lossy(&package.parts[&format!("ppt/slides/slide{number}.xml")]).into_owned()
}

/// The words of a slide, one string for each run.
fn words(xml: &str) -> Vec<&str> {
    xml.split("<a:t>")
        .skip(1)
        .filter_map(|rest| rest.split("</a:t>").next())
        .collect()
}

#[test]
fn every_kind_leaves_something_to_see() {
    let deck = everything();
    let files = pictures(&deck);
    let mut seen = BTreeSet::new();
    for slide in &deck.slides {
        for element in &slide.elements {
            let (kind, holds) = wanted(element);
            seen.insert(kind);
            // Alone on its slide, so that what is found is of this element.
            let mut one = deck.clone();
            let mut alone = slide.clone();
            (alone.hidden, alone.backup) = (false, false);
            alone.elements = vec![element.clone()];
            one.slides = vec![alone];
            // The other slides stay in the file, for the links to them.
            one.slides
                .extend(deck.slides.iter().filter(|s| s.id != slide.id).cloned());
            one.sections.clear();
            one.present.slide_numbers = false;
            let (package, warnings) = exported(&one, &files, StepsMode::Final);
            let xml = slide_of(&package, 1);
            let id = element.id();
            assert!(xml.contains(holds), "{kind} {id} is not there: {xml}");
            for lost in ["left out", "not found"] {
                assert!(
                    !warnings.iter().any(|w| w.contains(lost)),
                    "{kind} {id}: {warnings:?}"
                );
            }
            for word in words(&xml) {
                assert!(
                    word != kind && !word.starts_with("pptx:"),
                    "{kind} {id} is only named: {word}"
                );
            }
        }
    }
    assert_eq!(seen.len(), KINDS, "the fixture lacks a kind: {seen:?}");
}

#[test]
fn the_whole_file_holds_together_whatever_steps_become() {
    let deck = everything();
    let files = pictures(&deck);
    for (steps, least) in [
        (StepsMode::Final, 11),
        (StepsMode::Animate, 12),
        (StepsMode::Expand, 13),
    ] {
        let (package, _) = exported(&deck, &files, steps);
        let problems = inspect::problems(&package);
        assert!(problems.is_empty(), "{problems:#?}");
        let count = inspect::slide_names(&package).len();
        assert!(count >= least, "{steps:?}: {count} slides");
    }
}

#[test]
fn films_and_pages_are_links_and_things_have_their_descriptions() {
    let deck = everything();
    let (package, _) = exported(&deck, &pictures(&deck), StepsMode::Final);
    let at = |id: &str| {
        let index = deck.slides.iter().position(|slide| slide.id == id);
        index.unwrap_or_else(|| panic!("no slide {id}")) + 1
    };
    let live = slide_of(&package, at("s-live"));
    assert!(live.contains("a:hlinkClick") && live.contains("The live dashboard"));
    let code = slide_of(&package, at("s-code"));
    assert!(
        code.contains(r"\frac{1}{3}"),
        "the source describes the formula"
    );
}
