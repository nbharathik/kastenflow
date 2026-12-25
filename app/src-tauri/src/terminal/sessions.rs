//! The commands the window calls about what an agent did: its sessions, their
//! changes, taking them back, and bringing a copy's changes in. Each is the
//! core's own, and the window hears that the session changed. They work with
//! the terminal turned off too: what was done can always be undone.

use std::collections::BTreeMap;

use kasten_core::Instant;
use kasten_core::guard::{CopyPick, CopyReport, GuardReport, GuardSession, GuardUndone};
use tauri::{AppHandle, State};

use super::tell;
use crate::open_vault::OpenVault;

#[tauri::command(async)]
pub fn terminal_sessions(vault: State<'_, OpenVault>) -> Result<Vec<GuardSession>, String> {
    vault.run(|k| Ok(k.guard_sessions()))
}

#[tauri::command(async)]
pub fn terminal_report(
    vault: State<'_, OpenVault>,
    session: String,
) -> Result<GuardReport, String> {
    vault.run(|k| k.guard_report(&session))
}

#[tauri::command(async)]
pub fn terminal_undo_all(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    session: String,
) -> Result<GuardUndone, String> {
    let undone = vault.run(|k| k.guard_undo_all(&session, Instant::now()));
    tell(&app, &session);
    undone
}

#[tauri::command(async)]
pub fn terminal_keep(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    session: String,
    commits: Vec<String>,
) -> Result<(), String> {
    vault.run(|k| k.guard_keep(&session, &commits))?;
    tell(&app, &session);
    Ok(())
}

#[tauri::command(async)]
pub fn terminal_copy_report(
    vault: State<'_, OpenVault>,
    session: String,
) -> Result<CopyReport, String> {
    vault.run(|k| k.copy_report(&session))
}

/// Answers the commit the changes came in with; none when there was nothing to take over.
#[tauri::command(async)]
pub fn terminal_copy_apply(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    session: String,
    picks: BTreeMap<String, CopyPick>,
) -> Result<Option<String>, String> {
    let commit = vault.run(|k| k.apply_copy(&session, &picks, Instant::now()))?;
    tell(&app, &session);
    Ok(commit)
}

#[tauri::command(async)]
pub fn terminal_copy_discard(
    app: AppHandle,
    vault: State<'_, OpenVault>,
    session: String,
) -> Result<(), String> {
    vault.run(|k| k.discard_copy(&session, Instant::now()))?;
    tell(&app, &session);
    Ok(())
}
