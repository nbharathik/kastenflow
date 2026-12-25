//! What the search box finds from words remembered in part: one extra, one
//! wrong or one misspelt, and what it lights.

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{FindRequest, FoundNotes, Kasten, Kind, NewNote};

fn vault() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let new = |title: &str| NewNote {
        kind: Kind::Page,
        title: title.to_owned(),
        date: "2026-09-24".to_owned(),
        project: None,
        parent: None,
        template: None,
        icon: None,
    };
    let note = k
        .create(&Actor::Human, &new("Sourdough for cold kitchens"), NOW)
        .unwrap();
    let text =
        "## Rising\n\nKeep the starter near the 🍞 oven overnight.\n\n- Café flour rises slower\n";
    k.save_body(&Actor::Human, &note.meta.path, text, &note.hash, NOW)
        .unwrap();
    k.create(&Actor::Human, &new("Oven repairs"), NOW).unwrap();
    (t, k)
}

fn find(k: &Kasten, query: &str) -> FoundNotes {
    k.find_notes(&FindRequest {
        query: query.to_owned(),
        ..FindRequest::default()
    })
    .unwrap()
}

const BREAD: &str = "Sourdough for cold kitchens";

#[test]
fn an_extra_or_a_wrong_word_still_finds_the_note() {
    let (_t, k) = vault();
    for query in [
        "sourdough banana",
        "that note about sourdough kitchens",
        "sourdough starter warm kitchens",
    ] {
        let found = find(&k, query);
        let hit = found
            .hits
            .first()
            .unwrap_or_else(|| panic!("nothing for {query}"));
        assert_eq!((hit.title.as_str(), hit.near), (BREAD, true), "{query}");
        assert_eq!(found.meant, None);
    }
    // All the words together come first, and are not called near.
    let found = find(&k, "starter oven");
    assert_eq!(
        (found.hits[0].title.as_str(), found.hits[0].near),
        (BREAD, false)
    );
    assert!(find(&k, "xylophone quasar").hits.is_empty());
}

#[test]
fn a_misspelt_word_is_put_right() {
    let (_t, k) = vault();
    for (query, meant) in [
        ("sourdogh", "sourdough"),
        ("suordough kitchens", "sourdough kitchens"),
        ("overnihgt banana", "overnight banana"),
    ] {
        let found = find(&k, query);
        assert_eq!(found.meant.as_deref(), Some(meant));
        assert_eq!(found.hits[0].title, BREAD, "{query}");
    }
    assert_eq!(find(&k, "sourd").meant, None);
}

#[test]
fn lights_the_words_and_finds_their_places() {
    let (_t, k) = vault();
    let found = find(&k, "sourdough");
    assert_eq!(found.hits[0].title_marks, [[0, 9]]);
    assert_eq!(found.hits[0].kind, "page");

    let places = k
        .find_passages(&found.hits[0].path, "oven cafe", 20)
        .unwrap();
    let lit: Vec<(String, Option<&str>)> = places
        .iter()
        .map(|p| {
            let units: Vec<u16> = p.text.encode_utf16().collect();
            let [from, to] = p.marks[0];
            (
                String::from_utf16(&units[from as usize..to as usize]).unwrap(),
                p.heading.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        lit,
        [
            ("oven".to_owned(), Some("Rising")),
            ("Café".to_owned(), Some("Rising"))
        ]
    );
}
