//! What an empty slot asks for is for the person who writes the slides: no part of an exported file says it.

mod common;

use slides_core::themes::purposes::PURPOSES;
use slides_core::{Engine, NewDeck};
use slides_pptx::{Options, export};

use common::{Files, inspect};

#[test]
fn a_deck_for_a_purpose_exports_none_of_its_hints() {
    for purpose in &PURPOSES {
        let deck = Engine::create_with(&NewDeck {
            title: "Autumn",
            theme: "Light",
            size: None,
            examples: false,
            seed: 4,
        })
        .and_then(|made| made.starting_for(purpose.name, 4))
        .unwrap_or_else(|e| panic!("{}: {e}", purpose.name))
        .into_deck();
        let hints: Vec<&str> = deck
            .slides
            .iter()
            .flat_map(|s| &s.elements)
            .filter_map(|e| e.base().hint.as_deref())
            // A single word can be the name of a layout or a slot as well.
            .filter(|hint| hint.contains(' '))
            .collect();
        assert!(hints.len() > 10);
        let exported = export(&deck, &Files::default(), &Options::default())
            .unwrap_or_else(|e| panic!("{}: {e}", purpose.name));
        for (name, bytes) in &inspect::open(&exported.bytes).parts {
            let part = String::from_utf8_lossy(bytes);
            for hint in &hints {
                assert!(!part.contains(hint), "{name} says \"{hint}\"");
            }
        }
    }
}
