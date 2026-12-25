//! Running an animation for an agent and looking at it (`Call::AnimationCheck`). The file came beside the request; the
//! window runs it out of sight in the sealed frame every animation runs in, and what it answers is only text until it is
//! checked here.
//!
//! A program nobody here has seen does not run for the asking. It runs when the agent sent all of it, or when the program
//! it is, or was made from, is known on this computer: written in this app, started by a person's Play, or written by an
//! agent of this computer (`kasten_mcp::sent`). Of any other the window draws the still, which runs nothing. Nothing is
//! written, and nothing becomes known by being looked at.

use std::sync::Mutex;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use kasten_core::animation;
use kasten_core::bridge::{Call, Request};
use serde_json::{Map, Value, json};

use super::generator::png_of;
use super::side::Side;

/// The event that asks the window to run an animation, or to draw its still.
pub const CHECK_EVENT: &str = "kasten://check-animation";
/// Where the programs known here are kept, beside the leave for code pictures. Programs are known by what they say,
/// wherever the file lies: a copy or a renamed file needs no second question. No deck has this name.
pub const SCOPE: &str = "animations";

/// How long the window gets.
const WAIT: Duration = Duration::from_secs(80);
/// The most bytes the picture may come to, and its still: the answer has to fit into a reply.
const MOST_PNG: usize = 1_200_000;
const MOST_STILL: usize = 1_000_000;
/// The most remarks and steps told, and the longest text of each.
const MOST_ENTRIES: usize = 60;
const MOST_CHARS: usize = 600;

/// One at a time: the window runs them in turn.
static ONE: Mutex<()> = Mutex::new(());

fn short(value: &Value) -> Option<Value> {
    Some(match value {
        Value::String(text) => json!(text.chars().take(MOST_CHARS).collect::<String>()),
        Value::Number(_) | Value::Bool(_) => value.clone(),
        _ => return None,
    })
}

/// An entry of the answer with only the plain values that are looked for.
fn entry(value: &Value, keys: &[&str]) -> Option<Value> {
    let map: Map<String, Value> = keys
        .iter()
        .filter_map(|key| Some(((*key).to_owned(), short(value.get(*key)?)?)))
        .collect();
    (!map.is_empty()).then_some(Value::Object(map))
}

fn entries(value: &Value, keys: &[&str]) -> Vec<Value> {
    let list = value.as_array().into_iter().flatten();
    list.filter_map(|one| entry(one, keys))
        .take(MOST_ENTRIES)
        .collect()
}

/// The window's answer, checked: what the asker gets, or one sentence for why not.
fn checked(answer: &str, known: bool) -> Result<Value, String> {
    let said: Value = serde_json::from_str(answer)
        .map_err(|_| "The window's answer was not readable".to_owned())?;
    let mut told = json!({ "known": known });
    if let Some(png) = said["png_base64"].as_str() {
        let (bytes, _, _) = png_of(png, MOST_PNG)?;
        told["png_base64"] = json!(STANDARD.encode(bytes));
    }
    if !known {
        return Ok(told);
    }
    const REMARK: &[&str] = &["message", "line", "code"];
    told["error"] = entry(&said["error"], REMARK).unwrap_or(Value::Null);
    told["warnings"] = json!(entries(&said["warnings"], REMARK));
    told["steps"] = json!(entries(&said["steps"], &["name", "seconds", "notes"]));
    told["controls"] = json!(entries(&said["controls"], &["name", "kind"]));
    told["seconds"] = short(&said["seconds"]).unwrap_or(Value::Null);
    let logs = said["logs"].as_array().into_iter().flatten();
    told["logs"] = json!(
        logs.filter_map(short)
            .take(MOST_ENTRIES)
            .collect::<Vec<_>>()
    );
    if let (Some(still), Some(settings)) = (said["still"].as_str(), said["settings"].as_object())
        && still.len() <= MOST_STILL
    {
        // Only what a run finds goes into the file by itself.
        let found = settings
            .iter()
            .filter(|(key, _)| ["still", "steps", "description"].contains(&key.as_str()));
        told["still"] = json!(still);
        told["settings"] = Value::Object(found.map(|(k, v)| (k.clone(), v.clone())).collect());
    }
    Ok(told)
}

/// The answer to a request to look at an animation.
pub fn handle(side: &dyn Side, request: &Request, call: &Call) -> Result<Value, String> {
    let Call::AnimationCheck {
        from,
        step,
        time_ms,
    } = call
    else {
        return Err("The app does not know how to do that".to_owned());
    };
    if request.session.is_none() {
        return Err("The request does not say whose it is, so nothing is run for it".to_owned());
    }
    let text = String::from_utf8(side.payload(&request.id)?)
        .map_err(|_| "The animation that came with the request could not be read".to_owned())?;
    animation::read(&text).map_err(|why| why.to_string())?;
    let known = match from {
        None => true,
        Some(hash) => side.generator_allowed(SCOPE, hash) || side.agent_wrote(hash),
    };
    let _alone = ONE.lock().unwrap_or_else(|p| p.into_inner());
    let job = json!({
        "text": text,
        "run": known,
        "step": step,
        "time": time_ms.map(|ms| f64::from(ms) / 1000.0),
        "maxPng": MOST_PNG,
        "maxStill": MOST_STILL,
    });
    let answer = side
        .ask_generator(CHECK_EVENT, job, WAIT)
        .map_err(|failed| failed.why)?;
    checked(&answer, known)
}
