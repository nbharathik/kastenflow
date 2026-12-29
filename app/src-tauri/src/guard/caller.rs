//! Who made a call, as far as the web view says. A smart page's sandboxed frame
//! sits inside the main web view, so the view's label (`main`) and its address
//! (`own_page`) are the same for the frame's calls as for the window's own. The
//! one thing that differs is the `Origin` the view sends with the call: the
//! app's own page sends its own origin, a sandboxed frame sends `null`, and a
//! page served by the `smart` scheme sends that scheme's.

use tauri::Url;
use tauri::http::HeaderMap;
use tauri::http::header::ORIGIN;

use super::{may_call, own_page};

/// The `Origin` a call carried, as text. None when it carried none (the call
/// did not come over a request that has one). Two of them, or one that is not
/// text, come back as a word that is no origin of the app's own.
pub(super) fn origin_of_call(headers: &HeaderMap) -> Option<String> {
    let mut all = headers.get_all(ORIGIN).iter();
    let first = all.next()?;
    if all.next().is_some() {
        return Some("multiple".to_owned());
    }
    Some(
        first
            .to_str()
            .map_or_else(|_| "unreadable".to_owned(), str::to_owned),
    )
}

/// Whether a call to `command` from the web view named `window` may be
/// answered: the window may call it (`may_call`), and the call came from the
/// app's own origin. A call with no origin to read is left to the window's
/// rules alone.
pub(super) fn caller_allowed(window: &str, origin: Option<&str>, command: &str) -> bool {
    may_call(window, command) && origin.is_none_or(own_origin)
}

/// Whether `origin` (`scheme://host[:port]`, or `null`) is the app's own page's.
pub(crate) fn own_origin(origin: &str) -> bool {
    Url::parse(origin).is_ok_and(|url| url.scheme() != "about" && own_page(&url))
}
