//! The door of a smart page or a Studio: `…/<frame>/door/<page id>/<file>`, a
//! small page of the app's own that the window's frame loads, and that shows
//! the page itself in a frame inside. The window's policy lets a frame go to
//! web addresses, so a page in a frame of the window could lead itself to one
//! with a person's words in it. What the inner frame may open is up to the
//! door's policy, and that names this scheme alone. The door hands messages
//! through and tells the window how often the page loaded (`door.html`).

use super::page::plausible_id;
use kasten_core::smart::is_allowed_path;

/// What the door is called in an address, beside `kit`.
pub const SEGMENT: &str = "door";

const PAGE: &str = include_str!("../../../src/smart-kit/door.html");

/// The policy of a door's answer: the one script and the one style that carry
/// its word, frames from `base` (`smart://localhost`, or its form on Windows),
/// and nothing else.
fn policy(word: &str, base: &str) -> String {
    format!(
        "default-src 'none'; script-src 'nonce-{word}'; style-src 'nonce-{word}'; frame-src {base}; connect-src 'none'; webrtc 'block'; base-uri 'none'; form-action 'none'"
    )
}

/// The door for `rest` (`door/<page id>/<file…>`, the parts of an address after
/// the frame's secret) as HTML and its policy; none when the address names
/// another page than the frame's (`owner`) or what is no page of HTML. Whether
/// the file is there is found when the inner frame asks for it.
pub fn page(rest: &[String], owner: &str, base: &str, frame: &str) -> Option<(String, String)> {
    let [_, id, file @ ..] = rest else {
        return None;
    };
    let rel = file.join("/");
    let served = if crate::studio::folder_of_owner(owner).is_some() {
        kasten_core::studio::served_place(&rel).is_some()
    } else {
        plausible_id(id) && is_allowed_path(&rel)
    };
    if id != owner || !served || !rel.to_ascii_lowercase().ends_with(".html") {
        return None;
    }
    // Without a random word nothing is served: a known one would open the frame.
    let word = super::runtime::new_nonce().ok()?;
    let path: Vec<String> = file.iter().map(|part| encoded(part)).collect();
    let address = format!("{base}/{frame}/{}/{}", encoded(id), path.join("/"));
    Some((
        PAGE.replace("{nonce}", &word).replace("{page}", &address),
        policy(&word, base),
    ))
}

/// One part of a path with everything but plain letters percent-encoded, so it
/// can neither become two parts nor end the attribute it is written into.
fn encoded(part: &str) -> String {
    part.bytes()
        .map(|b| match b {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                char::from(b).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}
