//! A deck made from a page, brought up to date with it: a slide changed by hand is left alone, one undo puts back every
//! byte, a slide that came from no page is never touched, and the order stays.

use serde_json::{Value, json};

use super::{add, bytes, text_box};
use crate::model::Deck;
use crate::ops::Engine;
use crate::page::Sizes;
use crate::talk::{Maker, TalkChange, TalkPage, TalkState, changes, plan};

const PAGE: &str = "Hello there\n\n## Why\n\n- costs\n- speed\n- care\n\n## How\n\n- first this\n- then that\n- and the rest of it\n\n## Next\n\n- more\n- of it\n";
const PATH: &str = "library/talk.md";

/// The deck of the talk, with a slide of the person's own at the end.
fn made(markdown: &str) -> Engine {
    let page = TalkPage {
        page: PATH.to_owned(),
        id: Some("n-1".to_owned()),
        title: "Tools".to_owned(),
    };
    let maker = Maker::named("Light").unwrap();
    let deck = maker.full_deck(&plan(markdown, "Tools"), &page, &Sizes::new(), 5);
    let mut engine = Engine::new(deck, 9);
    add(
        &mut engine,
        "title-body",
        json!({ "title": "My own", "body": "- mine" }),
    );
    engine
}

fn look(e: &Engine, markdown: &str) -> Vec<TalkChange> {
    changes(e.deck(), markdown, "Tools", None, &Sizes::new())
}

fn states(found: &[TalkChange]) -> Vec<(TalkState, &str)> {
    found.iter().map(|c| (c.state, c.title.as_str())).collect()
}

fn keys(found: &[TalkChange]) -> Vec<String> {
    found.iter().map(|c| c.key.clone()).collect()
}

fn update(e: &mut Engine, markdown: &str, keys: &[String], keep: &[String]) -> Value {
    e.apply(
        "update_talk_slides",
        json!({ "markdown": markdown, "title": "Tools", "keys": keys, "keep": keep }),
    )
    .unwrap()
    .output
}

/// The slide made from the section `heading`.
fn of(deck: &Deck, heading: &str) -> crate::model::Slide {
    let from = |s: &&crate::model::Slide| s.talk.as_ref().is_some_and(|t| t.section == heading);
    deck.slides.iter().find(from).expect("the slide").clone()
}

fn headings(deck: &Deck) -> Vec<String> {
    deck.slides
        .iter()
        .map(|s| {
            s.talk
                .as_ref()
                .map_or("(own)".to_owned(), |t| t.section.clone())
        })
        .collect()
}

fn says(slide: &crate::model::Slide) -> String {
    serde_json::to_string(&slide.elements).unwrap()
}

#[test]
fn a_page_that_says_the_same_lists_nothing() {
    let e = made(PAGE);
    assert!(look(&e, PAGE).is_empty());
    // A deck of no page has nothing to compare.
    assert!(look(&super::engine(), PAGE).is_empty());
}

#[test]
fn an_untouched_slide_is_made_again_in_its_place_and_one_undo_restores_every_byte() {
    let mut e = made(PAGE);
    let before = bytes(e.deck());
    let order: Vec<String> = e.deck().slides.iter().map(|s| s.id.clone()).collect();
    let others = |e: &Engine| {
        e.deck()
            .slides
            .iter()
            .filter(|s| s.talk.as_ref().is_none_or(|t| t.section != "Why"))
            .cloned()
            .collect::<Vec<_>>()
    };
    let rest = others(&e);
    let page = PAGE.replace("- speed", "- haste");
    let found = look(&e, &page);
    assert_eq!(states(&found), [(TalkState::Update, "Why")]);

    let out = update(&mut e, &page, &keys(&found), &[]);
    let why = of(e.deck(), "Why");
    assert_eq!(out["updated"], json!([why.id]));
    assert!(says(&why).contains("haste") && !says(&why).contains("speed"));
    assert_eq!(Some(&why), found[0].made.as_ref(), "it is as it was shown");
    assert_eq!(others(&e), rest, "no other slide changed");
    let now: Vec<String> = e.deck().slides.iter().map(|s| s.id.clone()).collect();
    assert_eq!(now, order);
    assert!(look(&e, &page).is_empty());
    // The next change of the page finds it untouched again.
    assert_eq!(states(&look(&e, PAGE)), [(TalkState::Update, "Why")]);

    let after = bytes(e.deck());
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
    e.redo().unwrap();
    assert_eq!(bytes(e.deck()), after);
}

