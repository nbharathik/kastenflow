//! Which files a Studio may hold and where. A path is written inside the project's folder:
//! `app/index.html`, `apps/reading/app.js`, `data/todo.json`. The part after `app/` or `apps/<name>/`
//! follows the rules of a smart page's folder (no hidden or odd names, no way out of the folder, a
//! fixed list of endings); the page's own data is `data/<key>.json` and nothing deeper.

use super::{APP_DIR, APPS_DIR, DATA_DIR};
use crate::error::{Error, Result};
use crate::smart::{MANIFEST_FILE as SMART_MANIFEST, check_path, is_text_file};

/// Which of a Studio's folders a file is in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    /// `app/`, the page the Studio opens on.
    App,
    /// `apps/<name>/`, a mini app.
    MiniApp,
    /// `data/`, what the page keeps by itself.
    Data,
}

fn refused(rel: &str, why: &str) -> Error {
    Error::Invalid(format!(
        "“{}” is not a file of a Studio: {why}",
        rel.escape_debug()
    ))
}

/// A mini app's folder name: lower-case letters, digits and `-`, up to 48.
pub fn app_name_ok(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 48
        && !name.starts_with('-')
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// A key of the page's own data: lower-case letters, digits, `-` and `_`, up to 64.
pub fn data_key_ok(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

/// The path of the data kept under `key`, or why the key is not one.
pub fn data_rel(key: &str) -> Result<String> {
    if !data_key_ok(key) {
        return Err(Error::Invalid(
            "A data key is 1 to 64 lower-case letters, digits, - or _".to_owned(),
        ));
    }
    Ok(format!("{DATA_DIR}/{key}.json"))
}

/// Where `rel` (a path inside the project's folder) is, when it is a file a Studio may hold.
pub fn check_rel(rel: &str) -> Result<Place> {
    let (place, inner) = if let Some(inner) = rel.strip_prefix("app/") {
        (Place::App, inner)
    } else if let Some(rest) = rel.strip_prefix("apps/") {
        let Some((name, inner)) = rest.split_once('/') else {
            return Err(refused(rel, "a mini app's file is apps/<name>/<file>"));
        };
        if !app_name_ok(name) {
            return Err(refused(
                rel,
                "a mini app's folder is 1 to 48 lower-case letters, digits or -",
            ));
        }
        (Place::MiniApp, inner)
    } else if let Some(inner) = rel.strip_prefix("data/") {
        (Place::Data, inner)
    } else {
        return Err(refused(
            rel,
            &format!("files go in {APP_DIR}/, {APPS_DIR}/<name>/ or {DATA_DIR}/"),
        ));
    };
    if inner == SMART_MANIFEST {
        return Err(refused(rel, "a smart page's manifest has no place here"));
    }
    check_path(inner)?;
    if place == Place::Data {
        let key = inner.strip_suffix(".json").unwrap_or("");
        if !data_key_ok(key) {
            return Err(refused(
                rel,
                "data is data/<key>.json, the key 1 to 64 lower-case letters, digits, - or _",
            ));
        }
    }
    Ok(place)
}

/// `check_rel` for a file that is written as text: html, js, css, json, svg or txt. A person adds
/// pictures.
pub fn check_text_file(rel: &str) -> Result<Place> {
    let place = check_rel(rel)?;
    let inner = match place {
        Place::App => rel.strip_prefix("app/"),
        Place::MiniApp => rel
            .strip_prefix("apps/")
            .and_then(|rest| rest.split_once('/'))
            .map(|(_, inner)| inner),
        Place::Data => rel.strip_prefix("data/"),
    }
    .unwrap_or(rel);
    if !is_text_file(inner) {
        return Err(refused(
            rel,
            "an agent writes html, js, css, json, svg and txt files; a person adds pictures",
        ));
    }
    Ok(place)
}

/// Where `rel` is when the frame may be served it: the page and the mini apps, never the data.
pub fn served_place(rel: &str) -> Option<Place> {
    match check_rel(rel) {
        Ok(place @ (Place::App | Place::MiniApp)) => Some(place),
        _ => None,
    }
}
