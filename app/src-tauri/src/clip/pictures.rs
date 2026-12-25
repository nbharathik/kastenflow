//! The pictures of a saved page. They are fetched after the page is saved, a
//! few at a time and within limits, and kept in `assets/` as one change. What
//! does not come stays the web address it was. A page elsewhere never leads a
//! fetch to this computer or the local network, by a picture's address or by a
//! redirect: the same rules as for the page itself.

use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use kasten_core::assets::{AddedAsset, AssetSource, NewAsset};
use kasten_core::clip::{WebPicture, picture_of, worth_keeping};
use kasten_core::{Instant, Kasten};
use reqwest::header::ACCEPT;
use reqwest::{Client, Url};
use tauri::{AppHandle, Manager};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use tokio::time::{sleep, timeout_at};

use super::fetch::{address, read};
use super::pdf::last_part;
use crate::chat::address::private;
use crate::chat::commands::ChatState;
use crate::commands::notes::HUMAN;

/// The most pictures one page brings along.
const MOST: usize = 40;
const MAX_PICTURE: usize = 5 * 1024 * 1024;
const MAX_TOGETHER: usize = 30 * 1024 * 1024;
/// How many are fetched at the same time.
const AT_ONCE: usize = 4;
/// What has not come by then stays an address.
const ALL_WAIT: Duration = Duration::from_secs(20);
const ONE_WAIT: Duration = Duration::from_secs(15);
const PICTURES: &str = "image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml;q=0.8";
/// The longest name taken from an address, in characters.
const MAX_NAME: usize = 60;

/// Where a picture may be fetched from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Way {
    Public,
    /// From the local site the person saved a page of.
    Local,
}

/// How the picture at `picture` in the page at `page` may be fetched; None when
/// it may not. A page of a local site brings the pictures of that site; every
/// other local address is refused.
fn way_to(page: &Url, picture: &Url) -> Option<Way> {
    let web = matches!(picture.scheme(), "https" | "http");
    if !web || !picture.username().is_empty() || picture.password().is_some() {
        return None;
    }
    if !private(picture) {
        return Some(Way::Public);
    }
    let same = page.host_str().is_some() && page.host_str() == picture.host_str();
    (same && private(page)).then_some(Way::Local)
}

/// The name a picture is kept under: the last part of its address.
fn name_of(url: &str, ext: &str) -> String {
    let part = last_part(url).unwrap_or_default();
    let stem = part
        .rsplit_once('.')
        .map_or(part.as_str(), |(stem, _)| stem);
    let stem: String = stem
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .take(MAX_NAME)
        .collect();
    let stem = stem.trim_matches('-');
    let stem = if stem.is_empty() { "picture" } else { stem };
    format!("{stem}.{ext}")
}

/// The bytes at `url`, whatever they are.
async fn bytes_at(client: &Client, url: Url) -> Result<Vec<u8>, String> {
    let mut response = client
        .get(url)
        .header(ACCEPT, PICTURES)
        .timeout(ONE_WAIT)
        .send()
        .await
        .map_err(|_| "The picture could not be reached".to_owned())?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("The site answered {status}"));
    }
    let too_big = format!("That picture is over {} MB", MAX_PICTURE / 1024 / 1024);
    read(&mut response, Vec::new(), MAX_PICTURE, &too_big).await
}

/// Fetches `pictures` of the page at `page`, as many as come in time, in the
/// order they stand in it.
async fn fetch_all(
    web: Client,
    local: Option<Client>,
    page: Url,
    pictures: Vec<String>,
) -> Vec<WebPicture> {
    let until = tokio::time::Instant::now() + ALL_WAIT;
    let turns = Arc::new(Semaphore::new(AT_ONCE));
    let room = Arc::new(AtomicUsize::new(MAX_TOGETHER));
    let mut jobs = JoinSet::new();
    let asked = pictures.into_iter().filter_map(|address| {
        let url = Url::parse(&address).ok()?;
        let client = match way_to(&page, &url)? {
            Way::Public => Some(web.clone()),
            Way::Local => local.clone(),
        };
        Some((address, url, client?))
    });
    for (at, (address, url, client)) in asked.take(MOST).enumerate() {
        let (turns, room) = (Arc::clone(&turns), Arc::clone(&room));
        jobs.spawn(async move {
            let _turn = turns.acquire_owned().await.ok()?;
            let bytes = bytes_at(&client, url).await.ok()?;
            if !worth_keeping(&bytes) {
                return None;
            }
            room.fetch_update(Ordering::Relaxed, Ordering::Relaxed, |left| {
                left.checked_sub(bytes.len())
            })
            .ok()?;
            let (ext, bytes) = picture_of(&bytes)?;
            let name = name_of(&address, ext);
            Some((
                at,
                WebPicture {
                    address,
                    name,
                    bytes,
                },
            ))
        });
    }
    let mut come = Vec::new();
    // At the deadline what is still on its way is dropped with the set.
    while let Ok(Some(done)) = timeout_at(until, jobs.join_next()).await {
        come.extend(done.ok().flatten());
    }
    come.sort_by_key(|(at, _)| *at);
    come.into_iter().map(|(_, picture)| picture).collect()
}

