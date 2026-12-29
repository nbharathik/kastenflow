//! The person's own maths commands: one text file, carried to and from the vault's ops.

use kasten_core::Instant;
use kasten_core::latex::{MathMacros, MathMacrosSaved};
use tauri::State;

use super::notes::{HUMAN, OpenVault};

/// The commands as they are on disk; empty when there are none.
#[tauri::command(async)]
pub fn math_macros(state: State<'_, OpenVault>) -> Result<MathMacros, String> {
    state.run(|k| k.math_macros())
}

/// Keeps `text`, written against the file with `base_hash`.
#[tauri::command(async)]
pub fn save_math_macros(
    state: State<'_, OpenVault>,
    base_hash: String,
    text: String,
) -> Result<MathMacrosSaved, String> {
    state.run(|k| k.save_math_macros(&HUMAN, &base_hash, &text, Instant::now()))
}
