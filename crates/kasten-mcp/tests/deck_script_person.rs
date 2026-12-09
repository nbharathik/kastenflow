//! A person's run of a saved script from the editor: the answer carries the deck's text as the run
//! left it, so the editor can take it as one step of undo and not have to read the file again.

mod common;

use std::fs;

use common::vault;
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::decks::scripts::apply_as_person;
use kasten_mcp::tools::call;
use serde_json::json;

#[test]
fn applying_a_script_answers_with_the_text_of_the_deck_as_it_was_written() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("kasten-chat", Instant::now());
    let made = call(
        &k,
        &s,
        "create_deck",
        json!({ "outline": "# Tool use\n\n## The loop\n- The model asks\n" }),
    )
    .unwrap();
    let path = made["result"]["deck"].as_str().unwrap().to_owned();

    let steps =
        json!({ "slides": [{ "layout": "title-only", "slots": { "title": "Made by a script" } }] });
    let done =
        apply_as_person(&k, &path, "demo", &steps, 1_762_000_000_000, Instant::now()).unwrap();
    assert_eq!(done["made"], 1, "{done}");
    assert_eq!(done["changed"], true);
    let written = fs::read_to_string(v.0.join(&path)).unwrap();
    assert_eq!(done["text"].as_str(), Some(written.as_str()));
}
