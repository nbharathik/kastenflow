//! Saved scripts: `deck_script` keeps scripts and notes beside a deck, runs a script where programs run (here a
//! stand-in answers), and applies what it returns as one change that replaces only the slides the script made and
//! nobody changed since.

use serde_json::{Value, json};

use super::{Kit, OUTLINE};
use crate::agent::ScriptRan;
use crate::marks;

fn ran(slides: Value) -> ScriptRan {
    ScriptRan {
        steps: json!({ "slides": slides }),
        at: 1_762_000_000_000,
        warnings: Vec::new(),
        logs: vec!["rows: 2".to_owned()],
    }
}

fn run(kit: &mut Kit, name: &str) -> Value {
    kit.ok(
        "deck_script",
        json!({ "kind": "run", "deck": name, "name": "demo" }),
    )
}

#[test]
fn a_saved_script_builds_slides_and_a_run_replaces_only_what_it_made_and_nobody_changed() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    let before = kit.deck(&name).slides.len();

    let saved = kit.ok(
        "deck_script",
        json!({ "kind": "save", "deck": name, "name": "demo",
            "code": "// note: two slides\n// @input rows asset assets/r.csv\nreturn deck.done();\n" }),
    );
    assert_eq!(saved["status"], "created");
    assert_eq!(saved["inputs"], 1);
    let listed = kit.ok("deck_script", json!({ "kind": "list", "deck": name }));
    assert_eq!(listed["scripts"][0]["name"], "demo");
    assert_eq!(listed["scripts"][0]["note"], "two slides");
    assert_eq!(listed["scripts"][0]["slidesMade"], 0);

    kit.store.script_answers.push_back(Ok(ran(json!([
        { "layout": "title-body", "slots": { "title": "One", "body": "- a\n- b" } },
        { "layout": "title-only", "slots": { "title": "Two" }, "notes": "spoken" }
    ]))));
    let first = run(&mut kit, &name);
    assert_eq!(first["result"]["made"], 2);
    assert_eq!(first["result"]["replaced"], 0);
    assert!(
        first["lint"]["errors"].is_number(),
        "every run carries the lint"
    );
    assert_eq!(first["logs"], json!(["rows: 2"]));
    // What was run: the whole script and the input its first lines declared.
    let job = &kit.store.scripts_run[0];
    assert_eq!(
        (job.name.as_str(), job.inputs[0].name.as_str()),
        ("demo", "rows")
    );
    assert!(job.code.starts_with("// note: two slides"));

    let ids: Vec<String> = first["result"]["slides"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap().to_owned())
        .collect();
    let deck = kit.deck(&name);
    assert_eq!(deck.slides.len(), before + 2);
    for id in &ids {
        assert!(marks::is_untouched(deck.slide(id).unwrap(), "demo"), "{id}");
    }

    // A person changes one of them and adds a slide of their own.
    kit.ok(
        "set_notes",
        json!({ "deck": name, "slide": ids[0], "notes": "mine" }),
    );
    kit.ok(
        "add_slide",
        json!({ "deck": name, "layout": "title-only", "content": { "title": "Mine" } }),
    );

    kit.store.script_answers.push_back(Ok(ran(
        json!([{ "layout": "title-only", "slots": { "title": "Three" } }]),
    )));
    let second = run(&mut kit, &name);
    assert_eq!(second["result"]["made"], 1);
    assert_eq!(second["result"]["replaced"], 1, "only the untouched slide");
    assert_eq!(second["result"]["keptByHand"], 1, "the changed one stays");
    let deck = kit.deck(&name);
    assert_eq!(deck.slides.len(), before + 3);
    assert_eq!(
        deck.slides[before].id, ids[0],
        "the hand-changed slide stays"
    );
    assert!(
        deck.slide(&ids[1]).is_none(),
        "the untouched one was replaced"
    );
    // The new slide takes the place of the one it replaces, and the slide a person added stays last.
    assert!(marks::is_untouched(&deck.slides[before + 1], "demo"));
    assert!(marks::mark_of(&deck.slides[before + 2]).is_none());
}

#[test]
fn a_script_that_returns_a_bad_slide_changes_nothing_and_every_problem_is_told() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    kit.ok(
        "deck_script",
        json!({ "kind": "save", "deck": name, "name": "demo", "code": "return deck.done();\n" }),
    );
    let at = kit.store.versions.len();
    kit.store.script_answers.push_back(Ok(ran(json!([
        { "layout": 3 },
        { "layout": "title-only", "wat": true }
    ]))));
    let told = kit.err(
        "deck_script",
        json!({ "kind": "run", "deck": name, "name": "demo" }),
    );
    assert!(told.contains("Nothing was written"), "{told}");
    assert!(
        told.contains("slides[0].layout") && told.contains("slides[1].wat"),
        "{told}"
    );
    assert_eq!(kit.store.versions.len(), at, "the deck was not saved");

    // A script the window could not run says where, with the script's name in front.
    kit.store
        .script_answers
        .push_back(Err(crate::agent::StoreError::Invalid(
            "Line 4: ReferenceError: nope is not defined".to_owned(),
        )));
    let told = kit.err(
        "deck_script",
        json!({ "kind": "run", "deck": name, "name": "demo" }),
    );
    assert!(told.starts_with("Script `demo`: Line 4"), "{told}");
}

