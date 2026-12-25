//! Checking an animation for an agent (`Call::CheckAnimation`). Its text and
//! the values of its inputs came beside the request; the window runs the
//! program once out of sight in the closed frame every animation has (no
//! network, no vault), and says in words what is right and wrong with it, with
//! a still, its steps and a sheet of small pictures. What it answers is only
//! text until it is checked here. Nothing is written to the vault, and nothing
//! here is about a deck or a page.
//!
//! A program an agent wrote waits for a person: unless this very program is
//! known on this computer (written in the app, or played or allowed before),
//! the window is asked first to show it with its "Allow to run". The app, not
//! the window's drawing, holds it back until then.

use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use kasten_core::animation;
use kasten_core::bridge::{
    AnimationPayload, Call, MAX_ANIMATION_SAID, MAX_ANIMATION_SHEET, MAX_ANIMATION_STILL, Request,
};
use serde_json::{Map, Value, json};

use super::generator::{ASK_EVENT, ONE, PERMISSION_WAIT, png_of};
use super::side::Side;
use crate::commands::animations::SCOPE;
use crate::smart::settings;

/// The event that asks the window to check an animation.
pub const CHECK_EVENT: &str = "kasten://check-animation";
/// How long the window gets for it, and the room it needs to say so.
const CHECK_MS: u64 = 75_000;
const CHECK_SLACK: Duration = Duration::from_secs(10);
/// The most steps told, and the longest name or note of one.
const MOST_STEPS: usize = 60;
const STEP_CHARS: usize = 2_000;

fn short(value: &Value, most: usize) -> Option<String> {
    value
        .as_str()
        .map(|text| text.chars().take(most).collect::<String>())
}

/// One step as the file keeps it.
fn step(value: &Value) -> Option<Value> {
    let number = |key: &str| value[key].as_f64().filter(|n| n.is_finite() && *n >= 0.0);
    let mut out = json!({
        "name": short(&value["name"], STEP_CHARS)?,
        "at": number("at")?,
        "seconds": number("seconds")?,
    });
    if value["auto"] == Value::Bool(true) {
        out["auto"] = json!(true);
    }
    if let Some(notes) = short(&value["notes"], STEP_CHARS) {
        out["notes"] = json!(notes);
    }
    Some(out)
}

/// What the file notes of the run, each part of the kind it should be.
fn noted(value: &Value) -> Option<Map<String, Value>> {
    let mut out = Map::new();
    let still = &value["still"];
    out.insert(
        "still".to_owned(),
        json!({
            "of": short(&still["of"], 64)?,
            "step": still["step"].as_u64()?,
            "time": still["time"].as_f64()?,
        }),
    );
    let steps = value["steps"].as_array()?;
    let steps: Vec<Value> = steps.iter().take(MOST_STEPS).filter_map(step).collect();
    out.insert("steps".to_owned(), Value::Array(steps));
    if let Some(words) = short(&value["description"], STEP_CHARS) {
        out.insert("description".to_owned(), json!(words));
    }
    Some(out)
}

/// The window's answer, checked: what the asker gets, or one sentence for why not. A program that does not run is an
/// answer too (`ok` is false, and `words` say what to put right).
fn checked(answer: &str) -> Result<Value, String> {
    const ODD: &str = "The window's answer was not readable";
    let value: Value = serde_json::from_str(answer).map_err(|_| ODD.to_owned())?;
    let words = short(&value["words"], MAX_ANIMATION_SAID / 4).ok_or(ODD)?;
    if value["ok"] != Value::Bool(true) {
        return Ok(json!({ "ok": false, "words": words }));
    }
    let still = value["still"].as_str().ok_or(ODD)?;
    if still.len() > MAX_ANIMATION_STILL {
        return Err(
            "The still picture of the animation is too large. Draw fewer things".to_owned(),
        );
    }
    let mut told = json!({
        "ok": true,
        "words": words,
        "still": still,
        "settings": noted(&value["settings"]).ok_or(ODD)?,
    });
    // The words say it all; a sheet that cannot be sent is left out.
    if let Some((bytes, _, _)) = value["sheet_png_base64"]
        .as_str()
        .and_then(|text| png_of(text, MAX_ANIMATION_SHEET).ok())
    {
        told["sheet_png_base64"] = json!(STANDARD.encode(bytes));
    }
    Ok(told)
}

/// Asks a person to allow the program an agent wrote. Anything but their "allow" keeps it from running.
pub(super) fn permission(
    side: &dyn Side,
    place: &str,
    client: &str,
    file: &animation::Animation,
    hash: &str,
) -> Result<(), String> {
    let job = json!({
        "kind": "animation",
        "deck": place,
        "title": file.title(),
        "agent": client,
        "code": file.code,
        "codeBytes": file.code.encode_utf16().count(),
        "hash": hash,
        "inputs": file.inputs().into_iter().map(|input| input.name).collect::<Vec<_>>(),
    });
    match side.ask_generator(ASK_EVENT, job, PERMISSION_WAIT) {
        Ok(answer) if answer == "allow" => Ok(()),
        Ok(_) => Err("The person did not allow this animation to run. Do not ask again: tell them what it would have shown".to_owned()),
        Err(failed) if failed.answered => Err(failed.why),
        Err(failed) => Err(format!(
            "{}. The person was asked to allow the animation to run and has not answered: ask them to open KastenFlow and allow it",
            failed.why.trim_end_matches('.')
        )),
    }
}

/// The answer to a request to check an animation.
pub fn handle(side: &dyn Side, request: &Request, call: &Call) -> Result<Value, String> {
    let Call::CheckAnimation { place } = call else {
        return Err("The app does not know how to do that".to_owned());
    };
    // Whoever does not say who it is is asked nothing for: the app's own window does not come this way.
    let Some(session) = &request.session else {
        return Err("The request does not say whose it is, so nothing is run for it".to_owned());
    };
    let bytes = side.payload(&request.id)?;
    let payload: AnimationPayload = serde_json::from_slice(&bytes)
        .map_err(|_| "The animation that came with the request could not be read".to_owned())?;
    payload.check().map_err(|why| why.to_string())?;
    let file = animation::read(&payload.text).map_err(|why| why.to_string())?;
    let _alone = ONE.lock().unwrap_or_else(|p| p.into_inner());
    let hash = settings::code_hash(&file.code);
    if !side.generator_allowed(SCOPE, &hash) {
        let place = place.as_deref().unwrap_or_default();
        permission(side, place, &session.client, &file, &hash)?;
    }
    let job = json!({
        "text": payload.text,
        "inputs": payload.inputs,
        "timeoutMs": CHECK_MS,
        "maxStill": MAX_ANIMATION_STILL,
        "maxSheet": MAX_ANIMATION_SHEET,
        "maxSide": kasten_core::bridge::MAX_GENERATED_SIDE,
    });
    let answer = side
        .ask_generator(
            CHECK_EVENT,
            job,
            Duration::from_millis(CHECK_MS) + CHECK_SLACK,
        )
        .map_err(|failed| failed.why)?;
    checked(&answer)
}
