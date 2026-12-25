//! PDFs in `sources/` and their highlights, through
//! kasten-core. An imported PDF comes as the request's raw body and goes to
//! the reader as raw bytes, as pasted files do, not as JSON.

use kasten_core::sources::{
    Highlight, HighlightEdit, NewHighlight, ReadAgain, SourceHighlights, SourceInfo,
};
use kasten_core::{Instant, NoteFile, SourceChapter, SourceNotes, SourceRenamed};
use tauri::State;
use tauri::ipc::{InvokeBody, Request, Response};

use super::assets::percent_decode;
use super::notes::{HUMAN, OpenVault};

/// Keeps the request's body as a PDF in `sources/` and returns its vault
/// path. Its name comes in the `x-name` header, percent-encoded.
#[tauri::command(async)]
pub fn import_source(state: State<'_, OpenVault>, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The PDF's bytes did not arrive".into());
    };
    let name = request
        .headers()
        .get("x-name")
        .and_then(|value| value.to_str().ok())
        .and_then(percent_decode)
        .ok_or("The PDF's name did not arrive")?;
    state.run(|k| k.import_source(&HUMAN, &name, bytes, Instant::now()))
}

/// A source's bytes, for the reader.
#[tauri::command(async)]
pub fn read_source(state: State<'_, OpenVault>, path: String) -> Result<Response, String> {
    state.run(|k| k.read_source(&path)).map(Response::new)
}

#[tauri::command(async)]
pub fn list_sources(state: State<'_, OpenVault>) -> Result<Vec<SourceInfo>, String> {
    state.run(|k| k.sources())
}

#[tauri::command(async)]
pub fn source_highlights(
    state: State<'_, OpenVault>,
    source: String,
) -> Result<Vec<Highlight>, String> {
    state.run(|k| k.highlights(&source))
}

#[tauri::command(async)]
pub fn all_highlights(state: State<'_, OpenVault>) -> Result<Vec<SourceHighlights>, String> {
    state.run(|k| k.all_highlights())
}

#[tauri::command(async)]
pub fn add_highlight(
    state: State<'_, OpenVault>,
    source: String,
    highlight: NewHighlight,
) -> Result<Highlight, String> {
    state.run(|k| k.add_highlight(&HUMAN, &source, &highlight, Instant::now()))
}

#[tauri::command(async)]
pub fn edit_highlight(
    state: State<'_, OpenVault>,
    source: String,
    id: String,
    edit: HighlightEdit,
) -> Result<Highlight, String> {
    state.run(|k| k.edit_highlight(&HUMAN, &source, &id, &edit, Instant::now()))
}

#[tauri::command(async)]
pub fn remove_highlight(
    state: State<'_, OpenVault>,
    source: String,
    id: String,
) -> Result<(), String> {
    state.run(|k| k.remove_highlight(&HUMAN, &source, &id, Instant::now()))
}

/// The highlight's card, made on first asking. `date` is the person's day,
/// for the card's template placeholders.
#[tauri::command(async)]
pub fn highlight_card(
    state: State<'_, OpenVault>,
    source: String,
    id: String,
    date: String,
) -> Result<NoteFile, String> {
    state.run(|k| k.highlight_card(&HUMAN, &source, &id, &date, Instant::now()))
}

/// The PDF's highlights on a page of notes, or the new ones added to it.
/// `chapters` is the PDF's outline as the reader shows it.
#[tauri::command(async)]
pub fn source_notes(
    state: State<'_, OpenVault>,
    source: String,
    chapters: Vec<SourceChapter>,
    date: String,
) -> Result<SourceNotes, String> {
    state.run(|k| k.source_notes(&HUMAN, &source, &chapters, &date, Instant::now()))
}

/// Several highlights in one change; `linked` makes them the parts of one
/// passage that runs over pages.
#[tauri::command(async)]
pub fn add_highlights(
    state: State<'_, OpenVault>,
    source: String,
    highlights: Vec<NewHighlight>,
    linked: bool,
) -> Result<Vec<Highlight>, String> {
    state.run(|k| k.add_highlights(&HUMAN, &source, &highlights, linked, Instant::now()))
}

/// Highlights that were just removed, back as they were.
#[tauri::command(async)]
pub fn put_back_highlights(
    state: State<'_, OpenVault>,
    source: String,
    highlights: Vec<Highlight>,
) -> Result<(), String> {
    state.run(|k| k.put_back_highlights(&HUMAN, &source, &highlights, Instant::now()))
}

/// Quotes read again from the PDF, taken over where only spaces and hyphens
/// differ; every highlight comes back.
#[tauri::command(async)]
pub fn reread_highlights(
    state: State<'_, OpenVault>,
    source: String,
    texts: Vec<ReadAgain>,
) -> Result<Vec<Highlight>, String> {
    state.run(|k| k.reread_highlights(&HUMAN, &source, &texts, Instant::now()))
}

#[tauri::command(async)]
pub fn rename_source(
    state: State<'_, OpenVault>,
    source: String,
    title: String,
) -> Result<SourceRenamed, String> {
    state.run(|k| k.rename_source(&HUMAN, &source, &title, Instant::now()))
}

#[tauri::command(async)]
pub fn trash_source(state: State<'_, OpenVault>, source: String) -> Result<String, String> {
    state.run(|k| k.trash_source(&HUMAN, &source, Instant::now()))
}

#[tauri::command(async)]
pub fn restore_source(state: State<'_, OpenVault>, trashed: String) -> Result<String, String> {
    state.run(|k| k.restore_source(&HUMAN, &trashed))
}
