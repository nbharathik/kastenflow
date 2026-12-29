//! A picture of an area of a page, as the extension cut it out of the tab:
//! kept through `capture_picture`, one op with the picture and its card.

use base64::Engine;
use kasten_core::clip::{AreaPicture, Target};
use kasten_core::history::Actor;
use serde::Deserialize;

use super::api::{Reply, TargetBody, VIA, bad, kept_or_why, strict, target_of, vault};
use super::shared::Shared;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PictureBody {
    url: String,
    #[serde(default)]
    title: String,
    /// The PNG, in base64.
    png: String,
    /// The day it was taken: it may have waited in the browser since.
    #[serde(default)]
    day: Option<String>,
    #[serde(default)]
    target: Option<TargetBody>,
    #[serde(default)]
    tags: Vec<String>,
}

/// Keeps a picture as a card. A page is no place for one, so what was meant
/// for a page goes to the inbox.
pub(super) fn keep(shared: &Shared, body: &[u8]) -> Reply {
    let request: PictureBody = match strict(body) {
        Ok(request) => request,
        Err(reply) => return reply,
    };
    let target = match target_of(request.target) {
        Ok(Target::Page { .. }) => Target::Inbox,
        Ok(target) => target,
        Err(reply) => return reply,
    };
    let Ok(png) = base64::engine::general_purpose::STANDARD.decode(&request.png) else {
        return bad("That picture is not whole");
    };
    let kasten = match vault(shared) {
        Ok(kasten) => kasten,
        Err(reply) => return reply,
    };
    let picture = AreaPicture {
        url: request.url,
        title: request.title,
        png,
        day: request.day,
        via: VIA.to_owned(),
        tags: request.tags,
    };
    let made = crate::crash::caught(|| {
        Ok(kasten.capture_picture(
            &Actor::Human,
            &picture,
            &target,
            kasten_core::Instant::now(),
        ))
    });
    match kept_or_why(made) {
        Ok(note) => {
            let paths = vec![note.meta.path.clone(), "tags/capture.yaml".to_owned()];
            (shared.changed)(paths);
            Reply::kept(&note, &target)
        }
        Err(reply) => reply,
    }
}
