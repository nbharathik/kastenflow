//! A deck made from a page: what an assistant is told when the page has changed, and what it may do about it.

use serde_json::json;

use super::Kit;
use crate::agent::AgentPage;
use crate::canonical;
use crate::page::Sizes;
use crate::talk::{Maker, TalkPage, plan};

const PAGE: &str = "## Why\n\n- costs\n- speed\n\n## How\n\n- first\n- then\n";
const PATH: &str = "library/talk.md";
const NAME: &str = "Tools.deck";

fn kit() -> Kit {
    let mut kit = Kit::new();
    let page = TalkPage {
        page: PATH.to_owned(),
        id: None,
        title: "Tools".to_owned(),
    };
    let deck =
        Maker::named("Light")
            .unwrap()
            .full_deck(&plan(PAGE, "Tools"), &page, &Sizes::new(), 3);
    kit.store.put(NAME, &canonical::write(&deck).unwrap());
    say(&mut kit, PAGE);
    kit
}

/// The page now says `markdown`.
fn say(kit: &mut Kit, markdown: &str) {
    let page = AgentPage {
        title: "Tools".to_owned(),
        markdown: markdown.to_owned(),
    };
    kit.store.pages.insert(PATH.to_owned(), page);
}

fn slide_of(kit: &Kit, section: &str) -> crate::model::Slide {
    let deck = kit.deck(NAME);
    let from = |s: &&crate::model::Slide| s.talk.as_ref().is_some_and(|t| t.section == section);
    deck.slides.iter().find(from).expect("the slide").clone()
}

fn update(input: serde_json::Value) -> serde_json::Value {
    json!({ "deck": NAME, "operations": [{ "op": "update_talk_slides", "input": input }] })
}

#[test]
fn get_deck_says_which_slides_are_older_than_their_page_and_how_to_update_them() {
    let mut kit = kit();
    let text = |kit: &mut Kit| kit.call("get_deck", json!({ "deck": NAME })).unwrap().text;
    assert!(!text(&mut kit).contains("page"), "nothing to say");
    say(
        &mut kit,
        &format!("{}\n## Last\n\n- z\n", PAGE.replace("speed", "haste")),
    );
    let said = text(&mut kit);
    let line = said.lines().find(|l| l.contains("\"Why\"")).unwrap();
    assert!(line.contains("older than its page"), "{said}");
    assert!(
        said.contains("1 section has no slide yet: \"Last\""),
        "{said}"
    );
    assert!(said.contains("update_elements"), "{said}");

    kit.ok("update_elements", update(json!({})));
    let deck = kit.deck(NAME);
    assert_eq!(deck.slides.len(), 4);
    let words = serde_json::to_string(&slide_of(&kit, "Why").elements).unwrap();
    assert!(words.contains("haste"));
    assert!(!text(&mut kit).contains("older"));
}

#[test]
fn a_slide_changed_by_hand_is_not_an_assistants_to_replace() {
    let mut kit = kit();
    let why = slide_of(&kit, "Why");
    kit.ok(
        "set_notes",
        json!({ "deck": NAME, "slide": why.id, "notes": "Said slowly." }),
    );
    say(
        &mut kit,
        &PAGE.replace("speed", "haste").replace("then", "after"),
    );
    let mine = slide_of(&kit, "Why");
    let told = kit.call("get_deck", json!({ "deck": NAME })).unwrap().text;
    assert!(
        told.contains("older than its page and changed by hand"),
        "{told}"
    );
    let refused = kit.err(
        "update_elements",
        update(json!({ "keys": [format!("edited:{}", why.id)] })),
    );
    assert!(refused.contains("the person's to decide"), "{refused}");
    let refused = kit.err(
        "update_elements",
        update(json!({ "keep": [format!("edited:{}", why.id)] })),
    );
    assert!(refused.contains("leave out `keep`"), "{refused}");
    assert_eq!(slide_of(&kit, "Why"), mine);
    kit.ok("update_elements", update(json!({})));
    assert_eq!(slide_of(&kit, "Why"), mine);
    let how = serde_json::to_string(&slide_of(&kit, "How").elements).unwrap();
    assert!(how.contains("after"));
}

#[test]
fn an_assistant_cannot_say_what_the_page_says() {
    let mut kit = kit();
    let before = kit.store.decks[NAME].clone();
    let refused = kit.err(
        "update_elements",
        update(json!({ "markdown": "## Why\n\n- forged\n" })),
    );
    assert!(refused.contains("reads the page itself"), "{refused}");
    let refused = kit.err(
        "update_elements",
        update(json!({ "page": "library/other.md" })),
    );
    assert!(refused.contains("No slide of this deck"), "{refused}");
    assert_eq!(kit.store.decks[NAME], before);
}

#[test]
fn a_page_that_cannot_be_read_is_never_quoted_or_named() {
    let mut kit = kit();
    kit.store.pages.clear();
    let out = kit.call("get_deck", json!({ "deck": NAME })).unwrap();
    let said = format!("{}{}", out.text, out.data.unwrap());
    assert!(said.contains("changed or cannot be read"), "{said}");
    assert!(!said.contains(PATH), "{said}");
    let refused = kit.err("update_elements", update(json!({})));
    assert!(
        refused.contains("cannot be read") && !refused.contains(PATH),
        "{refused}"
    );
}
