//! Find and replace across a page and its sub-pages, or in a project, a set
//! of pages or the whole vault: a preview that writes nothing, then one
//! replace that is one commit (see kasten-core's `engine/replace.rs`, which
//! keeps every guardrail).

use kasten_core::{
    FindSpec, Instant, NoteMatches, ReplaceRequest, ReplaceScope, Replaced, WideReplace,
};
use tauri::State;

use super::notes::{HUMAN, OpenVault};

/// The pages under `root` (an id or a path) that hold the text, at most
/// `max_notes` (200 by default).
#[tauri::command(async)]
pub fn find_under(
    state: State<'_, OpenVault>,
    root: String,
    spec: FindSpec,
    max_notes: Option<usize>,
) -> Result<Vec<NoteMatches>, String> {
    state.run(|k| k.find_under(&root, &spec, max_notes.unwrap_or(200)))
}

/// Replaces in the pages the preview listed, as one commit that undo takes
/// back; nothing is written if any page changed since the preview.
#[tauri::command(async)]
pub fn replace_under(
    state: State<'_, OpenVault>,
    request: ReplaceRequest,
) -> Result<Replaced, String> {
    state.run(|k| k.replace_under(&HUMAN, &request, Instant::now()))
}

/// `find_under` in a project, a set of pages or the whole vault.
#[tauri::command(async)]
pub fn find_within(
    state: State<'_, OpenVault>,
    scope: ReplaceScope,
    spec: FindSpec,
    max_notes: Option<usize>,
) -> Result<Vec<NoteMatches>, String> {
    state.run(|k| k.find_within(&scope, &spec, max_notes.unwrap_or(200)))
}

/// `replace_under` for what `find_within` showed.
#[tauri::command(async)]
pub fn replace_within(
    state: State<'_, OpenVault>,
    request: WideReplace,
) -> Result<Replaced, String> {
    state.run(|k| k.replace_within(&HUMAN, &request, Instant::now()))
}
