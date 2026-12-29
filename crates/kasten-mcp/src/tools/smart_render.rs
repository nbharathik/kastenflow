//! `smart_render`: a picture of a smart page with what stood on it and the
//! errors it made. Where no picture can be taken it is no error: the answer
//! says why, what the page is made of, and the errors the app kept.

use std::sync::atomic::AtomicBool;

use kasten_core::smart::{INDEX_FILE, visible_text};
use kasten_core::{Error, Kasten, NoteFile, Result};
use serde_json::{Value, json};

use super::smart::smart_page;
use super::{Called, smart_data, smart_errors};
use crate::params_smart::{RenderTheme, SmartRenderArgs};

/// The most of the page's written words the description carries.
const WORDS: usize = 1500;

/// The view asked for and the file it shows, when it has one of its own.
fn view_of(
    k: &Kasten,
    note: &NoteFile,
    asked: Option<&str>,
) -> Result<Option<(String, Option<String>)>> {
    let Some(name) = asked.map(str::trim).filter(|v| !v.is_empty()) else {
        return Ok(None);
    };
    let views = k
        .smart_manifest(&note.meta.path)?
        .map(|m| m.views)
        .unwrap_or_default();
    if let Some(view) = views.get(name) {
        return Ok(Some((name.to_owned(), view.entry.clone())));
    }
    let names: Vec<&str> = views.keys().map(String::as_str).collect();
    Err(Error::Invalid(format!(
        "The page “{}” has no view called “{name}”. {}",
        note.meta.title,
        if names.is_empty() {
            "It has no named views.".to_owned()
        } else {
            format!("Its views are: {}", names.join(", "))
        }
    )))
}

/// The page told from its files, for where it cannot be seen.
fn described(k: &Kasten, note: &NoteFile, entry: Option<&str>) -> Result<Value> {
    let path = &note.meta.path;
    let listing = k.smart_read(path)?;
    let words = k
        .smart_file(path, entry.unwrap_or(INDEX_FILE))
        .ok()
        .and_then(|f| f.text().map(visible_text))
        .unwrap_or_default();
    let files: Vec<Value> = listing
        .files
        .iter()
        .take(50)
        .map(|f| json!({ "path": f.path, "size": f.size }))
        .collect();
    let queries: Vec<Value> = listing
        .manifest
        .iter()
        .flat_map(|manifest| &manifest.queries)
        .map(|(name, spec)| match smart_data::rows(k, spec) {
            Ok((_, found)) => json!({ "name": name, "tag": spec.tag, "notes": found.len() }),
            Err(err) => json!({ "name": name, "tag": spec.tag, "error": err.to_string() }),
        })
        .collect();
    Ok(
        json!({ "words": words.chars().take(WORDS).collect::<String>(), "files": files, "queries": queries }),
    )
}

fn not_drawn(k: &Kasten, note: &NoteFile, entry: Option<&str>, reason: &str) -> Result<Called> {
    Ok(Called::plain(json!({
        "page": note.meta.path,
        "drawn": false,
        "reason": reason,
        "next": "smart_check says what is wrong with the files, and errorsInApp holds what the page reported while it was open in the app. Tell the user that you have not seen the page.",
        "description": described(k, note, entry)?,
        "errorsInApp": smart_errors::recent(k, note),
    })))
}

#[cfg(feature = "render")]
pub(crate) fn smart_render(
    k: &Kasten,
    a: SmartRenderArgs,
    cancel: Option<&AtomicBool>,
) -> Result<Called> {
    use crate::smart_draw::{Look, draw};

    let note = smart_page(k, &a.page)?;
    let view = view_of(k, &note, a.view.as_deref())?;
    let look = Look {
        view,
        width: a.width,
        height: a.height,
        dark: a.theme.unwrap_or_default() == RenderTheme::Dark,
    };
    let drawing = match draw(k, &note, &look, cancel) {
        Ok(drawing) => drawing,
        Err(reason) => {
            let entry = look.view.as_ref().and_then(|(_, entry)| entry.as_deref());
            return not_drawn(k, &note, entry, &reason);
        }
    };
    let said = drawing.said;
    let mut value = json!({
        "page": note.meta.path,
        "drawn": true,
        "width": drawing.width,
        "height": drawing.height,
        "pageHeight": said.height,
        "theme": if look.dark { "dark" } else { "light" },
        "title": said.title,
        "text": said.text,
        "errors": said.errors,
    });
    if let Some((name, _)) = &look.view {
        value["view"] = json!(name);
    }
    if said.cut {
        value["textCut"] = json!(true);
    }
    if !said.left.is_empty() {
        value["notLoaded"] = json!(said.left);
    }
    if !said.writes.is_empty() {
        value["triedToChange"] = json!(said.writes);
        value["triedToChangeNote"] = json!(
            "The page asked for these changes by itself, before anyone pressed anything. Nothing was changed here; in the app it would be, so make them wait for a press"
        );
    }
    Ok(Called {
        value,
        images: vec![slides_core::agent::Image {
            mime: "image/png".to_owned(),
            bytes: drawing.png,
        }],
    })
}

/// A program without the browser part says so and tells what it can.
#[cfg(not(feature = "render"))]
pub(crate) fn smart_render(
    k: &Kasten,
    a: SmartRenderArgs,
    _: Option<&AtomicBool>,
) -> Result<Called> {
    let note = smart_page(k, &a.page)?;
    let view = view_of(k, &note, a.view.as_deref())?;
    // Read here so that what was asked for is checked the same in both programs.
    let _ = (
        a.width,
        a.height,
        a.theme.unwrap_or_default() == RenderTheme::Dark,
    );
    let entry = view.as_ref().and_then(|(_, entry)| entry.as_deref());
    not_drawn(
        k,
        &note,
        entry,
        "This program does not draw smart pages. The kasten-mcp program from the command-line download does, where Chrome, Chromium or Edge is installed; the user sees the page in KastenFlow.",
    )
}
