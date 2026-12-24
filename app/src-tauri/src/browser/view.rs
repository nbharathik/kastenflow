//! Making one browser webview and listening to it. The page inside is the
//! open web: its navigations are held to `policy::may_visit`, new windows
//! become new Kasten tabs (the tab, not the webview, opens them), downloads
//! are refused with an offer to open the link in the system's browser, and
//! what it does (an address, a title, loading) is told to the main window
//! only. Nothing here keeps a lock while it waits for a webview.
//!
//! A page gets no camera, microphone, place, clipboard or notification from
//! Kasten: nothing here answers such a request. Windows asks the person
//! itself, naming the site; Linux refuses; macOS refuses because the app
//! states no use for them (it has no `Info.plist` of its own that does).

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

use kasten_core::clip::shown_title;
use serde::Serialize;
use tauri::webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, Url, Webview, WebviewUrl,
    Wry,
};

use super::asks::Asks;
use super::capture::Titled;
use super::{Browser, policy, profile, script};
use crate::closing::MAIN;

/// The event the main window hears from every browser tab.
pub const EVENT: &str = "browser-event";
/// The longest title kept.
const MAX_TITLE: usize = 300;

/// What a browser tab did. `kind` is one of `url`, `title`, `loading`,
/// `new-tab`, `download`, `closed`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    pub kind: &'static str,
    pub url: Option<String>,
    pub title: Option<String>,
    pub loading: Option<bool>,
}

impl Event {
    pub fn new(id: &str, kind: &'static str) -> Event {
        Event {
            id: id.to_owned(),
            kind,
            url: None,
            title: None,
            loading: None,
        }
    }
}

/// Tells the main window, and no other webview.
pub fn tell(app: &AppHandle, event: Event) {
    let _ = app.emit_to(MAIN, EVENT, event);
}

/// Where a tab's pixels go, in physical pixels of the window.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
pub struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl Bounds {
    /// Kept inside what a screen can show, and never empty.
    pub fn clamped(self) -> Bounds {
        Bounds {
            x: self.x.clamp(-32_768, 32_768),
            y: self.y.clamp(-32_768, 32_768),
            width: self.width.clamp(1, 16_384),
            height: self.height.clamp(1, 16_384),
        }
    }

    pub fn rect(self) -> Rect {
        let b = self.clamped();
        Rect {
            position: PhysicalPosition::new(b.x, b.y).into(),
            size: PhysicalSize::new(b.width, b.height).into(),
        }
    }
}

/// A page's title for the window: what draws nothing or turns text round is
/// gone, so it reads as it is written.
fn short(title: &str) -> String {
    shown_title(title).chars().take(MAX_TITLE).collect()
}

/// The builder for the webview of tab `id`, at `url`, with its data in `folder`.
pub fn builder(app: &AppHandle, id: &str, url: Url, folder: PathBuf) -> WebviewBuilder<Wry> {
    let label = format!("{}{id}", policy::PREFIX);
    let (loaded, titled, window, download) = (app.clone(), app.clone(), app.clone(), app.clone());
    let (opened_id, download_id) = (id.to_owned(), id.to_owned());
    let page_id = id.to_owned();
    let tabs_asked = Arc::new(Asks::default());
    let files_asked = Arc::clone(&tabs_asked);
    profile::keep_apart(
        WebviewBuilder::new(label, WebviewUrl::External(url)),
        folder,
    )
    .devtools(cfg!(debug_assertions))
    // The guard plugin holds every webview to its rules too; this is the
    // rule of the tab itself. macOS and Linux ask it about frames as well,
    // Windows about the page alone.
    .on_navigation(policy::may_visit)
    .on_page_load(move |_webview, payload| {
        let browser = loaded.state::<Browser>();
        let started = matches!(payload.event(), PageLoadEvent::Started);
        // A load starts once its page is there; as it ends the view may name the next.
        let at = if started {
            Some(payload.url().clone()).filter(policy::may_visit)
        } else {
            browser.at(&page_id, Some(payload.url().clone()))
        };
        let mut event = Event::new(&page_id, "loading");
        event.loading = Some(started);
        if let Some(url) = at {
            browser.went(&page_id, url.as_str());
            event.url = Some(url.into());
        }
        tell(&loaded, event);
    })
    .on_document_title_changed(move |webview, title| on_title(&titled, &webview, &title))
    .on_new_window(move |url, _features| {
        if policy::may_visit(&url) && tabs_asked.heard(Instant::now()) {
            let mut event = Event::new(&opened_id, "new-tab");
            event.url = Some(url.to_string());
            tell(&window, event);
        }
        NewWindowResponse::Deny
    })
    .on_download(move |_webview, event| {
        if let DownloadEvent::Requested { url, .. } = event {
            if files_asked.heard(Instant::now()) {
                let mut event = Event::new(&download_id, "download");
                event.url = Some(url.to_string());
                tell(&download, event);
            }
            return false;
        }
        true
    })
}

