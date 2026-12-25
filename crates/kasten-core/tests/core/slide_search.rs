//! Finding slides: every kind of word on a slide leads to it, a slide or a
//! deck that went is not found any more, and the search of notes stays as it
//! was.

use std::fs;
use std::time::Duration;

use kasten_core::deck::SlideHas;
use kasten_core::history::Actor;
use kasten_core::{Kasten, SlideQuery, SlidesFound};
use serde_json::{Value, json};

use crate::common::{self, NOW, dev_vault};

const ALL: Duration = Duration::from_secs(60);

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn said(words: &str) -> Value {
    json!({ "paragraphs": [{ "runs": [{ "t": words }] }] })
}

fn title(words: &str) -> Value {
    json!({ "id": "e-t", "type": "text", "placeholder": "title", "text": said(words) })
}

fn slide(id: &str, elements: Vec<Value>, notes: &str) -> Value {
    json!({ "id": id, "layout": "blank", "elements": elements, "notes": notes })
}

fn deck(title: &str, slides: Vec<Value>) -> String {
    json!({ "format": "kasten-deck", "formatVersion": 1, "title": title, "slides": slides })
        .to_string()
}

fn kites() -> String {
    deck(
        "Kite season",
        vec![
            slide("s-1", vec![title("Zeppelins aloft")], "mention the quagga"),
            slide(
                "s-2",
                vec![
                    title("Wind by month"),
                    json!({ "id": "e-1", "type": "chart", "categories": ["Brumaire"], "series": [{ "name": "Gusts", "values": [1] }] }),
                    json!({ "id": "e-2", "type": "table", "rows": [{ "cells": [{ "text": said("Xylophone") }] }] }),
                ],
                "",
            ),
            slide(
                "s-3",
                vec![
                    json!({ "id": "e-1", "type": "image", "src": "assets/a.png", "alt": "A vermilion kite" }),
                    json!({ "id": "e-2", "type": "text", "text": said("Zeppelins again, further down") }),
                ],
                "",
            ),
        ],
    )
}

fn ask(k: &Kasten, query: &str) -> SlidesFound {
    let ask = SlideQuery {
        query: query.into(),
        ..SlideQuery::default()
    };
    k.search_slides(&ask, ALL).unwrap()
}

/// The slides found, as `deck path#slide`.
fn ids(found: &SlidesFound) -> Vec<String> {
    let of = |d: &kasten_core::DeckHits| {
        d.slides
            .iter()
            .map(|s| format!("{}#{}", d.path, s.id))
            .collect::<Vec<_>>()
    };
    found.decks.iter().flat_map(of).collect()
}

#[test]
fn every_kind_of_word_leads_to_its_slide() {
    let (_t, k) = open();
    let path = k
        .create_deck(&Actor::Human, "Kite season", None, &kites(), NOW)
        .unwrap();
    for (words, id) in [
        ("zeppelins aloft", "s-1"),
        ("quagga", "s-1"),
        ("brumaire", "s-2"),
        ("gusts", "s-2"),
        ("xylo", "s-2"),
        ("vermilion", "s-3"),
        ("kite season wind", "s-2"),
    ] {
        assert_eq!(ids(&ask(&k, words)), [format!("{path}#{id}")], "{words}");
    }
    // A slide titled so is before one that says it lower down, and the found words are marked.
    let found = ask(&k, "zeppelins");
    assert_eq!(ids(&found), [format!("{path}#s-1"), format!("{path}#s-3")]);
    let deck = &found.decks[0];
    assert_eq!(
        (deck.title.as_str(), deck.of, found.total),
        ("Kite season", 3, 2)
    );
    assert_eq!(
        (
            deck.slides[0].number,
            deck.slides[0].title_ranges.as_slice()
        ),
        (1, &[(0, 9)][..])
    );
    let notes = &ask(&k, "quagga").decks[0].slides[0];
    assert!(notes.in_notes);
    assert_eq!(
        (notes.snippet.as_str(), notes.ranges.as_slice()),
        ("mention the quagga", &[(12, 18)][..])
    );
    // The deck's name alone is no word of its slides.
    assert!(ids(&ask(&k, "season")).is_empty());
    // Signs alone and what only notes have find nothing, and break nothing.
    for odd in ["\"(*", "tag:paper kite", "NEAR(", "-"] {
        assert!(ids(&ask(&k, odd)).is_empty(), "{odd}");
    }
}

