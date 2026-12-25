//! One picture from the web, fetched because the person asked for it: "Show
//! once" and "Keep in my notes" on the box a page shows in the picture's
//! place. The window itself loads none (`img-src` in tauri.conf.json).
//!
//! The address comes from a page's text, which may have been pasted or
//! shared, so it never leads to this computer or the local network, not even
//! when it says so itself. No cookie and no referrer goes along, nothing is
//! written here, and a message names the site only: the rest of an address
//! may hold a secret.

use std::time::Duration;

use kasten_core::assets::{PictureKind, picture_kind};
use reqwest::header::ACCEPT;
use reqwest::{Client, Url};
use tauri::State;
use tauri::ipc::Response;

use crate::chat::address::private;
use crate::chat::commands::ChatState;

/// Pictures bigger than this stay on the web.
const MAX_PICTURE: usize = 20 * 1024 * 1024;
const WAIT: Duration = Duration::from_secs(30);

/// The picture's address and its site's name, if it may be asked for.
fn checked(address: &str) -> Result<(Url, String), String> {
    let not_web = || "That is not the address of a picture on the web".to_owned();
    let url = Url::parse(address.trim()).map_err(|_| not_web())?;
    let site = url.host_str().ok_or_else(not_web)?.to_owned();
    if !matches!(url.scheme(), "http" | "https") {
        return Err(not_web());
    }
    if private(&url) {
        return Err(format!(
            "{site} is on this computer or the local network, where KastenFlow fetches no pictures"
        ));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(format!(
            "The address on {site} has a sign-in in it, which KastenFlow does not send"
        ));
    }
    Ok((url, site))
}

/// Why no answer came, in words that name the site only.
fn unreached(site: &str, err: &reqwest::Error) -> String {
    if err.is_timeout() {
        format!("{site} did not answer in time")
    } else if err.is_redirect() {
        format!("{site} sent the request on to a place KastenFlow does not follow")
    } else {
        format!("Could not reach {site}")
    }
}

/// The bytes when they are a picture a page shows, whatever the site called
/// them. An SVG has scripts and outside links taken out, as every SVG that
/// comes in from outside.
fn shown(site: &str, bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    let other = || format!("What {site} sent is not a picture KastenFlow can show");
    match picture_kind(&bytes) {
        Some(
            PictureKind::Png
            | PictureKind::Jpeg
            | PictureKind::Gif
            | PictureKind::Webp
            | PictureKind::Avif,
        ) => Ok(bytes),
        Some(PictureKind::Svg) => {
            let text = std::str::from_utf8(&bytes).map_err(|_| other())?;
            kasten_core::diagrams::sanitize::sanitize(text)
                .map(|clean| clean.svg.into_bytes())
                .map_err(|_| other())
        }
        _ => Err(other()),
    }
}

/// Fetches the picture, read in pieces up to `most` bytes so that a huge
/// answer is never held whole.
async fn fetch(client: &Client, url: Url, site: &str, most: usize) -> Result<Vec<u8>, String> {
    let mut response = client
        .get(url)
        .header(
            ACCEPT,
            "image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml;q=0.8",
        )
        .timeout(WAIT)
        .send()
        .await
        .map_err(|e| unreached(site, &e))?;
    let status = response.status();
    if matches!(status.as_u16(), 404 | 410) {
        return Err(format!("The picture is no longer on {site}"));
    }
    if !status.is_success() {
        return Err(format!("{site} did not give the picture ({status})"));
    }
    let too_big = || format!("The picture on {site} is over {} MB", most / 1024 / 1024);
    if response.content_length().is_some_and(|n| n > most as u64) {
        return Err(too_big());
    }
    let mut bytes = Vec::new();
    while let Some(piece) = response.chunk().await.map_err(|e| {
        if e.is_timeout() {
            format!("The picture from {site} took too long to arrive")
        } else {
            format!("The picture from {site} stopped coming")
        }
    })? {
        if bytes.len() + piece.len() > most {
            return Err(too_big());
        }
        bytes.extend_from_slice(&piece);
    }
    shown(site, bytes)
}

/// The bytes of the picture at `url`, as the response's raw body. Nothing is
/// written: keeping it is `add_asset`, as for any other picture.
#[tauri::command]
pub async fn web_picture(chat: State<'_, ChatState>, url: String) -> Result<Response, String> {
    let (url, site) = checked(&url)?;
    let client = chat.web()?;
    fetch(&client, url, &site, MAX_PICTURE)
        .await
        .map(Response::new)
}

#[cfg(test)]
#[path = "web_picture_tests.rs"]
mod tests;
