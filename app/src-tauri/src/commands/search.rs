//! Tauri commands for the search box and the search view.

use kasten_core::{FindRequest, FoundNotes, OldText, OldTextState, Passage};
use tauri::State;

use super::notes::OpenVault;

/// The notes that fit what was typed, with what to light in them.
#[tauri::command(async)]
pub fn find_notes(state: State<'_, OpenVault>, request: FindRequest) -> Result<FoundNotes, String> {
    state.run(|k| k.find_notes(&request))
}

/// The matching places inside one note.
#[tauri::command(async)]
pub fn find_passages(
    state: State<'_, OpenVault>,
    path: String,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<Passage>, String> {
    state.run(|k| k.find_passages(&path, &query, limit.unwrap_or(20)))
}

/// Text that was removed from notes and is still in history.
#[tauri::command(async)]
pub fn search_old_text(
    state: State<'_, OpenVault>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<OldText>, String> {
    state.run(|k| k.search_old_text(&query, limit.unwrap_or(30)))
}

#[tauri::command(async)]
pub fn old_text_state(state: State<'_, OpenVault>) -> Result<OldTextState, String> {
    state.run(|k| k.old_text_state())
}

#[tauri::command(async)]
pub fn set_old_text(state: State<'_, OpenVault>, on: bool) -> Result<OldTextState, String> {
    state.run(|k| k.set_old_text(on))
}