#[test]
fn slides_are_narrowed_by_what_they_have_and_by_project() {
    let (_t, k) = open();
    let mine = k
        .create_deck(
            &Actor::Human,
            "Kite season",
            Some("photo-organiser"),
            &kites(),
            NOW,
        )
        .unwrap();
    k.create_deck(&Actor::Human, "Kite season", None, &kites(), NOW)
        .unwrap();
    let find = |has: &[SlideHas], query: &str, limit| {
        let ask = SlideQuery {
            query: query.into(),
            project: Some("photo-organiser".into()),
            has: has.to_vec(),
            limit,
            ..SlideQuery::default()
        };
        k.search_slides(&ask, ALL).unwrap()
    };
    assert_eq!(
        ids(&find(&[SlideHas::Chart, SlideHas::Table], "", None)),
        [format!("{mine}#s-2")]
    );
    assert_eq!(
        ids(&find(&[SlideHas::Picture], "zeppelins", None)),
        [format!("{mine}#s-3")]
    );
    // Without words: the deck's slides in their order, and how many there are past the limit.
    let some = find(&[], "", Some(2));
    assert_eq!(ids(&some), [format!("{mine}#s-1"), format!("{mine}#s-2")]);
    assert_eq!(some.total, 3);
    // Looked for from a deck that is open: its own slides are left out.
    let elsewhere = SlideQuery {
        query: "zeppelins".into(),
        except: Some(mine.clone()),
        ..SlideQuery::default()
    };
    let found = k.search_slides(&elsewhere, ALL).unwrap();
    assert!(!found.decks.is_empty() && found.decks.iter().all(|deck| deck.path != mine));
}

#[test]
fn a_change_a_rename_and_the_trash_are_followed() {
    let (t, k) = open();
    let path = k
        .create_deck(&Actor::Human, "Kite season", None, &kites(), NOW)
        .unwrap();
    assert_eq!(ids(&ask(&k, "zeppelins")).len(), 2);
    let mut value: Value = serde_json::from_str(&kites()).unwrap();
    value["slides"].as_array_mut().unwrap().remove(0);
    value["title"] = json!("Balloon season");
    let hash = k.deck(&path).unwrap().hash;
    k.save_deck(&Actor::Human, &path, &value.to_string(), &hash, NOW)
        .unwrap();
    let found = ask(&k, "zeppelins");
    assert_eq!(ids(&found), [format!("{path}#s-3")]);
    assert_eq!(
        (
            found.decks[0].title.as_str(),
            found.decks[0].slides[0].number
        ),
        ("Balloon season", 2)
    );
    assert_eq!(ids(&ask(&k, "balloon vermilion")).len(), 1);
    // Moved by another program: found under its new path alone.
    let root = t.vault.root();
    fs::rename(root.join(&path), root.join("library/moved.deck")).unwrap();
    k.outside_changes(&[path.clone(), "library/moved.deck".into()], NOW.millis);
    assert_eq!(ids(&ask(&k, "zeppelins")), ["library/moved.deck#s-3"]);
    k.trash(&Actor::Human, "library/moved.deck", NOW).unwrap();
    assert!(ids(&ask(&k, "zeppelins")).is_empty());
}

#[test]
fn the_first_look_answers_with_what_is_read_and_a_later_one_with_all() {
    let (t, k) = open();
    let before = k.search("zeppelins", 20).unwrap();
    for n in 0..5 {
        fs::write(
            t.vault.root().join(format!("library/kites-{n}.deck")),
            kites(),
        )
        .unwrap();
    }
    fs::write(t.vault.root().join("library/broken.deck"), "not a deck").unwrap();
    let ask = SlideQuery {
        query: "aloft".into(),
        ..SlideQuery::default()
    };
    let first = k.search_slides(&ask, Duration::ZERO).unwrap();
    assert!(first.waiting > 0);
    let mut waiting = first.waiting;
    while waiting > 0 {
        let next = k.index_slides(Duration::ZERO).unwrap();
        assert!(next < waiting, "each look gets further");
        waiting = next;
    }
    // The same slide in five decks is one, which says where the others are.
    let all = k.search_slides(&ask, Duration::ZERO).unwrap();
    assert_eq!((all.total, all.decks.len()), (1, 1));
    let slide = &all.decks[0].slides[0];
    let mut decks: Vec<&str> = slide.copies.iter().map(|c| c.path.as_str()).collect();
    decks.push(&all.decks[0].path);
    decks.sort_unstable();
    decks.dedup();
    assert_eq!(
        (decks.len(), slide.copies[0].number, slide.copies[0].of),
        (5, 1, 3)
    );
    // The search of notes is not touched by slides, and a new engine finds the slides kept.
    assert_eq!(k.search("zeppelins", 20).unwrap(), before);
    drop(k);
    let again = Kasten::open(t.vault.root()).unwrap();
    let found = again.search_slides(&ask, Duration::ZERO).unwrap();
    assert_eq!((found.total, found.waiting), (1, 0));
}

