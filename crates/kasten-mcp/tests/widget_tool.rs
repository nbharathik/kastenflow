//! The `widget` tool: a widget added, changed and taken out of a page in one
//! call, under the guardrails, review, history and undo of every page edit;
//! what cannot be drawn is refused, and then nothing is written.

mod common;

use std::fs;
use std::sync::Mutex;

use common::{Client, TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::policy::AgentPolicy;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{Writes, call, call_in, specs};
use serde_json::{Value, json};

const PAGE: &str = "library/water.md";
const WATER: &str = "counter: Glasses of water\nvalue: 3\ngoal: 8";
const TEXT: &str = "---\ntitle: Water\n---\nSome words about water.\n\n## Today\n\nDrink more.\n\n```widget\ncounter: Glasses of water\n# mine\nvalue:   3\ngoal: 8\ncolour: blue\n```\n\n## Later\n\n```widget\nbox: Loan\n- field: Amount\n  value: 1000\n- field: Years\n  value: 5\n```\n\nThe last words, long enough that a widget is a small share of what stands on this page.\n";

fn open_with(text: &str) -> (TempDir, Kasten, Session) {
    let v = vault();
    fs::write(v.0.join(PAGE), text).unwrap();
    let k = Kasten::open(&v.0).unwrap();
    k.commit_external().unwrap();
    (v, k, Session::start("claude-code", Instant::now()))
}

fn text(v: &TempDir) -> String {
    fs::read_to_string(v.0.join(PAGE)).unwrap()
}

/// The page without the day it was changed, which every edit writes.
fn undated(v: &TempDir) -> String {
    text(v)
        .split_inclusive('\n')
        .filter(|line| !line.starts_with("updated: "))
        .collect()
}

fn commits(k: &Kasten) -> usize {
    k.log(None, 10_000).unwrap().len()
}

fn run(k: &Kasten, s: &Session, args: Value) -> Result<Value, String> {
    call(k, s, "widget", args)
}

/// Runs a call that must be refused, and holds the page to its bytes.
fn refused(v: &TempDir, k: &Kasten, s: &Session, args: Value) -> String {
    let (before, count) = (text(v), commits(k));
    let why = run(k, s, args).unwrap_err();
    assert_eq!(text(v), before, "{why}");
    assert_eq!(commits(k), count, "{why}");
    assert!(k.proposals().unwrap().is_empty(), "{why}");
    why
}

#[test]
fn it_is_always_listed_and_help_and_list_change_nothing() {
    let tool = specs().into_iter().find(|t| t.name == "widget").unwrap();
    assert!(!tool.read_only, "it may write");
    let (v, k, s) = open_with(TEXT);
    // Smart pages are off in this vault: the tool is no part of them.
    let count = commits(&k);
    let help = run(&k, &s, json!({ "action": "help" })).unwrap();
    assert_eq!(help["help"], kasten_core::widget::HELP);
    let list = run(&k, &s, json!({ "action": "list", "note": "Water" })).unwrap();
    assert_eq!(list["path"], PAGE);
    let all = list["widgets"].as_array().unwrap();
    assert_eq!(all.len(), 2, "{list}");
    assert_eq!(all[0]["title"], "Glasses of water");
    assert_eq!(all[0]["kind"], "counter");
    assert!(all[0]["text"].as_str().unwrap().contains("value:   3"));
    assert!(
        all[0]["block"]["block"].is_string() && all[0]["block"]["hash"].is_string(),
        "{list}"
    );
    assert_eq!((text(&v).as_str(), commits(&k)), (TEXT, count));

    // Over MCP too, for a client of a vault with no plugin on.
    let mut c = Client::start(&v.0, "claude-code");
    let listed = c.request("tools/list", json!({}));
    assert!(
        listed["tools"]
            .as_array()
            .unwrap()
            .iter()
            .any(|t| t["name"] == "widget")
    );
}

#[test]
fn one_call_adds_a_counter_and_undo_puts_the_page_back_byte_for_byte() {
    let (v, k, s) = open_with(TEXT);
    let count = commits(&k);
    let told = run(
        &k,
        &s,
        json!({ "action": "add", "note": "Water", "widget": WATER }),
    )
    .unwrap();
    assert_eq!(told["status"], "done", "{told}");
    assert_eq!(undated(&v), format!("{TEXT}\n```widget\n{WATER}\n```\n"));
    assert_eq!(commits(&k), count + 1);
    call(&k, &s, "undo_session", json!({ "session": s.id })).unwrap();
    assert_eq!(text(&v), TEXT);
}

#[test]
fn a_page_with_windows_line_ends_keeps_them_alone() {
    let page = TEXT.replace('\n', "\r\n");
    let (v, k, s) = open_with(&page);
    for args in [
        json!({ "action": "add", "note": PAGE, "widget": WATER }),
        json!({ "action": "add", "note": PAGE, "widget": "clock", "under": "Today" }),
        json!({ "action": "change", "note": PAGE, "block": "Loan", "set": { "version": 1 } }),
    ] {
        run(&k, &s, args).unwrap();
        let now = text(&v);
        assert_eq!(now.matches('\n').count(), now.matches("\r\n").count());
    }
    call(&k, &s, "undo_session", json!({ "session": s.id })).unwrap();
    assert_eq!(text(&v), page);
}

#[test]
fn it_goes_under_a_heading_or_after_a_block_and_a_fence_round_it_is_fine() {
    let (v, k, s) = open_with(TEXT);
    let fenced = format!("```widget\n{WATER}\n```");
    run(
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": fenced, "under": "## today" }),
    )
    .unwrap();
    let now = text(&v);
    let at = now.find(&format!("```widget\n{WATER}\n```")).unwrap();
    assert!(
        now.find("## Today").unwrap() < at && at < now.find("## Later").unwrap(),
        "{now}"
    );

    let page = call(&k, &s, "read_page_blocks", json!({ "note": PAGE })).unwrap();
    let first = &page["blocks"][0];
    let after = json!({ "block": first["id"], "hash": first["hash"] });
    run(
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": "clock", "after": after }),
    )
    .unwrap();
    assert!(
        text(&v).contains("Some words about water.\n\n```widget\nclock\n```\n\n## Today"),
        "{}",
        text(&v)
    );

    let why = refused(
        &v,
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": "clock", "under": "Nowhere" }),
    );
    assert!(why.contains("Nowhere") && why.contains("Later"), "{why}");
}

#[test]
fn an_empty_page_and_one_that_ends_in_an_open_fence_are_both_safe() {
    let (v, k, s) = open_with("---\ntitle: Water\n---\n");
    run(
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": "clock" }),
    )
    .unwrap();
    assert!(
        text(&v).ends_with("```widget\nclock\n```\n"),
        "{}",
        text(&v)
    );

    // Text added here would be code of the block that was never closed.
    let (v, k, s) = open_with("---\ntitle: Water\n---\nWords.\n\n```js\nlet a = 1;\n");
    refused(
        &v,
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": "clock" }),
    );
}

#[test]
fn a_setting_is_changed_by_the_widgets_title_and_every_other_byte_stays() {
    let (v, k, s) = open_with(TEXT);
    let told = run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": "glasses of water", "set": { "value": 4, "goal": null } }),
    )
    .unwrap();
    assert_eq!(told["status"], "done", "{told}");
    assert_eq!(
        undated(&v),
        TEXT.replace("value:   3\ngoal: 8\n", "value:   4\n")
    );

    // A part inside, by its title or its path.
    run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": "Loan", "part": "years", "set": { "value": 6 } }),
    )
    .unwrap();
    run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": "Loan", "part": [0], "set": { "value": 2000 } }),
    )
    .unwrap();
    let now = text(&v);
    assert!(
        now.contains("Amount\n  value: 2000\n- field: Years\n  value: 6\n"),
        "{now}"
    );
    call(&k, &s, "undo_session", json!({ "session": s.id })).unwrap();
    assert_eq!(text(&v), TEXT);
}