#[test]
fn a_slide_changed_by_hand_is_never_touched_unless_it_is_picked() {
    let mut e = made(PAGE);
    let why = of(e.deck(), "Why");
    text_box(&mut e, &why.id, 40.0, 40.0, 200.0, 40.0, "By hand");
    let mine = of(e.deck(), "Why");
    let page = PAGE
        .replace("- speed", "- haste")
        .replace("- more", "- less");
    let found = look(&e, &page);
    assert_eq!(
        states(&found),
        [(TalkState::Edited, "Why"), (TalkState::Update, "Next")]
    );
    update(&mut e, &page, &[found[1].key.clone()], &[]);
    assert_eq!(of(e.deck(), "Why"), mine);

    // Looked at before it was changed: the key said it was untouched, and is not taken for this one.
    let stale = format!("update:{}", mine.id);
    let out = update(&mut e, &page, std::slice::from_ref(&stale), &[]);
    assert_eq!(out["skipped"], json!([stale]));
    assert_eq!(of(e.deck(), "Why"), mine);

    // Kept: only what it remembers of the page moves on, and it is offered again when the page changes again.
    update(&mut e, &page, &[], &[found[0].key.clone()]);
    let kept = of(e.deck(), "Why");
    assert_eq!((&kept.elements, &kept.notes), (&mine.elements, &mine.notes));
    assert!(look(&e, &page).is_empty());
    assert_eq!(
        states(&look(&e, &page.replace("- haste", "- pace"))),
        [(TalkState::Edited, "Why")]
    );

    // Picked: the page's words take its place.
    let again = page.replace("- haste", "- pace");
    let picked = keys(&look(&e, &again));
    update(&mut e, &again, &picked, &[]);
    assert!(!says(&of(e.deck(), "Why")).contains("By hand"));
    assert!(says(&of(e.deck(), "Why")).contains("pace"));
}

#[test]
fn what_a_person_set_about_a_slide_stays_when_it_is_made_again() {
    let mut e = made(PAGE);
    let id = of(e.deck(), "Why").id;
    let next = of(e.deck(), "Next").id;
    e.apply(
        "set_slide_flags",
        json!({ "ids": [id, next], "hidden": true, "addTags": ["money"] }),
    )
    .unwrap();
    e.apply("set_slide_flags", json!({ "ids": [next], "backup": true }))
        .unwrap();
    e.apply(
        "set_transition",
        json!({ "ids": [id], "transition": { "kind": "push" } }),
    )
    .unwrap();
    e.apply(
        "add_deck_comment",
        json!({ "slide": id, "text": "Look again", "author": "Ada" }),
    )
    .unwrap();
    let old = of(e.deck(), "Why");
    let page = PAGE.replace("- speed", "- haste");
    let found = look(&e, &page);
    assert_eq!(states(&found), [(TalkState::Update, "Why")]);
    update(&mut e, &page, &keys(&found), &[]);
    let new = of(e.deck(), "Why");
    assert_eq!(new.comments, old.comments);
    assert_eq!(new.comments.len(), 1);
    assert_eq!((new.hidden, &new.tags), (true, &old.tags));
    assert!(new.transition.is_some());
    assert_eq!(new.transition, old.transition);
    assert_eq!(new.elements[0].id(), old.elements[0].id());
    assert!(of(e.deck(), "Next").backup);
}

#[test]
fn the_steps_of_a_slide_go_on_with_the_lines_that_are_there() {
    let page = "## Plan\n\n- the first of the things that we are going to do\n- another thing that has to be done before\n- the last one, which nobody has looked at\n- one more that came up in the meeting\n";
    let mut e = made(page);
    let slide = of(e.deck(), "Plan");
    let body = slide
        .elements
        .iter()
        .find(|x| x.base().placeholder.as_deref() == Some("body"))
        .expect("a list")
        .id()
        .to_owned();
    e.apply(
        "build_steps",
        json!({ "slide": slide.id, "ids": [body], "recipe": "reveal" }),
    )
    .unwrap();
    assert_eq!(of(e.deck(), "Plan").steps, 4);
    let longer = format!("{page}- and a fifth one that is as long as those\n");
    let found = look(&e, &longer);
    update(&mut e, &longer, &keys(&found), &[]);
    let now = of(e.deck(), "Plan");
    let steps: Vec<Option<u32>> = now
        .element(&body)
        .and_then(|x| x.text())
        .unwrap()
        .paragraphs
        .iter()
        .map(|p| p.step)
        .collect();
    assert_eq!(steps, [Some(1), Some(2), Some(3), Some(4), Some(5)]);
    assert_eq!(now.steps, 5);
}

