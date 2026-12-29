//! `board_edit` as a layout tool: one call builds a board from words, lays it out and wraps it; `read_board` reads it
//! as an outline, lints it and draws a draft picture; `help` answers without a board; a lock keeps later steps off a
//! node; and one undo takes the whole call back.

mod common;

use common::{TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::board::BoardChange;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::call;
use serde_json::{Value, json};

fn open() -> (TempDir, Kasten, Session) {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    // A board of the person's own, so one undo of the agent's session leaves it.
    k.create_board(&Actor::Human, "Layout", None, Instant::now())
        .unwrap();
    (v, k, Session::start("claude-code", Instant::now()))
}

fn read(k: &Kasten, s: &Session, kind: &str) -> Value {
    call(
        k,
        s,
        "read_board",
        json!({ "board": "Layout", "kind": kind }),
    )
    .unwrap()
}

fn edit(k: &Kasten, s: &Session, steps: Value) -> Result<Value, String> {
    call(
        k,
        s,
        "board_edit",
        json!({ "board": "Layout", "steps": steps }),
    )
}

#[test]
fn one_call_builds_lays_out_and_groups_a_board_from_words() {
    let (_v, k, s) = open();
    let before = read(&k, &s, "nodes");
    let done = edit(
        &k,
        &s,
        json!([
            { "step": "add_sticky", "text": "Start" },
            { "step": "add_sticky", "text": "Check" },
            { "step": "add_sticky", "text": "Done" },
            { "step": "connect", "from": "Start", "to": "Check", "label": "then" },
            { "step": "connect", "from": "check", "to": "DONE" },
            { "step": "arrange", "mode": "tree", "direction": "right" },
            { "step": "group", "ids": ["Start", "Check", "Done"], "label": "Flow" },
            { "step": "restyle", "ids": ["Done"], "color": "4" }
        ]),
    )
    .unwrap();
    assert_eq!(done["status"], "done", "{done}");

    let nodes = read(&k, &s, "nodes");
    assert_eq!(nodes["nodes"].as_array().unwrap().len(), 4);
    assert_eq!(nodes["edges"].as_array().unwrap().len(), 2);

    let lint = read(&k, &s, "lint");
    assert_eq!(lint["ok"], true, "{lint}");
    let outline = read(&k, &s, "outline");
    let text = outline["outline"].as_str().unwrap();
    assert!(
        text.contains("(section)") && text.contains("Flow"),
        "{text}"
    );
    assert!(text.contains("Start -> Check: then"), "{text}");
    let picture = read(&k, &s, "preview");
    let svg = picture["svg"].as_str().unwrap();
    assert!(svg.starts_with("<svg ") && svg.contains("Start"), "{svg}");

    call(&k, &s, "undo_session", Value::Null).unwrap();
    assert_eq!(read(&k, &s, "nodes"), before);
}

#[test]
fn lint_names_overlaps_and_cut_off_words_and_fit_and_arrange_clear_them() {
    let (_v, k, s) = open();
    let long = "word ".repeat(60);
    edit(
        &k,
        &s,
        json!([
            { "step": "add_sticky", "text": long.trim() },
            { "step": "add_sticky", "text": "Second" }
        ]),
    )
    .unwrap();
    let lint = read(&k, &s, "lint");
    assert_eq!(lint["ok"], false, "{lint}");
    assert!(lint["counts"]["overlap"].as_u64().unwrap() >= 1, "{lint}");
    assert!(lint["counts"]["cut_off"].as_u64().unwrap() >= 1, "{lint}");
    edit(
        &k,
        &s,
        json!([{ "step": "fit" }, { "step": "arrange", "mode": "grid" }]),
    )
    .unwrap();
    assert_eq!(read(&k, &s, "lint")["ok"], true);
}

#[test]
fn help_needs_no_board_and_a_bad_kind_is_refused() {
    let (_v, k, s) = open();
    let help = call(&k, &s, "read_board", json!({ "kind": "help" })).unwrap();
    let text = help["help"].as_str().unwrap();
    assert!(text.contains("arrange") && text.contains("lint"));
    let why = call(
        &k,
        &s,
        "read_board",
        json!({ "board": "Layout", "kind": "poster" }),
    )
    .unwrap_err();
    assert!(why.contains("not “poster”"), "{why}");
}

#[test]
fn a_locked_node_is_left_alone_until_the_person_unlocks_it_and_a_bad_step_changes_nothing() {
    let (_v, k, s) = open();
    edit(
        &k,
        &s,
        json!([
            { "step": "add_sticky", "text": "Final", "x": 500, "y": 500 },
            { "step": "lock", "ids": ["Final"], "locked": true }
        ]),
    )
    .unwrap();
    let nodes = read(&k, &s, "nodes");
    let node = &nodes["nodes"][0];
    assert_eq!(node["locked"], true);
    for step in [
        json!({ "step": "move", "id": "Final", "x": 0, "y": 0 }),
        json!({ "step": "lock", "ids": ["Final"], "locked": false }),
    ] {
        let why = edit(&k, &s, json!([step])).unwrap_err();
        assert!(why.contains("locked"), "{why}");
        assert_eq!(read(&k, &s, "nodes"), nodes);
    }
    let unlock = BoardChange::Lock {
        ids: vec!["Final".to_owned()],
        locked: false,
    };
    let board = k.resolve_board("Layout").unwrap();
    k.board_apply(&Actor::Human, &board, &[unlock], Instant::now())
        .unwrap();
    edit(
        &k,
        &s,
        json!([{ "step": "move", "id": "Final", "x": 0, "y": 0 }]),
    )
    .unwrap();
    assert_eq!(read(&k, &s, "nodes")["nodes"][0]["x"], 0);
    // A step that cannot be made stops the whole call.
    let before = read(&k, &s, "nodes");
    assert!(
        edit(
            &k,
            &s,
            json!([
                { "step": "add_sticky", "text": "Never" },
                { "step": "arrange", "mode": "spiral" }
            ])
        )
        .is_err()
    );
    assert_eq!(read(&k, &s, "nodes"), before);
}
