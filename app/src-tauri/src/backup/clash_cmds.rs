//! Pages that two computers changed in the same place: the list of them, one
//! of them with all that differs, and the choice that settles it. Each is one
//! kasten-core op; nothing here touches vault files. The window's side is
//! `app/src/lib/vault/sync-types.ts`.

use kasten_core::Instant;
use kasten_core::clashes::{Clash, ClashSide, ClashView, Settled};
use kasten_core::history::Actor;
use tauri::{AppHandle, Emitter, State};

use super::blocking;
use crate::closing::MAIN;
use crate::commands::notes::OpenVault;

/// Every page and file with another version beside it that waits for a choice.
#[tauri::command]
pub async fn clashes(state: State<'_, OpenVault>) -> Result<Vec<Clash>, String> {
    let kasten = state.require()?;
    blocking(move || kasten.clashes().map_err(|e| e.to_string())).await
}

/// The clash of the version at `copy`, place by place.
#[tauri::command]
pub async fn clash(state: State<'_, OpenVault>, copy: String) -> Result<ClashView, String> {
    let kasten = state.require()?;
    blocking(move || kasten.clash(&copy).map_err(|e| e.to_string())).await
}

/// Settles a clash with one choice for each place that differs. The hashes
/// are those of `clash`: when either file changed since, nothing is written.
#[tauri::command]
pub async fn settle_clash(
    app: AppHandle,
    state: State<'_, OpenVault>,
    copy: String,
    mine_hash: String,
    theirs_hash: String,
    choices: Vec<ClashSide>,
) -> Result<Settled, String> {
    let kasten = state.require()?;
    let settled = blocking(move || {
        kasten
            .settle_clash(
                &Actor::Human,
                &copy,
                &mine_hash,
                &theirs_hash,
                &choices,
                Instant::now(),
            )
            .map_err(|e| e.to_string())
    })
    .await?;
    // The window that asked reads both files again itself: told of a change, it
    // would say that somebody else made it.
    let _ = app.emit_to(MAIN, "vault-committed", kasten_core::Tick::default());
    Ok(settled)
}