#[test]
fn a_widget_is_written_whole_again_or_taken_out() {
    let (v, k, s) = open_with(TEXT);
    run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": "Glasses of water", "widget": "counter: Tea\nvalue: 1" }),
    )
    .unwrap();
    assert!(text(&v).contains("```widget\ncounter: Tea\nvalue: 1\n```\n\n## Later"));
    run(
        &k,
        &s,
        json!({ "action": "remove", "note": PAGE, "block": "Tea" }),
    )
    .unwrap();
    let now = text(&v);
    assert!(!now.contains("Tea") && now.contains("box: Loan"), "{now}");
    // One is left, so it needs no name.
    run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "set": { "title": "House" } }),
    )
    .unwrap();
    assert!(text(&v).contains("box: House\n"));
}

#[test]
fn a_bad_widget_writes_nothing_and_every_problem_is_told_with_its_line() {
    let (v, k, s) = open_with(TEXT);
    let why = refused(
        &v,
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": "box\n- countr: Tea\n- counter: Tea\n  vallue: 3" }),
    );
    for word in ["Line 2", "counter", "Line 4", "value", "othing was written"] {
        assert!(why.contains(word), "{word}: {why}");
    }
    for bad in [
        "",
        "   ",
        "just words",
        "```js\nalert(1)\n```",
        "```widget\nclock\n```\n\nMore words",
    ] {
        refused(
            &v,
            &k,
            &s,
            json!({ "action": "add", "note": PAGE, "widget": bad }),
        );
    }
    // What a change would break is refused; what a person wrote before is not held against it.
    let why = refused(
        &v,
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": "Loan", "part": "Years", "set": { "vallue": 3 } }),
    );
    assert!(why.contains("vallue"), "{why}");
}