/// Fetches the web `pictures` of what was just saved in `note` (a path) from
/// the page at `page`, and points the note at the copies kept in `assets/`.
/// Returns at once; the window hears of the change as of any other in the
/// vault. A failure is not said: the note then has the addresses it had.
pub(crate) fn keep_pictures_later(
    app: &AppHandle,
    kasten: Arc<Kasten>,
    note: &str,
    page: &str,
    pictures: Vec<String>,
) {
    let Ok(page) = Url::parse(page) else {
        return;
    };
    if pictures.is_empty() {
        return;
    }
    let chat = app.state::<ChatState>();
    let Ok(web) = chat.web() else {
        return;
    };
    let local = if private(&page) {
        chat.local_web().ok()
    } else {
        None
    };
    let path = note.to_owned();
    tauri::async_runtime::spawn(async move {
        // The note is known by its id from here on: it may be filed meanwhile.
        let (vault, asked) = (Arc::clone(&kasten), path.clone());
        let id = tauri::async_runtime::spawn_blocking(move || {
            vault.read(&asked).ok().and_then(|note| note.meta.id)
        })
        .await
        .ok()
        .flatten();
        let come = fetch_all(web, local, page, pictures).await;
        if come.is_empty() {
            return;
        }
        let note = id.unwrap_or(path);
        for again in [true, false] {
            let (vault, note, come) = (Arc::clone(&kasten), note.clone(), come.clone());
            let kept = tauri::async_runtime::spawn_blocking(move || {
                crate::crash::caught(|| {
                    vault
                        .keep_pictures(&HUMAN, &note, &come, Instant::now())
                        .map_err(|e| e.to_string())
                })
            })
            .await;
            if matches!(kept, Ok(Ok(_))) || !again {
                return;
            }
            // Another program may hold the file for a moment.
            sleep(Duration::from_secs(2)).await;
        }
    });
}

/// Fetches one picture a person asked to keep, and keeps it in `assets/`.
pub(super) async fn keep_picture(
    chat: &ChatState,
    kasten: Arc<Kasten>,
    url: &str,
) -> Result<AddedAsset, String> {
    let url = address(url)?;
    let parsed = Url::parse(&url).map_err(|_| "That is not a web address".to_owned())?;
    // The address stands in a page that may have come from anyone.
    if way_to(&parsed, &parsed) != Some(Way::Public) {
        return Err(
            "Only pictures on the web are fetched, not from this computer or the local network"
                .to_owned(),
        );
    }
    let bytes = bytes_at(&chat.web()?, parsed).await?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::crash::caught(|| {
            let (ext, bytes) = picture_of(&bytes)
                .ok_or("That address does not lead to a picture KastenFlow can keep")?;
            let meta = NewAsset {
                source: Some(AssetSource::File),
                ..NewAsset::default()
            };
            kasten
                .add_asset(&HUMAN, &name_of(&url, ext), &bytes, &meta, Instant::now())
                .map_err(|e| e.to_string())
        })
    })
    .await
    .map_err(crate::crash::joined)?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn way(page: &str, picture: &str) -> Option<Way> {
        way_to(&Url::parse(page).unwrap(), &Url::parse(picture).unwrap())
    }

    #[test]
    fn a_page_elsewhere_never_leads_to_a_local_address() {
        for local in [
            "http://127.0.0.1/a.png",
            "http://localhost:8080/a.png",
            "http://192.168.1.1/a.png",
            "http://169.254.169.254/latest",
            "http://[::1]/a.png",
            "http://nas/a.png",
            "http://2130706433/a.png",
        ] {
            assert_eq!(way("https://example.com/", local), None, "{local}");
            assert_eq!(way("http://printer.local/", local), None, "{local}");
        }
        let there = "https://cdn.example.com/a.png";
        assert_eq!(way("https://example.com/", there), Some(Way::Public));
        assert_eq!(way("http://nas/wiki", there), Some(Way::Public));
        assert_eq!(way("http://nas/wiki", "http://nas/a.png"), Some(Way::Local));
        assert_eq!(
            way("https://example.com/", "https://me:pw@example.com/a.png"),
            None
        );
        assert_eq!(way("https://example.com/", "ftp://example.com/a.png"), None);
    }

    #[test]
    fn a_picture_is_named_by_its_address() {
        let name = |url| name_of(url, "png");
        assert_eq!(
            name("https://example.com/i/My%20chart.jpeg?w=2"),
            "My-chart.png"
        );
        assert_eq!(name("https://example.com/"), "picture.png");
        assert_eq!(name("https://example.com/%2e%2e%2f"), "picture.png");
        assert!(name(&format!("https://example.com/{}.png", "a".repeat(500))).len() < 70);
    }
}