#[test]
fn new_sections_go_where_the_page_has_them_and_the_order_of_the_rest_stays() {
    let mut e = made(PAGE);
    let before = bytes(e.deck());
    let page = PAGE.replace(
        "## How",
        "## One\n\n- a\n- b\n\n## Two\n\n- c\n- d\n\n## How",
    ) + "\n## Last\n\n- z\n- y\n";
    let found = look(&e, &page);
    assert_eq!(
        states(&found),
        [
            (TalkState::New, "One"),
            (TalkState::New, "Two"),
            (TalkState::New, "Last")
        ]
    );
    assert_eq!(found[0].after, Some(of(e.deck(), "Why").id));
    let out = update(&mut e, &page, &keys(&found), &[]);
    assert_eq!(out["added"].as_array().unwrap().len(), 3);
    assert_eq!(
        headings(e.deck()),
        ["", "Why", "One", "Two", "How", "Next", "Last", "(own)"]
    );
    assert!(look(&e, &page).is_empty());
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn a_section_that_is_gone_is_offered_and_its_slide_goes_only_when_picked() {
    let mut e = made(PAGE);
    let page = PAGE.replace(
        "## How\n\n- first this\n- then that\n- and the rest of it\n\n",
        "",
    );
    let found = look(&e, &page);
    assert_eq!(states(&found), [(TalkState::Gone, "How")]);
    assert!(found[0].made.is_none());
    let before = bytes(e.deck());
    update(&mut e, &page, &[], &[]);
    assert_eq!(bytes(e.deck()), before);

    // Kept: it is not offered again, until its section comes back saying something.
    update(&mut e, &page, &[], &keys(&found));
    assert!(look(&e, &page).is_empty());
    assert_eq!(states(&look(&e, PAGE)), [(TalkState::Update, "How")]);
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);

    update(&mut e, &page, &keys(&found), &[]);
    assert_eq!(headings(e.deck()), ["", "Why", "Next", "(own)"]);
    e.undo().unwrap();
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn a_renamed_heading_is_found_by_its_place() {
    let mut e = made(PAGE);
    let id = of(e.deck(), "How").id;
    let page = PAGE.replace("## How", "## The way");
    let found = look(&e, &page);
    assert_eq!(states(&found), [(TalkState::Update, "The way")]);
    assert_eq!(found[0].slide.as_deref(), Some(id.as_str()));
    update(&mut e, &page, &keys(&found), &[]);
    assert_eq!(of(e.deck(), "The way").id, id);

    // Renamed with a new section beside it: the words tell which is which.
    let page = PAGE.replace("## How", "## Before\n\n- alpha\n- omega\n\n## The way");
    let mut e = made(PAGE);
    let found = look(&e, &page);
    assert_eq!(
        states(&found),
        [(TalkState::New, "Before"), (TalkState::Update, "The way")]
    );
    let out = update(&mut e, &page, &keys(&found), &[]);
    assert_eq!(out["updated"].as_array().unwrap().len(), 1);
    assert_eq!(
        headings(e.deck()),
        ["", "Why", "Before", "The way", "Next", "(own)"]
    );
}

#[test]
fn a_heading_with_the_same_words_put_before_one_is_a_new_slide() {
    let mut e = made(PAGE);
    let id = of(e.deck(), "How").id;
    let page = PAGE.replace("## Why", "## How\n\n- quite another\n- way\n\n## Why");
    let found = look(&e, &page);
    assert_eq!(states(&found), [(TalkState::New, "How")]);
    update(&mut e, &page, &keys(&found), &[]);
    assert_eq!(
        headings(e.deck()),
        ["", "How", "Why", "How", "Next", "(own)"]
    );
    assert_eq!(e.deck().slides[3].id, id);
    assert!(look(&e, &page).is_empty());
}

#[test]
fn slides_that_were_moved_copied_or_put_aside_are_known_and_nothing_is_added_for_them() {
    let mut e = made(PAGE);
    let (why, how, next) = (
        of(e.deck(), "Why").id,
        of(e.deck(), "How").id,
        of(e.deck(), "Next").id,
    );
    e.apply("move_slides", json!({ "ids": [next], "to": 0 }))
        .unwrap();
    e.apply("duplicate_slides", json!({ "ids": [why] }))
        .unwrap();
    e.apply("set_slide_flags", json!({ "ids": [how], "archived": true }))
        .unwrap();
    assert!(look(&e, PAGE).is_empty());
    let page = PAGE
        .replace("- speed", "- haste")
        .replace("- then that", "- that");
    assert_eq!(
        states(&look(&e, &page)),
        [(TalkState::Update, "Why"), (TalkState::Update, "Why")]
    );
}

#[test]
fn slides_of_another_page_and_of_none_are_left_alone() {
    let mut e = made(PAGE);
    let own = e.deck().slides.last().unwrap().clone();
    assert!(own.talk.is_none());
    let found = changes(
        e.deck(),
        "## Else\n\n- x\n",
        "Other",
        Some("library/other.md"),
        &Sizes::new(),
    );
    assert!(found.is_empty());
    let all = keys(&look(&e, "Nothing left"));
    update(&mut e, "Nothing left", &all, &[]);
    assert_eq!(e.deck().slides.last().unwrap(), &own);
}

#[test]
fn an_update_that_names_nothing_known_changes_nothing() {
    let mut e = made(PAGE);
    let before = bytes(e.deck());
    let out = update(&mut e, PAGE, &["new:Nope#1.0".to_owned()], &[]);
    assert_eq!(out["skipped"], json!(["new:Nope#1.0"]));
    assert_eq!(bytes(e.deck()), before);
}
