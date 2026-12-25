//! A smart page as one text: its files, the kit and the answers it gets, put
//! into the page around it (`door.html`), which builds the page in the browser.

use std::collections::BTreeMap;

use kasten_core::smart::{DEFAULT_KIT, INDEX_FILE, MAX_FILE_BYTES};
use kasten_core::{Kasten, NoteFile};
use serde_json::{Value, json};

const DOOR: &str = include_str!("door.html");
const DOOR_JS: &str = include_str!("door.js");
const WATCH_JS: &str = include_str!("watch.js");

/// How long a page may say nothing before it counts as held up by its code.
const SILENT_MS: u32 = 4_000;
/// How long a page that never comes to rest is waited for.
const MOST_MS: u32 = 4_000;

macro_rules! kit {
    ($($path:literal),+ $(,)?) => {
        [$(($path, include_str!(concat!("../../../../app/src/smart-kit/", $path)))),+]
    };
}

/// The kit as the app serves it; `closed.js` runs first in every page.
pub(super) const KIT: [(&str, &str); 19] = kit![
    "kit.css",
    "kit-visual.css",
    "kit.js",
    "lib/dom.js",
    "lib/dates.js",
    "lib/format.js",
    "lib/keys.js",
    "lib/ui.js",
    "components/countdown.js",
    "components/gallery.js",
    "components/table.js",
    "components/stat.js",
    "components/legend.js",
    "components/charts.js",
    "components/timeline.js",
    "components/kanban.js",
    "components/calendar.js",
    "components/map.js",
    "data/world-110m.js",
];
/// The closing script as the app serves it: its three parts, one after the other.
pub(super) const CLOSED: &str = concat!(
    include_str!("../../../../app/src/smart-kit/lib/closed.js"),
    include_str!("../../../../app/src/smart-kit/lib/closed-html.js"),
    include_str!("../../../../app/src/smart-kit/lib/closed-tools.js"),
);

pub(super) struct Page {
    entry: String,
    texts: BTreeMap<String, String>,
    pictures: BTreeMap<String, String>,
}

/// The kind of picture a file is, by its ending.
fn picture_kind(path: &str) -> Option<&'static str> {
    match path.rsplit_once('.')?.1.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

/// `value` as JSON that can stand inside a script element.
fn inside(value: &Value) -> String {
    value.to_string().replace('<', "\\u003c")
}

impl Page {
    pub fn load(k: &Kasten, note: &NoteFile, entry: Option<&str>) -> Result<Page, String> {
        let path = &note.meta.path;
        let listing = k.smart_read(path).map_err(|e| e.to_string())?;
        let mut page = Page {
            entry: entry.unwrap_or(INDEX_FILE).to_owned(),
            texts: BTreeMap::new(),
            pictures: BTreeMap::new(),
        };
        let veil = k.veil();
        // What does not count as a page's file is not served in the app, and not here.
        for file in listing
            .files
            .iter()
            .filter(|f| f.allowed && f.size <= MAX_FILE_BYTES)
        {
            let Ok(bytes) = k.smart_file(path, &file.path) else {
                continue;
            };
            if let Some(kind) = picture_kind(&file.path) {
                let data = slides_core::agent::base64_encode(&bytes.bytes);
                page.pictures
                    .insert(file.path.clone(), format!("data:{kind};base64,{data}"));
            } else if let Some(text) = bytes.text() {
                // The names of hidden pages stay out of the picture (`answers.rs`).
                page.texts
                    .insert(file.path.clone(), veil.clean_text(text, false));
            }
        }
        if !page.texts.contains_key(&page.entry) {
            return Err(format!(
                "The page has no {}, so there is nothing to draw.",
                page.entry
            ));
        }
        Ok(page)
    }

    #[cfg(test)]
    pub fn of(texts: &[(&str, &str)]) -> Page {
        Page {
            entry: INDEX_FILE.to_owned(),
            texts: texts
                .iter()
                .map(|(path, text)| ((*path).to_owned(), (*text).to_owned()))
                .collect(),
            pictures: BTreeMap::new(),
        }
    }

    /// The text the browser is given. `last` says that nothing more will be looked up.
    pub fn html(&self, init: &Value, answers: &BTreeMap<String, Value>, last: bool) -> String {
        let give = json!({
            "entry": self.entry,
            "texts": self.texts,
            "pictures": self.pictures,
            "kit": KIT.iter().copied().collect::<BTreeMap<_, _>>(),
            "kitVersion": DEFAULT_KIT,
            "closed": CLOSED,
            "watch": WATCH_JS,
            "init": init,
            "answers": answers,
            "last": last,
            "silent": SILENT_MS,
            "most": MOST_MS,
        });
        // The program's own script first: what the page's files hold is never looked at for a place to fill.
        DOOR.replacen("__DOOR__", DOOR_JS, 1)
            .replacen("__GIVE__", &inside(&give), 1)
    }
}
