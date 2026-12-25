//! The web clipper: fetches a page over https or http, with the app's web
//! client (public pages connect without a proxy), and keeps its article as an
//! inbox card through kasten-core; a PDF goes to `sources/`, and pictures to
//! `assets/`. A page elsewhere never leads the fetch to this computer or the
//! local network.

mod charset;
mod fetch;
mod page;
mod pdf;
mod pictures;

use std::sync::Arc;

use kasten_core::assets::AddedAsset;
use kasten_core::clip::{Existing, web_pictures};
use kasten_core::{Instant, NoteFile};
use serde::Serialize;
use tauri::{AppHandle, State};

pub(crate) use fetch::address;
pub(crate) use page::{Page, page_at};
pub(crate) use pdf::{FetchedSource, keep_pdf};
pub(crate) use pictures::keep_pictures_later;

use crate::chat::commands::ChatState;
use crate::commands::notes::{HUMAN, OpenVault};

/// A web page's title, for the link a person pasted: nothing is kept. The
/// same rules as the clipper: an address elsewhere never leads the fetch to
/// this computer or the local network, and a local one is fetched only when it
/// is typed that way.
#[tauri::command]
pub async fn web_title(chat: State<'_, ChatState>, url: String) -> Result<String, String> {
    page::title_at(&chat, &address(&url)?).await
}

/// What clipping a page did: it was kept, it was already saved and the
/// person has not said to keep it again, or the address is a PDF's, which is
/// not a card but a source: nothing is written, and `fetch_source` keeps it.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ClipOutcome {
    Saved { note: Box<NoteFile> },
    Existing { existing: Vec<Existing> },
    Pdf { url: String },
}

/// Keeps a web page's article as an Inbox card. A page that is already saved
/// is not saved again unless `again` is true: the answer is then the notes it
/// is saved in, and nothing is written. With `again`, the new card is a
/// snapshot that points back at the first one. The page's pictures follow
/// after the answer.
#[tauri::command]
pub async fn clip_url(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    url: String,
    again: Option<bool>,
) -> Result<ClipOutcome, String> {
    let kasten = vault.require()?;
    let url = address(&url)?;
    let (landed, html) = match page_at(&chat, &url).await? {
        Page::Text { landed, html } => (landed, html),
        Page::Pdf => return Ok(ClipOutcome::Pdf { url }),
    };
    let again = again.unwrap_or(false);
    let (keeper, from) = (Arc::clone(&kasten), landed.clone());
    // Reading the page is work for a thread of its own, and a slip in it
    // is an answer, not a crash.
    let (outcome, pictures) = tauri::async_runtime::spawn_blocking(move || {
        crate::crash::caught(|| {
            let found = keeper.captured(&from).map_err(|e| e.to_string())?;
            if !found.is_empty() && !again {
                let existing = found.iter().map(Existing::from).collect();
                return Ok((ClipOutcome::Existing { existing }, Vec::new()));
            }
            let first = found.first().map(|note| note.path.as_str());
            let note = keeper
                .clip_snapshot(&HUMAN, &from, &html, first, Instant::now())
                .map_err(|e| e.to_string())?;
            // The card was only just made: every picture in it is the page's.
            let pictures = web_pictures(&note.text);
            let note = Box::new(note);
            Ok((ClipOutcome::Saved { note }, pictures))
        })
    })
    .await
    .map_err(crate::crash::joined)??;
    if let ClipOutcome::Saved { note } = &outcome {
        keep_pictures_later(&app, kasten, &note.meta.path, &landed, pictures);
    }
    Ok(outcome)
}

/// Fetches the PDF at `url` into `sources/`, once a person asked for it. `title`
/// is what the tab it was seen in was called, when there was one.
#[tauri::command]
pub async fn fetch_source(
    vault: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    url: String,
    title: Option<String>,
) -> Result<FetchedSource, String> {
    let title = title.unwrap_or_default();
    keep_pdf(&chat, vault.require()?, &url, &title).await
}

/// Fetches one web picture into `assets/`, once a person asked to keep it.
#[tauri::command]
pub async fn fetch_picture(
    vault: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    url: String,
) -> Result<AddedAsset, String> {
    pictures::keep_picture(&chat, vault.require()?, &url).await
}