/// A title arrived: a chunk of a capture's answer, or the page's own title.
fn on_title(app: &AppHandle, webview: &Webview<Wry>, title: &str) {
    let browser = app.state::<Browser>();
    let Some(id) = policy::id_of(webview.label()).map(str::to_owned) else {
        return;
    };
    let label = webview.label().to_owned();
    match browser.titled(&label, title, Instant::now()) {
        Titled::Plain => {
            let mut event = Event::new(&id, "title");
            event.title = Some(short(title));
            // A page that moves without loading (a single-page app) shows here.
            if let Some(url) = browser.at(&id, webview.url().ok()) {
                browser.went(&id, url.as_str());
                event.url = Some(url.into());
            }
            tell(app, event);
        }
        Titled::Foreign => {}
        Titled::More => {
            if let Some(nonce) = nonce_in(title).and_then(|n| script::next(&n)) {
                let _ = webview.eval(nonce);
            }
        }
        Titled::Done(answer, kind) => {
            if let Some(next) = nonce_in(title).and_then(|n| script::next(&n)) {
                let _ = webview.eval(next);
            }
            browser.deliver(&label, Ok((answer, kind)));
        }
        Titled::Refused(refused) => {
            if let Some(end) = nonce_in(title).and_then(|n| script::end(&n)) {
                let _ = webview.eval(end);
            }
            browser.deliver(&label, Err(refused));
        }
    }
}

/// The nonce a title that carries a chunk names.
fn nonce_in(title: &str) -> Option<String> {
    title
        .strip_prefix(super::capture::TITLE_MARK)?
        .split(':')
        .next()
        .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounds_are_kept_on_screen_and_never_empty() {
        let b = Bounds {
            x: -100_000,
            y: 100_000,
            width: 0,
            height: 99_999,
        }
        .clamped();
        assert_eq!(
            b,
            Bounds {
                x: -32_768,
                y: 32_768,
                width: 1,
                height: 16_384
            }
        );
        let fine = Bounds {
            x: 10,
            y: 20,
            width: 800,
            height: 600,
        };
        assert_eq!(fine.clamped(), fine);
    }

    #[test]
    fn a_title_reads_as_it_is_written() {
        assert_eq!(
            short("Your bank\u{202E}moc.elpmaxe\u{2069} \n\u{200B} sign\u{7}in "),
            "Your bankmoc.elpmaxe sign in"
        );
        assert_eq!(short("\u{200F}\u{FEFF} \u{2060}"), "");
        assert_eq!(short(&"a".repeat(5000)).len(), MAX_TITLE);
        // The joiners that hold an emoji or a word together stay.
        assert_eq!(
            short("👩\u{200D}🚀 می\u{200C}خواهم"),
            "👩\u{200D}🚀 می\u{200C}خواهم"
        );
    }

    #[test]
    fn a_titles_nonce_is_read_back() {
        assert_eq!(
            nonce_in("kasten-capture:abc_-1:0:3:xyz").as_deref(),
            Some("abc_-1")
        );
        assert_eq!(nonce_in("A normal title"), None);
    }
}
