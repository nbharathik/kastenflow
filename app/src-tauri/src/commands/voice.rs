//! What a person said on the slides of a deck, carried to and from the vault's ops. The sound travels as the request's raw body.

use kasten_core::{Instant, Voice};
use serde::Deserialize;
use tauri::State;
use tauri::ipc::{InvokeBody, Request, Response};

use super::assets::percent_decode;
use super::notes::{HUMAN, OpenVault};

/// What `save_voice` is told about the sound, as JSON in the `x-voice` header.
#[derive(Deserialize)]
struct Said {
    deck: String,
    slide: String,
    kind: String,
    ms: u64,
    #[serde(default)]
    clicks: Vec<u64>,
}

/// Which slides of a deck have a sound, how long each is and when its clicks came.
#[tauri::command(async)]
pub fn voice(state: State<'_, OpenVault>, deck: String) -> Result<Voice, String> {
    state.run(|k| k.voice(&deck))
}

#[tauri::command(async)]
pub fn voice_sound(
    state: State<'_, OpenVault>,
    deck: String,
    slide: String,
) -> Result<Response, String> {
    state
        .run(|k| k.voice_sound(&deck, &slide))
        .map(Response::new)
}

#[tauri::command(async)]
pub fn save_voice(state: State<'_, OpenVault>, request: Request<'_>) -> Result<Voice, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The recording did not arrive".into());
    };
    let said: Said = request
        .headers()
        .get("x-voice")
        .and_then(|value| value.to_str().ok())
        .and_then(percent_decode)
        .and_then(|json| serde_json::from_str(&json).ok())
        .ok_or("What the recording belongs to did not arrive")?;
    state.run(|k| {
        k.save_voice(
            &HUMAN,
            (&said.deck, &said.slide),
            &said.kind,
            (said.ms, &said.clicks),
            bytes,
            Instant::now(),
        )
    })
}

#[tauri::command(async)]
pub fn remove_voice(
    state: State<'_, OpenVault>,
    deck: String,
    slide: String,
) -> Result<Voice, String> {
    state.run(|k| k.remove_voice(&HUMAN, &deck, &slide, Instant::now()))
}
