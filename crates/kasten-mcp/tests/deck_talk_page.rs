//! A deck made from a page of the vault, through the tools an assistant has: it is told which slides are older than the
//! page, brings the untouched ones up to date, and is told nothing of a page that cannot be read.

mod common;

use std::fs;

use common::{TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::call;
use serde_json::{Value, json};
use slides_core::canonical;
use slides_core::page::Sizes;
use slides_core::talk::{Maker, TalkPage, plan};

const PAGE: &str = "library/a-talk.md";
const DECK: &str = "library/a-talk.deck";
const BODY: &str = "## Why\n\n- costs\n- speed\n\n## How\n\n- first\n- then\n";

fn write_page(v: &TempDir, path: &str, body: &str) {
    let text = format!("---\nid: 20260101120000\ntitle: A talk\ntype: permanent\n---\n{body}");
    fs::write(v.0.join(path), text).unwrap();
}

fn made() -> TempDir {
    let v = vault();
    fs::create_dir_all(v.0.join("library")).unwrap();
    write_page(&v, PAGE, BODY);
    let page = TalkPage {
        page: PAGE.to_owned(),
        id: Some("20260101120000".to_owned()),
        title: "A talk".to_owned(),
    };
    let maker = Maker::named("Light").unwrap();
    let deck = maker.full_deck(&plan(BODY, "A talk"), &page, &Sizes::new(), 3);
    fs::write(v.0.join(DECK), canonical::write(&deck).unwrap()).unwrap();
    v
}

fn ask(k: &Kasten, tool: &str, args: Value) -> Value {
    let s = Session::start("kasten-chat", Instant::now());
    call(k, &s, tool, args).unwrap_or_else(|e| panic!("{tool}: {e}"))
}

#[test]
fn a_deck_is_brought_up_to_date_with_its_page() {
    let v = made();
    let k = Kasten::open(&v.0).unwrap();
    let told = ask(&k, "get_deck", json!({ "deck": DECK })).to_string();
    assert!(!told.contains("older than its page"), "{told}");
    drop(k);

    write_page(&v, PAGE, &BODY.replace("speed", "haste"));
    let k = Kasten::open(&v.0).unwrap();
    let told = ask(&k, "get_deck", json!({ "deck": DECK })).to_string();
    assert!(told.contains("older than its page"), "{told}");
    assert!(told.contains("update_talk_slides"), "{told}");
    ask(
        &k,
        "update_elements",
        json!({ "deck": DECK, "operations": [{ "op": "update_talk_slides" }] }),
    );
    let text = fs::read_to_string(v.0.join(DECK)).unwrap();
    assert!(text.contains("haste") && !text.contains("speed"));
}

#[test]
fn a_page_that_moved_is_found_and_one_that_is_gone_is_not_named() {
    let v = made();
    fs::remove_file(v.0.join(PAGE)).unwrap();
    write_page(&v, "library/moved.md", &BODY.replace("speed", "haste"));
    let k = Kasten::open(&v.0).unwrap();
    let told = ask(&k, "get_deck", json!({ "deck": DECK })).to_string();
    assert!(told.contains("older than its page"), "{told}");
    drop(k);

    fs::remove_file(v.0.join("library/moved.md")).unwrap();
    let k = Kasten::open(&v.0).unwrap();
    let told = ask(&k, "get_deck", json!({ "deck": DECK })).to_string();
    assert!(told.contains("changed or cannot be read"), "{told}");
    assert!(!told.contains(PAGE), "{told}");
}
