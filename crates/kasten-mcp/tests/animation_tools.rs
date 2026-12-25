//! The `animation` tool: one call makes an animation and places it, checked by the app first (a stand-in that serves
//! the vault's mailbox); small edits, looking, help; and the list of what agents of this computer wrote, which alone
//! lets the app draw a program nobody has started.

mod common;

use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex, Once};

use common::{TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::animation::{self, AnimationEdit, NewAnimation};
use kasten_core::bridge::{Call, Handler, Server, serve};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use kasten_mcp::sent;
use kasten_mcp::tools::{Called, Writes, call_full};
use serde_json::{Value, json};

const PNG64: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FILE: &str = "assets/search.animation.svg";
const PAGE: &str = "library/welcome-to-kasten.md";
const CODE: &str = "const c = circle();\nplay(create(c));\n";

fn open() -> (TempDir, Kasten, Session) {
    static LIST: Once = Once::new();
    LIST.call_once(|| {
        let id = kasten_core::ulid_at(Instant::now().millis);
        sent::keep_in(std::env::temp_dir().join(format!("kasten-mcp-sent-{id}")));
    });
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    k.start_history().unwrap();
    (v, k, Session::start("claude-code", Instant::now()))
}

fn run(k: &Kasten, s: &Session, args: Value) -> Result<Called, String> {
    call_full(k, s, Writes::Direct, None, "animation", args)
}

fn make(k: &Kasten, s: &Session, more: Value) -> Result<Called, String> {
    let mut args = json!({ "action": "make", "title": "Search", "code": CODE });
    args.as_object_mut()
        .unwrap()
        .extend(more.as_object().unwrap().clone());
    run(k, s, args)
}

type Seen = Arc<Mutex<Vec<(Option<String>, Option<u32>, Option<u32>, String)>>>;

/// An app that runs a program it is allowed to (all of the agent's, or one on the list) and draws it.
fn app(root: &Path, seen: &Seen) -> Server {
    let (seen, at) = (Arc::clone(seen), root.to_owned());
    let mailbox = kasten_mcp::bridge::mailbox(root).unwrap();
    let handler: Handler = Arc::new(move |request, call| {
        let Call::LookAtAnimation {
            from,
            step,
            time_ms,
        } = call
        else {
            return Err("not asked in this test".to_owned());
        };
        assert!(request.session.is_some());
        let bytes = kasten_mcp::bridge::mailbox(&at)
            .unwrap()
            .take_payload(&request.id)
            .unwrap();
        let text = String::from_utf8(bytes).unwrap();
        let known = from.as_ref().is_none_or(|h| sent::wrote_here(&at, h));
        seen.lock()
            .unwrap()
            .push((from, step, time_ms, text.clone()));
        if !known {
            return Ok(json!({ "known": false, "png_base64": PNG64 }));
        }
        let file = animation::read(&text).unwrap();
        if file.code.contains("oops") {
            return Ok(json!({
                "known": true,
                "error": { "message": "oops is not defined", "line": 3, "code": "oops();" },
                "warnings": [], "steps": [],
            }));
        }
        let of = animation::drawn_from(&file.code, &file.settings);
        Ok(json!({
            "known": true, "error": null,
            "warnings": [{ "message": "Words are small", "line": 1 }],
            "steps": [{ "name": "One", "seconds": 2 }],
            "seconds": 2,
            "png_base64": PNG64,
            "still": "<circle r=\"9\"/>",
            "settings": { "still": { "of": of, "step": 0, "time": 2 }, "steps": [{ "name": "One", "at": 0, "seconds": 2 }], "description": "A circle" },
        }))
    });
    serve(mailbox, "1.2.2", handler).unwrap()
}

fn text(v: &TempDir, path: &str) -> String {
    fs::read_to_string(v.0.join(path)).unwrap()
}

#[test]
fn one_call_makes_it_checked_drawn_and_placed_and_one_undo_takes_it_back() {
    let (v, k, s) = open();
    let page = text(&v, PAGE);
    let seen = Seen::default();
    let _app = app(&v.0, &seen);
    let made = make(&k, &s, json!({ "page": PAGE })).unwrap();
    assert_eq!(made.value["result"]["path"], FILE);
    assert_eq!(made.value["result"]["in"], PAGE);
    assert_eq!(made.value["drawn"], true);
    assert_eq!(made.value["warnings"][0]["line"], 1);
    assert_eq!(made.value["steps"][0]["name"], "One");
    assert_eq!(made.images.len(), 1);
    assert_eq!(seen.lock().unwrap()[0].0, None, "all of it is the agent's");
    let file = animation::read(&text(&v, FILE)).unwrap();
    assert!(file.is_drawn() && text(&v, FILE).contains("<circle r=\"9\"/>"));
    assert_eq!(file.settings["description"], "A circle");
    assert!(text(&v, PAGE).contains(&format!("![Search](../{FILE})")));
    assert!(sent::to_draw(&k).is_empty());

    k.undo_session(&s.id, Instant::now()).unwrap();
    assert!(!v.0.join(FILE).exists() && !text(&v, PAGE).contains(FILE));
    assert_eq!(text(&v, PAGE).lines().last(), page.lines().last());
}

#[test]
fn on_a_slide_a_place_that_is_not_there_leaves_nothing() {
    let (v, k, s) = open();
    let deck = "library/tool-use-in-language-models.deck";
    let before = text(&v, deck);
    assert!(make(&k, &s, json!({ "deck": deck, "slide": "999" })).is_err());
    let why = make(&k, &s, json!({ "deck": deck })).err().unwrap();
    assert!(why.contains("`slide`"), "{why}");
    // The app is closed, so its program cannot be run, and one that was not run is not placed.
    let why = make(&k, &s, json!({ "deck": deck, "slide": "1" }))
        .err()
        .unwrap();
    assert!(why.contains("open KastenFlow"), "{why}");
    assert!(!v.0.join(FILE).exists());
    assert_eq!(text(&v, deck), before);
}

#[test]
fn with_the_app_closed_it_is_written_and_waits_to_be_drawn() {
    let (v, k, s) = open();
    let made = make(&k, &s, json!({})).unwrap();
    assert_eq!(made.value["drawn"], false);
    assert!(
        made.value["check"]
            .as_str()
            .unwrap()
            .contains("The app is closed")
    );
    assert!(made.images.is_empty());
    assert!(text(&v, FILE).contains("Not drawn yet"));
    assert_eq!(sent::to_draw(&k), [FILE]);
    // Drawn once, it is not told again.
    let of = {
        let file = animation::read(&text(&v, FILE)).unwrap();
        animation::drawn_from(&file.code, &file.settings)
    };
    let drawing = AnimationEdit {
        still: Some("<g/>".into()),
        settings: Some(
            json!({ "still": { "of": of, "step": 0, "time": 0 } })
                .as_object()
                .unwrap()
                .clone(),
        ),
        ..AnimationEdit::default()
    };
    k.edit_animation(&Actor::Human, FILE, &drawing, None, Instant::now())
        .unwrap();
    assert!(sent::to_draw(&k).is_empty());
}

#[test]
fn only_what_an_agent_of_this_computer_wrote_is_run() {
    let (v, k, s) = open();
    // A file that came from elsewhere, not drawn.
    let foreign = animation::write(&NewAnimation {
        settings: json!({ "title": "Theirs" }).as_object().unwrap().clone(),
        code: "theirs();".into(),
        still: None,
    })
    .unwrap();
    fs::create_dir_all(v.0.join("assets")).unwrap();
    fs::write(v.0.join("assets/theirs.animation.svg"), foreign).unwrap();
    // One an agent wrote, and whose code changed since.
    make(&k, &s, json!({})).unwrap();
    let other = AnimationEdit {
        code: Some("else();".into()),
        ..AnimationEdit::default()
    };
    k.edit_animation(&Actor::Human, FILE, &other, None, Instant::now())
        .unwrap();
    assert!(sent::to_draw(&k).is_empty());

    let seen = Seen::default();
    let _app = app(&v.0, &seen);
    let path = "assets/theirs.animation.svg";
    let looked = run(&k, &s, json!({ "action": "look", "path": path })).unwrap();
    assert!(
        looked.value["check"]
            .as_str()
            .unwrap()
            .contains("press Play")
    );
    assert_eq!(looked.value["code"], "theirs();");
    assert_eq!(looked.images.len(), 1, "the still");
    // A small change to it does not make it the agent's.
    let edits = json!([{ "old": "theirs", "new": "ours" }]);
    let changed = run(
        &k,
        &s,
        json!({ "action": "change", "path": path, "edits": edits }),
    )
    .unwrap();
    assert_eq!(changed.value["drawn"], false);
    assert!(sent::to_draw(&k).is_empty());
    assert!(!sent::wrote_here(&v.0, &animation::code_hash("ours();")));
}

#[test]
fn a_change_is_made_exactly_or_not_at_all() {
    let (v, k, s) = open();
    let seen = Seen::default();
    let _app = app(&v.0, &seen);
    make(&k, &s, json!({})).unwrap();
    let before = text(&v, FILE);
    let change = |more: Value| {
        let mut args = json!({ "action": "change", "path": FILE });
        args.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        run(&k, &s, args)
    };
    for bad in [
        json!({ "edits": [{ "old": "circle", "new": "rect" }, { "old": "nowhere", "new": "" }] }),
        json!({ "edits": [{ "old": "c", "new": "d" }] }),
        json!({ "code": "wait(1);" }),
        json!({ "code": "wait(1);", "base": "0000000000000000" }),
        json!({}),
    ] {
        assert!(change(bad).is_err());
        assert_eq!(text(&v, FILE), before);
    }
    let ok = change(json!({ "edits": [{ "old": "circle()", "new": "rect()" }] })).unwrap();
    assert_eq!(ok.value["drawn"], true);
    let looked = run(
        &k,
        &s,
        json!({ "action": "look", "path": FILE, "step": 1, "time": 0.5 }),
    )
    .unwrap();
    assert!(looked.value["code"].as_str().unwrap().contains("rect()"));
    assert_eq!(looked.value["hash"], ok.value["result"]["hash"]);
    let last = seen.lock().unwrap().last().unwrap().clone();
    assert_eq!((last.1, last.2), (Some(0), Some(500)));

    // A mistake is told with its line, and the file is written with the picture it had.
    let hash = looked.value["hash"].clone();
    let wrong = change(json!({ "code": "oops();", "base": hash })).unwrap();
    assert_eq!(wrong.value["error"]["line"], 3);
    assert_eq!(wrong.value["drawn"], false);
    assert!(text(&v, FILE).contains("<circle r=\"9\"/>"));
    assert!(
        sent::to_draw(&k).is_empty(),
        "it is not run again by itself"
    );
}

#[test]
fn help_is_short_and_has_examples() {
    let (_v, k, s) = open();
    let help = run(&k, &s, json!({ "action": "help" })).unwrap().value;
    assert!(help["help"].as_str().unwrap().contains("play("));
    let one = run(&k, &s, json!({ "action": "help", "example": "sorting" })).unwrap();
    assert!(one.value["code"].as_str().unwrap().contains("step("));
}

fn batch(k: &Kasten, s: &Session, ops: Value) -> Result<Called, String> {
    call_full(k, s, Writes::Direct, None, "batch", json!({ "ops": ops }))
}

fn made(title: &str, code: &str) -> Value {
    json!({ "tool": "animation", "args": { "action": "make", "title": title, "code": code } })
}

fn page_with(markdown: &str) -> Value {
    json!({ "tool": "create_note", "args": { "type": "page", "title": "How search works", "body": markdown } })
}

#[test]
fn a_batch_makes_a_page_with_its_animation_and_one_undo_takes_both_back() {
    let (v, k, s) = open();
    let seen = Seen::default();
    let _app = app(&v.0, &seen);
    let before = k.log(None, 1000).unwrap().len();
    let told = batch(
        &k,
        &s,
        json!([
            made("Search", CODE),
            page_with("Look at it:\n\n![A circle](animation:Search)\n"),
        ]),
    )
    .unwrap();
    assert_eq!(told.value["status"], "done", "{}", told.value);
    assert_eq!(told.images.len(), 1);
    let said = &told.value["animations"][0];
    assert_eq!((&said["change"], &said["drawn"]), (&json!(1), &json!(true)));
    assert_eq!(said["warnings"][0]["line"], 1);
    let page = told.value["result"]["results"][1]["path"].as_str().unwrap();
    assert!(text(&v, page).contains(&format!("![A circle](/{FILE})")));
    assert!(animation::read(&text(&v, FILE)).unwrap().is_drawn());
    assert_eq!(k.log(None, 1000).unwrap().len(), before + 1, "one change");
    assert_eq!(k.asset_usage(FILE).unwrap().notes.len(), 1);

    k.undo_session(&s.id, Instant::now()).unwrap();
    assert!(!v.0.join(FILE).exists() && !v.0.join(page).exists());
}

#[test]
fn a_batch_that_cannot_be_made_runs_no_program_and_leaves_nothing() {
    let (v, k, s) = open();
    let seen = Seen::default();
    let _app = app(&v.0, &seen);
    let show = page_with("![A](animation:Search)");
    for (ops, says) in [
        (
            json!([show, made("Search", CODE)]),
            "Put the change that makes it first",
        ),
        (json!([made("Other", CODE), show]), "“Search”"),
        (
            json!([made("Search", CODE), made("search", CODE)]),
            "same title",
        ),
        (
            json!([made("Search", CODE), { "tool": "trash_note", "args": {} }]),
            "cannot be part of a batch",
        ),
        (
            json!([{ "tool": "animation", "args": { "action": "look", "path": FILE } }]),
            "a call of its own",
        ),
        (
            json!([{ "tool": "animation", "args": { "action": "make", "title": "A", "code": "x();", "deck": "a", "slide": "1" } }]),
            "a call of its own",
        ),
        (
            json!(
                (0..6)
                    .map(|n| made(&format!("A {n}"), CODE))
                    .collect::<Vec<_>>()
            ),
            "at most 5",
        ),
    ] {
        let why = batch(&k, &s, ops).err().unwrap();
        assert!(why.contains(says), "{why}");
        assert!(why.contains("Nothing in the batch was changed"), "{why}");
    }
    assert!(seen.lock().unwrap().is_empty(), "no program was run");
    // A failure half way takes the picture back too.
    k.fail_batch_after(1);
    assert!(batch(&k, &s, json!([made("Search", CODE), show])).is_err());
    assert!(!v.0.join(FILE).exists());
}

#[test]
fn a_batch_with_the_app_closed_or_changes_held_back_still_shows_its_animation() {
    let (v, k, s) = open();
    let set = Mutex::new(k.begin_changes(&s, Instant::now()));
    let ops = json!({ "ops": [made("Search", CODE), page_with("![A](animation:Search)")] });
    let held = call_full(&k, &s, Writes::Staged(&set), None, "batch", ops.clone()).unwrap();
    assert_eq!(held.value["status"], "staged", "{}", held.value);
    assert!(!v.0.join(FILE).exists());

    let told = call_full(&k, &s, Writes::Direct, None, "batch", ops).unwrap();
    assert_eq!(told.value["animations"][0]["drawn"], false);
    assert!(text(&v, FILE).contains("Not drawn yet"));
    assert_eq!(sent::to_draw(&k), [FILE]);
}
