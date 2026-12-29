//! Living animations over MCP: the program goes to the app through the vault's mailbox, the window runs it once, and only
//! one that runs is kept, in the vault's assets and on the slide in one change. A stand-in thread plays the app.

mod common;

use std::fs;
use std::sync::{Arc, Mutex};

use common::{TempDir, deck_of_eight, vault};
use kasten_core::agent::Session;
use kasten_core::animation;
use kasten_core::bridge::{AnimationPayload, Call, Handler, Request, Server, serve};
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{Writes, call, call_full};
use serde_json::{Value, json};

const PNG_HEAD: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

type Seen = Arc<Mutex<Vec<(Call, AnimationPayload, bool)>>>;

/// The window: a program with the word `broken` does not run, any other has two steps.
fn app(k: &Kasten) -> (Server, Seen) {
    let seen: Seen = Arc::default();
    let (kept, reading) = (
        Arc::clone(&seen),
        kasten_mcp::bridge::mailbox_of(k).unwrap(),
    );
    let handler: Handler = Arc::new(move |request: Request, call: Call| {
        let bytes = reading.take_payload(&request.id).unwrap_or_default();
        let payload: AnimationPayload =
            serde_json::from_slice(&bytes).map_err(|_| "nothing came".to_owned())?;
        let file = animation::read(&payload.text).map_err(|e| e.to_string())?;
        let answer = if file.code.contains("broken") {
            json!({ "ok": false, "words": "It does not run. broken is not defined\n  line 1: broken();" })
        } else {
            json!({
                "ok": true,
                "words": "It runs. It lasts 3.0 seconds.",
                "still": "<circle cx=\"480\" cy=\"270\" r=\"60\"/><script>no()</script>",
                "settings": {
                    "still": { "of": animation::drawn_from(&file.code, &file.settings), "step": 1, "time": 1.0 },
                    "steps": [{ "name": "Hold", "at": 0, "seconds": 1 }, { "name": "Fall", "at": 1, "seconds": 2 }],
                    "description": "A ball falls.",
                    "title": "Not the window's to say",
                },
                "sheet_png_base64": slides_core::agent::base64_encode(&PNG_HEAD),
            })
        };
        kept.lock()
            .unwrap()
            .push((call, payload, request.session.is_some()));
        Ok(answer)
    });
    let mailbox = kasten_mcp::bridge::mailbox(k.root()).unwrap();
    (serve(mailbox, "1.2.4", handler).unwrap(), seen)
}

struct Kit {
    v: TempDir,
    k: Kasten,
    s: Session,
    deck: String,
    slide: String,
}

fn open() -> Kit {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    k.start_history().unwrap();
    let s = Session::start("claude-code", Instant::now());
    let (deck, ids) = deck_of_eight(&k, &s);
    fs::create_dir_all(k.root().join("assets")).unwrap();
    fs::write(k.root().join("assets/sales.csv"), "month,total\nMar,7\n").unwrap();
    Kit {
        v,
        k,
        s,
        deck,
        slide: ids[1].clone(),
    }
}

impl Kit {
    fn args(&self, code: &str) -> Value {
        json!({ "action": "make", "deck": self.deck, "slide": self.slide, "code": code, "title": "Falling ball",
            "on_slide": { "box": { "x": 100, "y": 200, "w": 400, "h": 300 } },
            "inputs": [{ "name": "sales", "kind": "table", "asset": "assets/sales.csv" }] })
    }
    fn text(&self) -> String {
        fs::read_to_string(self.v.0.join(&self.deck)).unwrap()
    }
    fn assets(&self) -> Vec<String> {
        let mut all: Vec<String> = fs::read_dir(self.v.0.join("assets"))
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        all.sort();
        all
    }
}

#[test]
fn one_that_runs_is_kept_with_its_still_and_steps_and_one_undo_takes_all_back() {
    let kit = open();
    let (text, assets) = (kit.text(), kit.assets());
    let (_app, seen) = app(&kit.k);
    // The deck itself was another session's work.
    let mine = Session::start("claude-code", Instant::now());
    let mut sized = kit.args("play(create(circle()));");
    sized["on_slide"]["width"] = json!(640);
    sized["on_slide"]["height"] = json!(480);
    let out = call_full(&kit.k, &mine, Writes::Direct, None, "animation", sized).unwrap();
    assert_eq!(out.value["status"], "done", "{}", out.value);
    assert_eq!(out.images[0].bytes, PNG_HEAD);
    let told = &out.value["result"]["animation"];
    let file = told["file"].as_str().unwrap();
    assert!(
        file.starts_with("assets/falling-ball") && file.ends_with(".animation.svg"),
        "{file}"
    );
    assert!(told["check"].as_str().unwrap().starts_with("It runs"));

    let seen = seen.lock().unwrap();
    let (asked, payload, by_agent) = &seen[0];
    assert!(*by_agent);
    assert_eq!(
        *asked,
        Call::CheckAnimation {
            place: Some(kit.deck.clone())
        }
    );
    assert_eq!(payload.inputs[0].text, "month,total\nMar,7\n");

    let kept = kit.k.animation(file).unwrap();
    let read = animation::read(&kept.text).unwrap();
    assert_eq!(
        (read.title(), read.description()),
        ("Falling ball", Some("A ball falls."))
    );
    assert!(read.is_drawn() && read.steps().len() == 2);
    assert!(!kept.text.contains("no()"), "the still is only a picture");
    let slide = call(
        &kit.k,
        &mine,
        "get_slide",
        json!({ "deck": kit.deck, "slide": kit.slide }),
    )
    .unwrap();
    let it = &slide["animations"][0];
    assert_eq!(
        (&it["file"], &it["steps"][1]["name"]),
        (&json!(file), &json!("Fall")),
        "{slide}"
    );
    assert!(kit.text().contains("\"steps\""));
    assert_eq!(
        (read.width, read.height),
        (640, 480),
        "the size that was asked for"
    );

    let undone = kit.k.undo_session(&mine.id, Instant::now()).unwrap();
    assert_eq!((undone.reverted.len(), undone.conflict), (1, None));
    assert_eq!(kit.text(), text);
    assert_eq!(kit.assets(), assets);
}

