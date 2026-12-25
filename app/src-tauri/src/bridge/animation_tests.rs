//! The app's side of checking an animation: who must allow its program first, what the window is asked,
//! and what is believed of its answer.

use kasten_core::Instant;
use kasten_core::agent::Session;
use kasten_core::animation::{self, NewAnimation};
use kasten_core::bridge::{Call, MAX_ANIMATION_STILL, Request};
use serde_json::{Value, json};

use super::animation::{CHECK_EVENT, handle};
use super::generator::ASK_EVENT;
use super::generator_tests::{Window, png, said, window};

fn call() -> Call {
    Call::CheckAnimation {
        place: Some("library/talk.deck".to_owned()),
    }
}

fn answer() -> Value {
    json!({
        "ok": true,
        "words": "It runs.",
        "still": "<g/>",
        "settings": {
            "still": { "of": "a1", "step": 0, "time": 1.5, "more": 1 },
            "steps": [{ "name": "Fall", "at": 0, "seconds": 2, "auto": true }, { "name": "no numbers" }],
            "description": "A ball falls.",
            "title": "Not for the window to say",
        },
        "sheet_png_base64": png(40, 30),
    })
}

fn with(allowed: bool, permission: &str, run: &Value) -> Window {
    let text = animation::write(&NewAnimation {
        settings: json!({ "title": "Falling ball" })
            .as_object()
            .unwrap()
            .clone(),
        code: "play(create(circle()));".to_owned(),
        still: None,
    })
    .unwrap();
    let mut it = window(allowed, Ok(permission.to_owned()), Ok(run.to_string()));
    it.payload = Some(
        json!({ "text": text, "inputs": [] })
            .to_string()
            .into_bytes(),
    );
    it
}

fn ask(side: &Window, by_agent: bool) -> Result<Value, String> {
    let session = Session::start("claude-code", Instant::now());
    let request = Request::new("a".repeat(32), &call(), by_agent.then_some(&session), 0);
    handle(side, &request, &call())
}

fn events(side: &Window) -> Vec<String> {
    let asked = side.asked.lock().unwrap();
    asked.iter().map(|(event, _, _)| event.clone()).collect()
}

#[test]
fn a_program_an_agent_wrote_waits_for_the_person() {
    let no = with(false, "deny", &answer());
    assert!(ask(&no, true).unwrap_err().contains("did not allow"));
    assert_eq!(events(&no), [ASK_EVENT], "it was never run");
    let asked = no.asked.lock().unwrap()[0].1.clone();
    assert_eq!(
        (&asked["kind"], &asked["title"], &asked["code"]),
        (
            &json!("animation"),
            &json!("Falling ball"),
            &json!("play(create(circle()));")
        )
    );

    let yes = with(false, "allow", &answer());
    assert!(ask(&yes, true).is_ok());
    assert_eq!(events(&yes), [ASK_EVENT, CHECK_EVENT]);
    // One that is known here is run at once.
    let known = with(true, "deny", &answer());
    assert!(ask(&known, true).is_ok());
    assert_eq!(events(&known), [CHECK_EVENT]);
    // A request that does not say whose it is runs nothing, known or not.
    for known in [true, false] {
        let side = with(known, "allow", &answer());
        assert!(ask(&side, false).unwrap_err().contains("whose it is"));
        assert!(events(&side).is_empty());
    }
}

#[test]
fn only_what_a_run_can_say_is_passed_on() {
    let told = ask(&with(true, "", &answer()), true).unwrap();
    assert_eq!(told["still"], "<g/>");
    assert_eq!(
        told["settings"],
        json!({
            "still": { "of": "a1", "step": 0, "time": 1.5 },
            "steps": [{ "name": "Fall", "at": 0.0, "seconds": 2.0, "auto": true }],
            "description": "A ball falls.",
        })
    );
    assert!(told["sheet_png_base64"].is_string());

    let broken = json!({ "ok": false, "words": "It does not run.\n  line 3", "still": "<g/>" });
    assert_eq!(
        ask(&with(true, "", &broken), true).unwrap(),
        json!({ "ok": false, "words": "It does not run.\n  line 3" })
    );
}

#[test]
fn an_answer_that_is_odd_or_too_large_is_not_passed_on() {
    let change = |key: &str, value: Value| {
        let mut it = answer();
        it[key] = value;
        ask(&with(true, "", &it), true)
    };
    assert!(change("settings", json!({})).is_err());
    assert!(change("words", json!(null)).is_err());
    let large = "x".repeat(MAX_ANIMATION_STILL + 1);
    assert!(
        change("still", json!(large))
            .unwrap_err()
            .contains("too large")
    );
    let told = change("sheet_png_base64", json!("bm90IGEgcG5n")).unwrap();
    assert!(told.get("sheet_png_base64").is_none());

    let mut silent = with(true, "", &answer());
    silent.run = Err(said("The window was closed"));
    assert_eq!(ask(&silent, true).unwrap_err(), "The window was closed");
}
