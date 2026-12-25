//! Checking an animation for the agent tools: its file, and the values of the
//! inputs that are files of the vault (read here, as the agent could read
//! them), go to KastenFlow's window through the vault's mailbox; the window
//! runs the program once out of sight in its sandbox and says what is right
//! and wrong with it. Nothing is run in this process, nothing is written, and
//! a program an agent wrote waits there for the person's "Allow to run".
//! Nothing here is about a deck but the name of the place that is asked for.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use kasten_core::Kasten;
use kasten_core::agent::{ChangeSet, Session};
use kasten_core::animation;
use kasten_core::bridge::{AnimationPayload, Answer, Call, GeneratorInputText};
use kasten_core::latex::base64_decode;
use serde_json::{Map, Value};
use slides_core::agent::{ImageKind, StoreError, StoreResult, base64_encode, sniff};

use super::code_window::{
    APP_CLOSED, CANCELLED, ONE, PERMISSION_WAIT, SLACK, TIMED_OUT, staged_text,
};
use super::store::failed;
use crate::tools::locked;

/// How long the window may take to run it and to draw the pictures of each step.
const CHECK_WAIT: Duration = Duration::from_secs(90);
/// The largest picture a program is given.
const MOST_PICTURE: usize = 5_000_000;

/// What the window found: the program runs.
pub(super) struct Checked {
    /// What was found, in words for the agent.
    pub said: String,
    /// The inside of the still picture, not cleaned yet.
    pub still: String,
    /// What the file notes of this run: the steps, what the still was drawn from, and the program's description.
    pub settings: Map<String, Value>,
    pub sheet: Option<Vec<u8>>,
}

fn unavailable(message: &str) -> StoreError {
    StoreError::Unavailable(message.to_owned())
}

/// A picture as an address that holds it.
fn picture(bytes: &[u8]) -> Option<String> {
    let kind = match sniff(bytes)? {
        ImageKind::Png => "png",
        ImageKind::Jpeg => "jpeg",
        ImageKind::Gif => "gif",
        ImageKind::Webp => "webp",
        ImageKind::Svg => "svg+xml",
    };
    Some(format!("data:image/{kind};base64,{}", base64_encode(bytes)))
}

/// The values of the inputs that are files of `assets/`, a chat's staged ones on top of the vault's.
fn values(
    kasten: &Kasten,
    stage: Option<&Mutex<ChangeSet>>,
    text: &str,
) -> StoreResult<Vec<GeneratorInputText>> {
    let mut out = Vec::new();
    for input in animation::read(text).map_err(failed)?.inputs() {
        let Some(asset) = input.asset else { continue };
        let missing = |error| match error {
            kasten_core::Error::NotFound(_) => StoreError::NotFound(format!(
                "The input {} names `{asset}`, which is not in the vault's assets.",
                input.name
            )),
            other => failed(other),
        };
        let text = if input.kind == "picture" {
            let staged = match stage {
                Some(set) => kasten
                    .staged_asset_bytes(&locked(set), &asset)
                    .map_err(failed)?,
                None => None,
            };
            let bytes = match staged {
                Some(bytes) => bytes,
                None => kasten.read_asset(&asset).map_err(missing)?,
            };
            picture(&bytes)
                .filter(|_| bytes.len() <= MOST_PICTURE)
                .ok_or_else(|| {
                    StoreError::Invalid(format!(
                        "The input {} is not a picture an animation can use (PNG, JPEG, GIF, WebP or SVG, 5 MB at most).",
                        input.name
                    ))
                })?
        } else {
            match staged_text(stage, kasten, &asset) {
                Some(text) => text,
                None => kasten.read_text_asset(&asset).map_err(missing)?,
            }
        };
        out.push(GeneratorInputText {
            name: input.name,
            text,
        });
    }
    Ok(out)
}

/// The window's answer: a program that does not run is an error in its words.
fn read(result: &Value) -> StoreResult<Checked> {
    const ODD: &str = "The KastenFlow window sent an answer that cannot be read. Ask again";
    let said = result["words"].as_str().ok_or_else(|| unavailable(ODD))?;
    if result["ok"] != Value::Bool(true) {
        return Err(StoreError::Invalid(format!(
            "The animation was not placed. {said}"
        )));
    }
    let still = result["still"].as_str().ok_or_else(|| unavailable(ODD))?;
    let settings = result["settings"]
        .as_object()
        .ok_or_else(|| unavailable(ODD))?;
    let sheet = result["sheet_png_base64"]
        .as_str()
        .and_then(|text| base64_decode(text).ok())
        .filter(|png| sniff(png) == Some(ImageKind::Png));
    Ok(Checked {
        said: said.to_owned(),
        still: still.to_owned(),
        // Only what a run can say of a file: never its title, its inputs or anything it did not ask for.
        settings: settings
            .iter()
            .filter(|(key, _)| ["still", "steps", "description"].contains(&key.as_str()))
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect(),
        sheet,
    })
}

/// Has the animation `text` run once in the window and waits: what was found, or a sentence for why not. `place` is the
/// page or deck it is for; `session` is the agent's, by which the window knows the program is not the person's.
pub(super) fn check(
    kasten: &Kasten,
    stage: Option<&Mutex<ChangeSet>>,
    session: Option<&Session>,
    cancel: Option<&AtomicBool>,
    place: &str,
    text: &str,
) -> StoreResult<Checked> {
    if cancel.is_some_and(|c| c.load(Ordering::SeqCst)) {
        return Err(unavailable(CANCELLED));
    }
    let payload = AnimationPayload {
        text: text.to_owned(),
        inputs: values(kasten, stage, text)?,
    };
    payload.check().map_err(failed)?;
    let bytes = serde_json::to_vec(&payload).map_err(|e| StoreError::Io(e.to_string()))?;
    let call = Call::CheckAnimation {
        place: Some(place.to_owned()),
    };
    call.check().map_err(failed)?;
    let mailbox = crate::bridge::mailbox_of(kasten).map_err(failed)?;
    let _alone = ONE.lock().unwrap_or_else(|p| p.into_inner());
    match mailbox.ask_with(
        &call,
        session,
        CHECK_WAIT + PERMISSION_WAIT + SLACK,
        Some(&bytes),
    ) {
        Ok(Answer::Reply(reply)) if reply.ok => read(&reply.result),
        Ok(Answer::Reply(reply)) => {
            Err(StoreError::Invalid(reply.error.unwrap_or_else(|| {
                "The KastenFlow window gave no reason".to_owned()
            })))
        }
        Ok(Answer::AppClosed) => Err(unavailable(APP_CLOSED)),
        Ok(Answer::TimedOut) => Err(unavailable(TIMED_OUT)),
        Err(error) => Err(failed(error)),
    }
}