#[test]
fn what_does_not_run_or_may_not_be_read_leaves_the_vault_as_it_was() {
    let kit = open();
    let (text, assets) = (kit.text(), kit.assets());
    let ask = |args: Value| call(&kit.k, &kit.s, "animation", args).unwrap_err();
    // The app is closed.
    let why = ask(kit.args("x();"));
    assert!(why.contains("open KastenFlow"), "{why}");
    let (_app, seen) = app(&kit.k);
    let why = ask(kit.args("broken();"));
    assert!(
        why.contains("not placed") && why.contains("line 1"),
        "{why}"
    );
    assert_eq!(seen.lock().unwrap().len(), 1);
    for asset in [
        "library/welcome-to-kasten.md",
        "../outside.csv",
        "assets/../.kasten/config.json",
        "assets/none.csv",
    ] {
        let mut args = kit.args("x();");
        args["inputs"][0]["asset"] = json!(asset);
        ask(args);
    }
    let mut args = kit.args("x();");
    args["on_slide"]["steps"] = json!([5]);
    ask(args);
    assert_eq!(
        seen.lock().unwrap().len(),
        2,
        "only what may be read is sent"
    );
    // Added as a picture, its program would never have been run.
    let svg = animation::write(&animation::NewAnimation {
        settings: serde_json::Map::from_iter([("title".to_owned(), json!("A circle"))]),
        code: "x();".to_owned(),
        still: None,
    })
    .unwrap();
    let data = slides_core::agent::base64_encode(svg.as_bytes());
    let why = call(
        &kit.k,
        &kit.s,
        "add_asset",
        json!({ "name": "a.animation.svg", "base64": data }),
    )
    .unwrap_err();
    assert!(why.contains("`animation`"), "{why}");
    assert_eq!(kit.text(), text);
    assert_eq!(kit.assets(), assets);
}

#[test]
fn one_on_a_slide_is_changed_by_its_id_and_what_does_not_belong_there_is_refused() {
    let kit = open();
    let (_app, seen) = app(&kit.k);
    let run = |args: Value| call(&kit.k, &kit.s, "animation", args);
    let mut free = kit.args("x();");
    free.as_object_mut().unwrap().remove("on_slide");
    let made = run(free).unwrap();
    let id = made["result"]["result"]["element"].as_str().unwrap();
    let on = |more: Value| {
        let mut args = json!({ "action": "change", "deck": kit.deck, "slide": kit.slide });
        args.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        args
    };
    let ran = seen.lock().unwrap().len();
    let changed = run(on(json!({ "on_slide": { "id": id, "start": "click" } }))).unwrap();
    assert_eq!(
        changed["result"]["animation"]["onTheSlide"]["start"], "click",
        "{changed}"
    );
    assert_eq!(seen.lock().unwrap().len(), ran, "nothing to run again");
    run(on(json!({ "on_slide": { "id": id }, "code": "y();" }))).unwrap();
    assert_eq!(seen.lock().unwrap().len(), ran + 1);
    let text = kit.text();
    for (args, says) in [
        (json!({ "code": "z();" }), "`id`"),
        (
            json!({ "on_slide": { "id": id, "colour": "red" } }),
            "unknown field `colour`",
        ),
        (
            json!({ "on_slide": { "id": id }, "edits": [{ "old": "y", "new": "z" }] }),
            "`edits`",
        ),
        (
            json!({ "on_slide": { "id": id }, "page": "library/welcome-to-kasten.md" }),
            "not both",
        ),
    ] {
        let why = run(on(args)).unwrap_err();
        assert!(why.contains(says), "{why}");
    }
    assert_eq!(kit.text(), text);
}

#[test]
fn in_review_mode_the_change_waits_for_the_person() {
    let kit = open();
    let text = kit.text();
    let mut config = kit.k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(AgentMode::Review),
        ..AgentsConfig::default()
    });
    kit.k.set_config(config).unwrap();
    let (_app, _) = app(&kit.k);
    let out = call(&kit.k, &kit.s, "animation", kit.args("x();")).unwrap();
    assert_eq!(out["status"], "pending_review", "{out}");
    assert_eq!(kit.text(), text);
}

#[test]
fn in_a_chat_that_previews_its_changes_nothing_is_written() {
    let kit = open();
    let (text, assets) = (kit.text(), kit.assets());
    let (_app, _) = app(&kit.k);
    let set = Mutex::new(kit.k.begin_changes(&kit.s, Instant::now()));
    let run = |tool: &str, args: Value| {
        call_full(&kit.k, &kit.s, Writes::Staged(&set), None, tool, args)
            .unwrap()
            .value
    };
    run("animation", kit.args("x();"));
    let slide = run("get_slide", json!({ "deck": kit.deck, "slide": kit.slide }));
    assert_eq!(slide["animations"][0]["title"], "Falling ball", "{slide}");
    assert_eq!(kit.text(), text);
    assert_eq!(kit.assets(), assets);
}
