//! A saved script of a deck reads its `@input` notes as a chat that previews its changes sees them: a note
//! the chat has staged and not yet applied is read, not reported missing. (With the app closed the run stops at
//! the window; what matters here is that it gets that far.)

mod common;

use std::sync::Mutex;

use common::vault;
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{Writes, call, call_in};
use serde_json::json;

const CODE: &str =
    "// note: reads a note\n// @input page note library/talk-notes.md\nreturn deck.done();\n";

#[test]
fn a_script_input_that_is_a_note_the_chat_has_staged_is_read() {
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
    let deck = made["result"]["deck"].as_str().unwrap().to_owned();
    call(
        &k,
        &s,
        "deck_script",
        json!({ "kind": "save", "deck": deck, "name": "demo", "code": CODE }),
    )
    .unwrap();
    let run = json!({ "kind": "run", "deck": deck, "name": "demo" });

    // Nothing staged and no such note in the vault: the script is told so.
    let missing = call(&k, &s, "deck_script", run.clone()).unwrap_err();
    assert!(!missing.contains("open KastenFlow"), "{missing}");

    // The chat stages the note: the run reads it and reaches the window (which is not there).
    let set = Mutex::new(k.begin_changes(&s, Instant::now()));
    call_in(
        &k,
        &s,
        Writes::Staged(&set),
        "create_note",
        json!({ "type": "page", "title": "Talk notes", "body": "## First point\n\n- one\n" }),
    )
    .unwrap();
    let reached = call_in(&k, &s, Writes::Staged(&set), "deck_script", run).unwrap_err();
    assert!(reached.contains("open KastenFlow"), "{reached}");
}
