//! What the app runs for an agent that asks to look at an animation, and what it believes of the window's answer.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use kasten_core::agent::Session;
use kasten_core::animation::{self, NewAnimation};
use kasten_core::bridge::{Call, Request};
use kasten_core::latex::LatexDoc;
use kasten_core::{Instant, Kasten};
use serde_json::{Value, json};

use super::animation::{CHECK_EVENT, SCOPE, handle};
use super::generator_tests::png;
use super::side::Side;
use super::window::Failed;
use crate::plugins::latex::service::Outcome;

/// A window that answers with `says` and keeps what it was asked; `known` and `sent` are the hashes of programs a
/// person started and an agent wrote here.
struct Window {
    known: Option<String>,
    sent: Option<String>,
    says: Value,
    asked: Mutex<Vec<Value>>,
}

const CODE: &str = "play(create(circle()));";

fn file() -> String {
    animation::write(&NewAnimation {
        settings: json!({ "title": "T" }).as_object().unwrap().clone(),
        code: CODE.into(),
        still: None,
    })
    .unwrap()
}

impl Side for Window {
    fn kasten(&self) -> Result<Arc<Kasten>, String> {
        Err("no vault".to_owned())
    }
    fn latex_on(&self) -> Result<(), String> {
        Ok(())
    }
    fn diagrams_on(&self) -> Result<(), String> {
        Ok(())
    }
    fn build(&self, _doc: &LatexDoc, _wait: Duration) -> Result<Outcome, String> {
        Err("no engine".to_owned())
    }
    fn draw_png(&self, _svg: &str, _background: &str, _wait: Duration) -> Result<String, Failed> {
        unreachable!("the still is drawn by the same event")
    }
    fn payload(&self, _id: &str) -> Result<Vec<u8>, String> {
        Ok(file().into_bytes())
    }
    fn ask_generator(&self, event: &str, job: Value, _wait: Duration) -> Result<String, Failed> {
        assert_eq!(event, CHECK_EVENT);
        self.asked.lock().unwrap().push(job);
        Ok(self.says.to_string())
    }
    fn generator_allowed(&self, deck: &str, hash: &str) -> bool {
        deck == SCOPE && self.known.as_deref() == Some(hash)
    }
    fn agent_wrote(&self, hash: &str) -> bool {
        self.sent.as_deref() == Some(hash)
    }
    fn share_selection(&self, _now: u64) -> Result<(), String> {
        Ok(())
    }
    fn selection_published_since(&self, _since: u64) -> bool {
        false
    }
}

fn window(says: Value) -> Window {
    Window {
        known: None,
        sent: None,
        says,
        asked: Mutex::default(),
    }
}

fn request(session: bool) -> Request {
    let session = session.then(|| Session::start("claude-code", Instant::now()));
    serde_json::from_value(json!({
        "id": "a".repeat(32),
        "kind": "animation_check",
        "params": {},
        "session": session,
        "created": 1,
    }))
    .unwrap()
}

fn check(from: Option<String>) -> Call {
    Call::AnimationCheck {
        from,
        step: Some(1),
        time_ms: Some(1500),
    }
}

#[test]
fn a_strangers_program_is_not_run_and_a_known_one_is() {
    let hash = animation::code_hash(CODE);
    let mut w =
        window(json!({ "png_base64": png(16, 9), "still": "<g/>", "settings": {}, "error": null }));
    let run = |w: &Window, from: Option<String>| {
        let told = handle(w, &request(true), &check(from)).unwrap();
        let asked = w.asked.lock().unwrap().pop().unwrap();
        assert_eq!(asked["run"], told["known"]);
        assert_eq!(asked["time"], 1.5);
        told
    };
    // From elsewhere: the still, and nothing the window may have said of a run.
    let told = run(&w, Some(hash.clone()));
    assert_eq!(told["known"], false);
    assert!(told["png_base64"].is_string() && told.get("still").is_none());
    // The agent sent all of it.
    assert_eq!(run(&w, None)["known"], true);
    // A person started it, or an agent of this computer wrote it.
    w.known = Some(hash.clone());
    assert_eq!(run(&w, Some(hash.clone()))["still"], "<g/>");
    (w.known, w.sent) = (None, Some(hash.clone()));
    assert_eq!(run(&w, Some(hash))["known"], true);
    // Another program is not known by that.
    assert_eq!(run(&w, Some("0".repeat(64)))["known"], false);
}

#[test]
fn nothing_is_run_for_a_request_that_is_nobodys() {
    let w = window(json!({}));
    assert!(handle(&w, &request(false), &check(None)).is_err());
    assert!(w.asked.lock().unwrap().is_empty());
}

#[test]
fn the_answer_is_checked_before_it_is_told() {
    let told = handle(
        &window(json!({
            "error": { "message": "x".repeat(5000), "line": 3, "other": { "deep": 1 } },
            "warnings": [{ "message": "Too small", "line": null }, "odd"],
            "settings": { "steps": [], "title": "Mine", "still": { "of": "a" } },
            "still": "<g/>",
        })),
        &request(true),
        &check(None),
    )
    .unwrap();
    assert_eq!(told["error"]["message"].as_str().unwrap().len(), 600);
    assert_eq!(told["error"]["line"], 3);
    assert!(told["error"].get("other").is_none());
    assert_eq!(told["warnings"], json!([{ "message": "Too small" }]));
    assert!(told["settings"].get("title").is_none());
    let bad = window(json!({ "png_base64": "aGVsbG8gaGVsbG8gaGVsbG8gaGVsbG8gaGVsbG8=" }));
    assert!(handle(&bad, &request(true), &check(None)).is_err());
}
