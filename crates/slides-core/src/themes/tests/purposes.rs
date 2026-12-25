//! Checks on the slides a deck starts with for a purpose: empty, whole, and on any layouts there are.

use super::earlier;
use crate::canonical::{parse, write};
use crate::lint::{Options, estimate, lint_deck_with};
use crate::model::{Deck, Element, Text};
use crate::ops::{Engine, NewDeck};
use crate::outline::outline_of;
use crate::resize::PAGE_SIZES;
use crate::themes::all;
use crate::themes::purposes::PURPOSES;

const TITLE: &str = "Autumn";

fn blank(theme: &str, size: Option<(f64, f64)>) -> Engine {
    Engine::create_with(&NewDeck {
        title: TITLE,
        theme,
        size,
        examples: false,
        seed: 5,
    })
    .expect("a deck")
}

fn deck_for(theme: &str, size: Option<(f64, f64)>, purpose: &str) -> Deck {
    blank(theme, size)
        .starting_for(purpose, 6)
        .expect("a deck for the purpose")
        .into_deck()
}

/// Every hint of the deck.
fn hints(deck: &Deck) -> Vec<&str> {
    deck.slides
        .iter()
        .flat_map(|s| &s.elements)
        .filter_map(|e| e.base().hint.as_deref())
        .collect()
}

/// Nothing is on the slides but the deck's title, and every slot says what it is for.
fn assert_empty_with_hints(deck: &Deck, at: &str) {
    assert!((6..=8).contains(&deck.slides.len()), "{at}");
    for (n, slide) in deck.slides.iter().enumerate() {
        assert!(slide.notes.is_empty() && !slide.elements.is_empty(), "{at}");
        for element in &slide.elements {
            let base = element.base();
            assert!(base.hint.is_some(), "{at} / {}: no hint", slide.layout);
            match element {
                Element::Image(image) => assert!(image.src.is_empty(), "{at}"),
                Element::Text(t) if n == 0 && base.placeholder.as_deref() == Some("title") => {
                    assert_eq!(t.text.paragraphs, Text::plain(TITLE).paragraphs, "{at}");
                }
                Element::Text(t) => assert!(t.text.is_blank(), "{at} / {}", slide.layout),
                _ => panic!("{at}: something that is not an empty slot"),
            }
        }
    }
}

#[test]
fn every_purpose_is_six_to_eight_empty_slides_in_every_theme_at_every_size() {
    for theme in all() {
        for (preset, w, h) in PAGE_SIZES {
            for purpose in &PURPOSES {
                let at = format!("{} at {preset} for {}", theme.name, purpose.name);
                let deck = deck_for(&theme.name, Some((w, h)), purpose.name);
                assert_empty_with_hints(&deck, &at);
                // What is saved is read back the same, the structure check included.
                let text = write(&deck).expect("a file");
                assert_eq!(write(&parse(&text).expect("a deck")).unwrap(), text, "{at}");
            }
        }
    }
}

#[test]
fn every_slot_a_purpose_asks_for_is_there_in_every_theme() {
    for purpose in &PURPOSES {
        let whole = deck_for("Light", None, purpose.name);
        for theme in all() {
            let deck = deck_for(&theme.name, None, purpose.name);
            let sorted = |deck: &Deck| {
                let mut all: Vec<String> = hints(deck).into_iter().map(str::to_owned).collect();
                all.sort();
                all
            };
            assert_eq!(sorted(&deck), sorted(&whole), "{}", theme.name);
        }
    }
}

#[test]
fn the_lint_finds_each_empty_slot_and_nothing_else() {
    for theme in ["Light", "Lecture", "Pitch"] {
        for purpose in &PURPOSES {
            let deck = deck_for(theme, None, purpose.name);
            let measures = estimate::measures(&deck);
            let report = lint_deck_with(
                &deck,
                &Options {
                    measures: Some(&measures),
                    refs: None,
                },
            );
            let empty = report
                .issues
                .iter()
                .filter(|i| i.rule == "empty-placeholder");
            // Every slot is empty but the first title, which says the deck's name.
            assert_eq!(empty.count(), hints(&deck).len() - 1, "{theme}");
            let others: Vec<_> = report
                .issues
                .iter()
                .filter(|i| i.rule != "empty-placeholder")
                .map(|i| (i.slide.clone(), i.rule.clone(), i.message.clone()))
                .collect();
            assert!(
                others.is_empty(),
                "{theme} for {}: {others:?}",
                purpose.name
            );
        }
    }
}

#[test]
fn a_hint_is_in_no_outline() {
    for purpose in &PURPOSES {
        let deck = deck_for("Light", None, purpose.name);
        let outline = outline_of(&deck);
        for hint in hints(&deck) {
            assert!(!outline.contains(hint), "{hint}: {outline}");
        }
    }
}

#[test]
fn a_template_that_lacks_a_layout_gets_the_closest_one() {
    let mut template = blank(&earlier()[0].name, None).into_deck();
    let keep = |names: &[&str], deck: &mut Deck| {
        deck.theme
            .layouts
            .retain(|l| names.contains(&l.name.as_str()));
    };
    keep(
        &["title", "two-columns", "title-body", "chart"],
        &mut template,
    );
    template.slides.clear();
    let start = |template: &Deck, purpose: &str| {
        Engine::new(template.clone(), 3)
            .starting_for(purpose, 3)
            .map(Engine::into_deck)
    };
    let deck = start(&template, "project-review").expect("a deck");
    let layouts: Vec<&str> = deck.slides.iter().map(|s| s.layout.as_str()).collect();
    assert_eq!(layouts[..3], ["title", "title-body", "two-columns"]);
    assert_eq!(deck.slides.len(), 7);
    // A layout of a name of the person's own is used for the slots it has.
    template
        .theme
        .layouts
        .iter_mut()
        .for_each(|l| l.name = format!("my-{}", l.name));
    let deck = start(&template, "lecture").expect("a deck");
    assert_eq!(deck.slides[0].layout, "my-title");
    assert_eq!(deck.slides[2].layout, "my-title-body");
    template.theme.layouts.clear();
    assert!(start(&template, "lecture").is_err());
}

#[test]
fn a_deck_for_a_purpose_keeps_its_name_and_look_and_has_nothing_to_undo() {
    let made = blank("Academic", Some((960.0, 720.0)));
    let before = made.deck().clone();
    let engine = made.starting_for("paper-talk", 9).expect("a deck");
    assert!(!engine.can_undo());
    let deck = engine.into_deck();
    assert_eq!(deck.theme, before.theme);
    assert_eq!(
        (&deck.title, &deck.size, &deck.id),
        (&before.title, &before.size, &before.id)
    );
    assert!(blank("Light", None).starting_for("a-party", 1).is_err());
}
