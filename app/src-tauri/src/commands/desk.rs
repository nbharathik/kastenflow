//! The person's own arrangement of the vault: favourites, pins, the order of
//! the projects and the tab sets, the same on each of their computers.

use kasten_core::history::Actor;
use kasten_core::{Instant, vault_id_at};
use serde_json::{Map, Value};
use tauri::State;

use super::notes::OpenVault;

/// The vault's name on this computer, which stays when its folder is moved.
#[tauri::command(async)]
pub fn vault_id(state: State<'_, OpenVault>) -> Result<String, String> {
    // Without waiting for a change underway: the window opens on this.
    state.run(|kasten| match vault_id_at(kasten.root()) {
        Some(id) => Ok(id),
        None => kasten.vault_id(),
    })
}

/// Brings the window's lists together with the vault's. `was`: what the
/// window had from here last; `now`: what it has.
#[tauri::command(async)]
pub fn join_desk(
    state: State<'_, OpenVault>,
    was: Map<String, Value>,
    now: Map<String, Value>,
) -> Result<Map<String, Value>, String> {
    state.run(|kasten| kasten.join_desk(&Actor::Human, &was, &now, Instant::now()))
}