#[test]
fn a_script_is_changed_by_a_small_patch_and_the_notes_are_kept_and_shown_to_the_next_session() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    kit.ok(
        "deck_script",
        json!({ "kind": "save", "deck": name, "name": "demo",
            "code": "const a = 1;\nconst b = 2;\nreturn deck.done();\n" }),
    );
    let edited = kit.ok(
        "deck_script",
        json!({ "kind": "edit", "deck": name, "name": "demo",
            "edits": [{ "find": "const b = 2;", "replace": "const b = 3;" }, { "lines": "1", "replace": "const a = 0;" }] }),
    );
    assert_eq!(edited["status"], "saved");
    let read = kit.ok(
        "deck_script",
        json!({ "kind": "read", "deck": name, "name": "demo" }),
    );
    assert_eq!(
        read["code"],
        "const a = 0;\nconst b = 3;\nreturn deck.done();\n"
    );
    // A patch that cannot apply leaves the script as it was.
    let told = kit.err(
        "deck_script",
        json!({ "kind": "edit", "deck": name, "name": "demo",
            "edits": [{ "find": "const a = 0;", "replace": "x" }, { "find": "nowhere", "replace": "y" }] }),
    );
    assert!(told.contains("Edit 2"), "{told}");
    let read = kit.ok(
        "deck_script",
        json!({ "kind": "read", "deck": name, "name": "demo" }),
    );
    assert_eq!(
        read["code"],
        "const a = 0;\nconst b = 3;\nreturn deck.done();\n"
    );

    kit.ok(
        "deck_script",
        json!({ "kind": "design_set", "deck": name, "text": "Blue, one idea a slide." }),
    );
    let design = kit.ok("deck_script", json!({ "kind": "design_get", "deck": name }));
    assert_eq!(design["design"], "Blue, one idea a slide.");
    kit.ok(
        "deck_script",
        json!({ "kind": "resume_set", "deck": name, "text": "Built the table. Next: the chart." }),
    );
    let shown = kit.call("get_deck", json!({ "deck": name })).unwrap();
    assert!(
        shown.text.contains("Built the table. Next: the chart."),
        "{}",
        shown.text
    );
    assert_eq!(
        shown.data.unwrap()["resume"],
        "Built the table. Next: the chart."
    );

    // A starter is copied as a script of its own name, and a bad kind or name is refused.
    let starter = kit.ok(
        "deck_script",
        json!({ "kind": "save", "deck": name, "starter": "headings" }),
    );
    assert_eq!(starter["name"], "headings");
    assert_eq!(starter["inputs"], 1);
    assert!(
        kit.err("deck_script", json!({ "kind": "wat", "deck": name }))
            .contains("kind")
    );
    assert!(
        kit.err(
            "deck_script",
            json!({ "kind": "read", "deck": name, "name": "../x" })
        )
        .contains("cannot name a script")
    );
}

#[test]
fn a_patch_finds_text_in_a_script_saved_with_windows_line_ends_and_keeps_them() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    kit.ok(
        "deck_script",
        json!({ "kind": "save", "deck": name, "name": "crlf",
            "code": "const a = 1;\r\nconst b = 2;\r\nreturn deck.done();\r\n" }),
    );
    // The agent writes `\n`, as every tool answer shows lines.
    let edited = kit.ok(
        "deck_script",
        json!({ "kind": "edit", "deck": name, "name": "crlf",
            "edits": [{ "find": "const a = 1;\nconst b = 2;", "replace": "const a = 0;\nconst b = 3;" }] }),
    );
    assert_eq!(edited["status"], "saved");
    let by_lines = kit.ok(
        "deck_script",
        json!({ "kind": "edit", "deck": name, "name": "crlf",
            "edits": [{ "lines": "3", "replace": "return 1;\nreturn 2;" }] }),
    );
    assert_eq!(by_lines["status"], "saved");
    let read = kit.ok(
        "deck_script",
        json!({ "kind": "read", "deck": name, "name": "crlf" }),
    );
    assert_eq!(
        read["code"],
        "const a = 0;\r\nconst b = 3;\r\nreturn 1;\r\nreturn 2;\r\n"
    );
}

#[test]
fn line_numbers_in_one_call_all_mean_the_script_as_it_was_read() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    kit.ok(
        "deck_script",
        json!({ "kind": "save", "deck": name, "name": "demo", "code": "l1\nl2\nl3\nl4\nl5\n" }),
    );
    // The first edit makes line 1 two lines; the second still means the third line as read.
    kit.ok(
        "deck_script",
        json!({ "kind": "edit", "deck": name, "name": "demo",
            "edits": [{ "lines": "1", "replace": "a\nb" }, { "lines": "3", "replace": "C" }] }),
    );
    let read = kit.ok(
        "deck_script",
        json!({ "kind": "read", "deck": name, "name": "demo" }),
    );
    assert_eq!(read["code"], "a\nb\nl2\nC\nl4\nl5\n");

    // Two ranges that share a line cannot both be right: nothing is written.
    let told = kit.err(
        "deck_script",
        json!({ "kind": "edit", "deck": name, "name": "demo",
            "edits": [{ "lines": "1-2", "replace": "x" }, { "lines": "2-3", "replace": "y" }] }),
    );
    assert!(told.contains("Edit 2") && told.contains("Edit 1"), "{told}");
    let read = kit.ok(
        "deck_script",
        json!({ "kind": "read", "deck": name, "name": "demo" }),
    );
    assert_eq!(read["code"], "a\nb\nl2\nC\nl4\nl5\n");
}