/// `cargo test --release -p kasten-core --test core slide_search::measures -- --ignored --nocapture`
#[test]
#[ignore = "measures 300 decks of 12 slides"]
fn measures() {
    let (t, k) = open();
    let words = [
        "growth", "market", "plan", "result", "method", "limits", "budget", "team", "risk", "next",
    ];
    let mut paths = Vec::new();
    for n in 0..300 {
        let slides = (0..12)
            .map(|s| {
                let pick = |i: usize| words[(n * 7 + s * 3 + i) % words.len()];
                let body: Vec<Value> = (0..5)
                    .map(|e| {
                        let line: Vec<&str> = (0..12).map(|i| pick(e * i + i)).collect();
                        json!({ "id": format!("e-{e}"), "type": "text", "x": 1, "y": 2, "w": 3, "h": 4, "text": said(&line.join(" ")) })
                    })
                    .chain([title(&format!("{} {} {n}", pick(0), pick(1)))])
                    .collect();
                slide(&format!("s-{s}"), body, "Say this slowly, then wait for questions")
            })
            .collect();
        let path = format!("library/measured-{n}.deck");
        fs::write(
            t.vault.root().join(&path),
            deck(&format!("Deck {n}"), slides),
        )
        .unwrap();
        paths.push(path);
    }
    let timed = |what: &str, run: &dyn Fn()| {
        let begun = std::time::Instant::now();
        run();
        println!("{what}: {:.1} ms", begun.elapsed().as_secs_f64() * 1000.0);
    };
    k.memo_walks();
    timed("first look, 60 ms given", &|| {
        let found = k
            .search_slides(
                &SlideQuery {
                    query: "growth".into(),
                    ..Default::default()
                },
                Duration::from_millis(60),
            )
            .unwrap();
        println!("  {} decks wait", found.waiting);
    });
    timed("the rest of the first indexing", &|| {
        assert_eq!(k.index_slides(ALL).unwrap(), 0)
    });
    for query in ["growth", "gr", "measured 17 plan", "questions", ""] {
        timed(&format!("search “{query}”"), &|| {
            println!("  {} slides", ask(&k, query).total)
        });
    }
    let file = k.deck(&paths[5]).unwrap();
    timed("saving one deck", &|| {
        k.save_deck(
            &Actor::Human,
            &paths[5],
            &file.text.replace("market", "bazaar"),
            &file.hash,
            NOW,
        )
        .unwrap();
    });
    timed("taking that deck in", &|| {
        assert_eq!(k.index_slides(ALL).unwrap(), 0)
    });
    timed("nothing to take in", &|| {
        assert_eq!(k.index_slides(ALL).unwrap(), 0)
    });
}

#[test]
fn an_ai_finds_no_slide_of_a_hidden_deck_and_a_person_still_does() {
    let (_t, k) = open();
    let new = |title: &str| {
        k.create_deck(&Actor::Human, title, None, &kites(), NOW)
            .unwrap()
    };
    let (secret, shown) = (new("Kite season"), new("Kites for all"));
    k.set_hidden_from_ai(&Actor::Human, &secret, Some(true), NOW)
        .unwrap();
    // An AI that looks first fills the index: with every deck.
    let found = k.for_ai(|_| ask(&k, "zeppelins"));
    assert_eq!(found.decks.len(), 1);
    assert_eq!(found.decks[0].path, shown);
    // The same slide in the hidden deck is not named as a copy either.
    assert!(found.decks[0].slides.iter().all(|s| s.copies.is_empty()));
    let found = ask(&k, "zeppelins");
    assert_eq!(found.total, 2);
    assert!(found.decks[0].slides.iter().all(|s| s.copies.len() == 1));
}
