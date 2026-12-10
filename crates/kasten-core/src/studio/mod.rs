//! Studios: a project whose header says `kind: studio`, fixed when it is made. An agent writes the
//! whole of it as plain files in the project's folder (`app/` with an `index.html`, a stylesheet, a
//! script and a `manifest.json`, optional mini apps in `apps/<name>/`, and the page's own data in
//! `data/`), and the app runs them in a sandboxed frame behind a narrow bridge. This module holds
//! the contract: the file rules (`paths`), the manifest and what it lets a page read (`manifest`),
//! reading and writing the files (`files`) and the starters a person can begin from (`starters`).
//! The engine wraps these in changes (`Kasten::studio_*`).

mod files;
mod manifest;
mod paths;
mod starters;

#[cfg(test)]
mod tests;

pub use files::{StudioFile, StudioListing, StudioWritten};
pub(crate) use files::{
    check_new, check_write, code, list, read_bytes, read_manifest, write_new, write_one,
};
pub use manifest::{Grant, MiniApp, StudioManifest};
pub use paths::{Place, check_rel, check_text_file, data_key_ok, data_rel, served_place};
pub use starters::{STARTERS, starter_files};

use crate::frontmatter::{read_map, split};

/// The header key that says what kind of project this is.
pub const KIND_KEY: &str = "kind";
/// The value of that key for a Studio.
pub const KIND_STUDIO: &str = "studio";
/// The folder of the Studio's own page, inside the project's folder.
pub const APP_DIR: &str = "app";
/// The folder of the mini apps.
pub const APPS_DIR: &str = "apps";
/// The folder of the page's own data.
pub const DATA_DIR: &str = "data";
/// The manifest, as a path inside the project's folder.
pub const MANIFEST_FILE: &str = "app/manifest.json";
/// The page the Studio opens on, as a path inside the project's folder.
pub const INDEX_FILE: &str = "app/index.html";
/// The bridge version this app speaks.
pub const BRIDGE_VERSION: u32 = 1;
/// The most files a Studio's folders may hold in all.
pub const MAX_STUDIO_FILES: usize = 300;
/// The most one data value may hold, in bytes.
pub const MAX_DATA_BYTES: usize = 256 * 1024;

/// What the id of a Studio's frame starts with: the app knows a Studio by `studio_<folder>`, which
/// no note's id can be (a note's id has no underscore).
pub const OWNER_PREFIX: &str = "studio_";

/// The id the app knows the Studio in `folder` by; its error log is kept under it.
pub fn owner_id(folder: &str) -> String {
    format!("{OWNER_PREFIX}{folder}")
}

/// Whether the text of a project page says `kind: studio`.
pub fn is_studio_text(text: &str) -> bool {
    read_map(split(text).prefix)
        .ok()
        .and_then(|keys| {
            keys.get(KIND_KEY)
                .and_then(|value| value.as_str())
                .map(|value| value.trim() == KIND_STUDIO)
        })
        .unwrap_or(false)
}

/// Whether `folder` can be a project's folder name: what `slugify` leaves alone.
pub fn is_folder_name(folder: &str) -> bool {
    !folder.is_empty() && folder.len() <= 120 && crate::slug::slugify(folder) == folder
}

/// The project folder of a project page, `projects/<folder>/_project.md`.
pub fn folder_of_page(page: &str) -> Option<&str> {
    let mut parts = page.split('/');
    let (first, folder, file, rest) = (parts.next(), parts.next(), parts.next(), parts.next());
    match (first, folder, file, rest) {
        (Some("projects"), Some(folder), Some("_project.md"), None) if !folder.is_empty() => {
            Some(folder)
        }
        _ => None,
    }
}

/// The project page of a project folder.
pub fn page_of_folder(folder: &str) -> String {
    format!("projects/{folder}/_project.md")
}
