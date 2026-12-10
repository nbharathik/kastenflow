//! The scripts and notes saved beside a deck, for the Slides editor's Scripts panel: listing them, saving one as a
//! person (one commit that Undo takes back), and applying what a script returned when the person pressed Run (the
//! script itself runs in the window's sandbox, never here). Every write goes through the vault's ops.

use kasten_core::Instant;
use kasten_core::deck::{ScriptFile, ScriptWritten};
use kasten_core::history::Actor;
use serde_json::Value;
use tauri::State;

use super::notes::OpenVault;

/// The scripts and notes saved beside the deck at `deck`, with the hash each is saved against.
#[tauri::command(async)]
pub fn deck_scripts_list(
    state: State<'_, OpenVault>,
    deck: String,
) -> Result<Vec<ScriptFile>, String> {
    state.run(|k| k.deck_scripts(&deck))
}

/// Saves a script or note beside the deck. `base` is the hash it was read with; none for a new file.
#[tauri::command(async)]
pub fn deck_script_save(
    state: State<'_, OpenVault>,
    deck: String,
    file: String,
    text: String,
    base: Option<String>,
) -> Result<ScriptWritten, String> {
    state.run(|k| {
        k.deck_script_write(
            &Actor::Human,
            &deck,
            &file,
            &text,
            Some(base.as_deref().unwrap_or("")),
            Instant::now(),
        )
    })
}

/// Applies the slide steps a script returned to the deck: replaces only the slides the script made before and nobody
/// changed since, as one commit labelled "Script: <name>". `at` is when the script ran.
#[tauri::command(async)]
pub fn deck_script_apply(
    state: State<'_, OpenVault>,
    deck: String,
    script: String,
    steps: Value,
    at: u64,
) -> Result<Value, String> {
    state.run(|k| {
        k.commit_edits()?;
        kasten_mcp::decks::scripts::apply_as_person(k, &deck, &script, &steps, at, Instant::now())
    })
}
