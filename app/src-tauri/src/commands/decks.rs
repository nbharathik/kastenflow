//! Slide decks: listing, reading and the saves the Slides editor makes.
//! The deck's text is the editor's own; the commands only carry it to and
//! from the vault's ops.

use std::time::Duration;

use kasten_core::deck::{DeckFile, DeckSaved, LayoutFile, LayoutInfo, LayoutSaved};
use kasten_core::{
    DeckInfo, DeckMoved, DecksSaved, Instant, SaveDecksRequest, SlideQuery, SlidesFound,
};
use tauri::State;

use super::notes::{HUMAN, OpenVault};

#[tauri::command(async)]
pub fn list_decks(state: State<'_, OpenVault>) -> Result<Vec<DeckInfo>, String> {
    state.run(|k| k.decks())
}

/// How long one search of slides may read decks that changed before it answers with what it has.
const SLIDES_BUDGET: Duration = Duration::from_millis(60);

/// The slides of every deck that hold the words asked for, by deck, the best first. `waiting` says how many
/// decks are not read yet: the window asks again until none are.
#[tauri::command(async)]
pub fn search_slides(state: State<'_, OpenVault>, ask: SlideQuery) -> Result<SlidesFound, String> {
    state.run(|k| k.search_slides(&ask, SLIDES_BUDGET))
}

/// The deck at `path` with the hash a save must bring back.
#[tauri::command(async)]
pub fn read_deck(state: State<'_, OpenVault>, path: String) -> Result<DeckFile, String> {
    state.run(|k| k.deck(&path))
}

/// The bibliography the citations of decks are looked up in: the text of
/// every `.bib` file in the vault, one after another.
#[tauri::command(async)]
pub fn references(state: State<'_, OpenVault>) -> Result<String, String> {
    state.run(|k| k.references())
}

/// Creates a deck holding `text` (made by the editor's engine) in `project`
/// or the library; returns its path. A duplicate names the deck it is a copy of (`copy_scripts_from`): the
/// scripts saved beside that deck are copied beside the new one, so the slides' script marks still lead somewhere.
#[tauri::command(async)]
pub fn create_deck(
    state: State<'_, OpenVault>,
    title: String,
    project: Option<String>,
    text: String,
    copy_scripts_from: Option<String>,
) -> Result<String, String> {
    state.run(|k| {
        let now = Instant::now();
        let path = k.create_deck(&HUMAN, &title, project.as_deref(), &text, now)?;
        if let Some(from) = copy_scripts_from.as_deref() {
            k.copy_deck_scripts(&HUMAN, from, &path, now)?;
        }
        Ok(path)
    })
}

/// Moves a deck into `project`, or with None into the library, with its scripts, its versions and the links to it.
#[tauri::command(async)]
pub fn move_deck(
    state: State<'_, OpenVault>,
    path: String,
    project: Option<String>,
) -> Result<DeckMoved, String> {
    state.run(|k| k.move_deck(&HUMAN, &path, project.as_deref(), Instant::now()))
}

/// Saves the editor's deck if the file is still the one it read; if not,
/// the text goes to a copy beside it and the file is left alone.
#[tauri::command(async)]
pub fn save_deck(
    state: State<'_, OpenVault>,
    path: String,
    text: String,
    base_hash: String,
) -> Result<DeckSaved, String> {
    state.run(|k| k.save_deck(&HUMAN, &path, &text, &base_hash, Instant::now()))
}

/// Saves several decks together: all or none, in one commit that Undo takes back whole. Every deck must
/// still be as it was when its new text was worked out (`base_hash`), or nothing is written.
#[tauri::command(async)]
pub fn save_decks(
    state: State<'_, OpenVault>,
    request: SaveDecksRequest,
) -> Result<DecksSaved, String> {
    state.run(|k| k.save_decks(&HUMAN, &request, Instant::now()))
}

/// The slide templates of the vault (`templates/slides/`), by title. They are decks to read and save
/// like any, and are not among `list_decks`.
#[tauri::command(async)]
pub fn list_deck_templates(state: State<'_, OpenVault>) -> Result<Vec<DeckInfo>, String> {
    state.run(|k| k.deck_templates())
}

/// Saves a deck's look as a template in `templates/slides/`, holding `text` (made by the editor's
/// engine); returns its path.
#[tauri::command(async)]
pub fn create_deck_template(
    state: State<'_, OpenVault>,
    title: String,
    text: String,
) -> Result<String, String> {
    state.run(|k| k.create_deck_template(&HUMAN, &title, &text, Instant::now()))
}

/// The layouts kept for every deck (`templates/layouts/`), by name.
#[tauri::command(async)]
pub fn list_layout_library(state: State<'_, OpenVault>) -> Result<Vec<LayoutInfo>, String> {
    state.run(|k| k.layout_library())
}

/// One library layout as the file holds it.
#[tauri::command(async)]
pub fn read_library_layout(
    state: State<'_, OpenVault>,
    path: String,
) -> Result<LayoutFile, String> {
    state.run(|k| k.library_layout(&path))
}

/// Keeps a layout (the editor writes `text`) in the library: a file with the same id is replaced.
#[tauri::command(async)]
pub fn save_library_layout(
    state: State<'_, OpenVault>,
    text: String,
) -> Result<LayoutSaved, String> {
    state.run(|k| k.save_library_layout(&HUMAN, &text, Instant::now()))
}

/// Takes a layout out of the library by moving its file to the trash; returns where it went.
#[tauri::command(async)]
pub fn remove_library_layout(state: State<'_, OpenVault>, path: String) -> Result<String, String> {
    state.run(|k| k.remove_library_layout(&HUMAN, &path, Instant::now()))
}

/// Puts a trashed deck back; returns where it went.
#[tauri::command(async)]
pub fn restore_deck(state: State<'_, OpenVault>, trashed: String) -> Result<String, String> {
    state.run(|k| k.restore_deck(&HUMAN, &trashed))
}