#[test]
fn a_value_cannot_break_out_of_its_line_or_its_fence() {
    let (v, k, s) = open_with(TEXT);
    run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": "Glasses of water", "set": { "title": "Tea\n```\n# Out\n" } }),
    )
    .unwrap();
    assert!(!text(&v).contains("\n# Out"), "{}", text(&v));
    let page = call(&k, &s, "read_page_blocks", json!({ "note": PAGE })).unwrap();
    // Text that would close its own fence stays inside, or is refused.
    let sent = "text: a\n```\n# Out";
    let told = run(
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": sent }),
    );
    let after = call(&k, &s, "read_page_blocks", json!({ "note": PAGE })).unwrap();
    let more = usize::from(told.is_ok());
    assert_eq!(
        after["blocks"].as_array().unwrap().len(),
        page["blocks"].as_array().unwrap().len() + more
    );
}

#[test]
fn a_call_that_could_mean_two_things_is_refused_with_what_is_there() {
    let (v, k, s) = open_with(TEXT);
    let change = |more: Value| {
        let mut args = json!({ "action": "change", "note": PAGE });
        args.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        args
    };
    let two = refused(&v, &k, &s, change(json!({ "set": { "value": 1 } })));
    assert!(
        two.contains("Glasses of water") && two.contains("Loan"),
        "{two}"
    );
    let none = refused(
        &v,
        &k,
        &s,
        change(json!({ "block": "Tea", "set": { "value": 1 } })),
    );
    assert!(none.contains("Glasses of water"), "{none}");
    refused(&v, &k, &s, change(json!({ "block": "Loan" })));
    refused(
        &v,
        &k,
        &s,
        change(json!({ "block": "Loan", "set": { "title": "A" }, "widget": "clock" })),
    );
    let part = refused(
        &v,
        &k,
        &s,
        change(json!({ "block": "Loan", "part": "Rate", "set": { "value": 1 } })),
    );
    assert!(part.contains("Amount"), "{part}");
    // `part` never takes the whole widget out.
    refused(
        &v,
        &k,
        &s,
        json!({ "action": "remove", "note": PAGE, "block": "Loan", "part": "Years" }),
    );
    refused(&v, &k, &s, json!({ "action": "remove", "note": PAGE }));
    refused(&v, &k, &s, json!({ "action": "add", "widget": "clock" }));
    refused(
        &v,
        &k,
        &s,
        json!({ "action": "list", "note": PAGE, "folder": "x" }),
    );
}

#[test]
fn a_page_that_changed_between_the_two_calls_is_not_written_over() {
    let (v, k, s) = open_with(TEXT);
    let list = run(&k, &s, json!({ "action": "list", "note": PAGE })).unwrap();
    let block = list["widgets"][0]["block"].clone();
    // The person counted on, and put a widget above it: its id is another's now.
    let theirs = TEXT.replace("value:   3", "value:   7").replace(
        "Some words",
        "```widget\ncounter: Steps\nvalue: 1\n```\n\nSome words",
    );
    fs::write(v.0.join(PAGE), &theirs).unwrap();
    for args in [
        json!({ "action": "change", "note": PAGE, "block": block, "set": { "value": 4 } }),
        json!({ "action": "remove", "note": PAGE, "block": block }),
    ] {
        let why = refused(&v, &k, &s, args);
        assert!(why.contains("changed since"), "{why}");
    }
    // One that only stands elsewhere is still found.
    let loan = list["widgets"][1]["block"].clone();
    run(
        &k,
        &s,
        json!({ "action": "change", "note": PAGE, "block": loan, "set": { "title": "House" } }),
    )
    .unwrap();
    assert_eq!(undated(&v), theirs.replace("box: Loan", "box: House"));
}

#[test]
fn a_locked_page_is_refused() {
    let (v, k, s) = open_with(TEXT);
    k.set_meta(&Actor::Human, PAGE, "locked", Some("true"), Instant::now())
        .unwrap();
    for args in [
        json!({ "action": "add", "note": PAGE, "widget": "clock" }),
        json!({ "action": "change", "note": PAGE, "block": "Loan", "set": { "title": "A" } }),
        json!({ "action": "remove", "note": PAGE, "block": "Loan" }),
    ] {
        let why = refused(&v, &k, &s, args);
        assert!(why.to_lowercase().contains("locked"), "{why}");
    }
    run(&k, &s, json!({ "action": "list", "note": PAGE })).unwrap();
}

