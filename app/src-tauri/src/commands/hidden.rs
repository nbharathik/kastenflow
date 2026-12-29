//! What is hidden from AI, in the window: the choices with everything they
//! hide, and the switch. Only a person hides something or shows it again:
//! these commands run as the person, and no agent tool reaches them.

use std::collections::BTreeMap;

use kasten_core::history::Actor;
use kasten_core::{Instant, NoteFile};
use serde::Serialize;
use tauri::State;

use super::notes::OpenVault;

/// What is hidden from AI, as the window receives it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HiddenView {
    /// The choices made, by path.
    pub choices: BTreeMap<String, bool>,
    /// Every page, deck, board and diagram that is hidden.
    pub paths: Vec<String>,
}

/// The choices made, and everything that is hidden by them.
#[tauri::command(async)]
pub fn hidden_from_ai(state: State<'_, OpenVault>) -> Result<HiddenView, String> {
    state.run(|k| {
        let hidden = k.hidden_from_ai()?;
        Ok(HiddenView {
            choices: hidden.choices,
            paths: hidden.paths,
        })
    })
}

/// Hides what is at `path`, shows it, or (`None`) leaves it to what it is in.
/// Gives the page back when the choice is kept in one.
#[tauri::command(async)]
pub fn set_hidden_from_ai(
    state: State<'_, OpenVault>,
    path: String,
    hidden: Option<bool>,
) -> Result<Option<NoteFile>, String> {
    state.run(|k| k.set_hidden_from_ai(&Actor::Human, &path, hidden, Instant::now()))
}