#[test]
fn a_batch_makes_several_changes_to_one_page() {
    let (v, k, s) = open_with(TEXT);
    let count = commits(&k);
    let told = call(
        &k,
        &s,
        "batch",
        json!({ "ops": [
            { "tool": "widget", "args": { "action": "change", "note": PAGE, "block": "Glasses of water", "set": { "value": 4 } } },
            { "tool": "widget", "args": { "action": "change", "note": PAGE, "block": "Loan", "part": "Amount", "set": { "value": 2 } } },
            { "tool": "widget", "args": { "action": "change", "note": PAGE, "block": "Loan", "part": "Years", "set": { "value": 9 } } },
            { "tool": "widget", "args": { "action": "add", "note": PAGE, "widget": "clock: One" } },
            { "tool": "widget", "args": { "action": "add", "note": PAGE, "widget": "clock: Two" } },
        ] }),
    )
    .unwrap();
    assert_eq!(told["status"], "done", "{told}");
    assert_eq!(commits(&k), count + 1);
    let now = text(&v);
    assert!(now.contains("value:   4"), "{now}");
    assert!(
        now.contains("Amount\n  value: 2\n- field: Years\n  value: 9\n"),
        "{now}"
    );
    assert!(now.find("clock: One").unwrap() < now.find("clock: Two").unwrap());
    call(&k, &s, "undo_session", json!({ "session": s.id })).unwrap();
    assert_eq!(text(&v), TEXT);

    // One bad widget, and none is made.
    let why = call(
        &k,
        &s,
        "batch",
        json!({ "ops": [
            { "tool": "widget", "args": { "action": "add", "note": PAGE, "widget": "clock" } },
            { "tool": "widget", "args": { "action": "add", "note": PAGE, "widget": "clokc" } },
        ] }),
    )
    .unwrap_err();
    assert!(why.contains("Change 2 of 2 (widget)"), "{why}");
    assert_eq!(text(&v), TEXT);
    let why = call(
        &k,
        &s,
        "batch",
        json!({ "ops": [{ "tool": "widget", "args": { "action": "list", "note": PAGE } }] }),
    )
    .unwrap_err();
    assert!(why.contains("list"), "{why}");
}

#[test]
fn a_chat_that_previews_its_changes_sees_its_own_widgets_and_the_vault_does_not() {
    let (v, k, s) = open_with(TEXT);
    let set = Mutex::new(k.begin_changes(&s, Instant::now()));
    let staged = |args: Value| call_in(&k, &s, Writes::Staged(&set), "widget", args);
    let told = staged(json!({ "action": "add", "note": PAGE, "widget": "clock: Mine" })).unwrap();
    assert_eq!(told["status"], "staged", "{told}");
    let list = staged(json!({ "action": "list", "note": PAGE })).unwrap();
    assert_eq!(list["widgets"].as_array().unwrap().len(), 3, "{list}");
    staged(
        json!({ "action": "change", "note": PAGE, "block": "Mine", "set": { "seconds": true } }),
    )
    .unwrap();
    staged(json!({ "action": "change", "note": PAGE, "block": "Glasses of water", "set": { "value": 5 } }))
        .unwrap();
    assert_eq!(text(&v), TEXT);
    let held = set.lock().unwrap().clone();
    k.apply_changes(&held, "Ada", Instant::now()).unwrap();
    let now = text(&v);
    assert!(now.contains("clock: Mine\nseconds: yes\n"), "{now}");
    assert!(now.contains("value:   5"), "{now}");
}

#[test]
fn on_review_every_change_waits_and_list_still_answers() {
    let (v, k, s) = open_with(TEXT);
    let policy = AgentPolicy {
        mode: AgentMode::Review,
        ..AgentPolicy::default()
    };
    k.set_agent_policy(&Actor::Human, policy, Instant::now())
        .unwrap();
    let told = run(
        &k,
        &s,
        json!({ "action": "add", "note": PAGE, "widget": "clock" }),
    )
    .unwrap();
    assert_eq!(told["status"], "pending_review", "{told}");
    assert_eq!(text(&v), TEXT);
    let list = run(&k, &s, json!({ "action": "list", "note": PAGE })).unwrap();
    assert_eq!(list["widgets"].as_array().unwrap().len(), 2);
}
