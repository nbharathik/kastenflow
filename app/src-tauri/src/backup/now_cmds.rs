//! "Back up now", which always answers, and the sync with the backup, by itself
//! or when asked. Each is one kasten-core op; nothing here touches
//! vault files. The window asks for a sync on a timer and says whether an
//! open page has unsaved edits, which only it knows.

use kasten_core::backup::{BackUpNow, SyncAnswer};
use kasten_core::{Instant, Kasten};
use tauri::{AppHandle, Manager, State};

use super::blocking;
use super::contract::BackupError;
use crate::closing::ask;
use crate::commands::notes::OpenVault;
use crate::git_host::visibility;

/// Backs up now and answers: done (how many changes went), nothing to do, or
/// the reason nothing was sent. A GitHub repository is looked at first: one
/// that became public gets nothing until the person decides (`PublicRepo`).
#[tauri::command]
pub async fn backup_now(
    app: AppHandle,
    state: State<'_, OpenVault>,
) -> Result<BackUpNow, BackupError> {
    let kasten = state.require().map_err(BackupError::other)?;
    let asked = app.clone();
    let answer = blocking(move || {
        // What a page's own window cannot write is said there, and goes with the next backup.
        ask::page_windows_write(&asked);
        visibility::require_cleared(&asked, &kasten)?;
        Ok::<_, BackupError>(kasten.back_up_now(Instant::now().millis))
    })
    .await?;
    crate::page_window::tell(&app, "vault-committed", kasten_core::Tick::default());
    Ok(answer)
}

/// Tries the backup because the person asked: it is restored into a folder of
/// its own in the app's cache, compared with the vault, and deleted.
#[tauri::command]
pub async fn try_backup(
    app: AppHandle,
    state: State<'_, OpenVault>,
) -> Result<kasten_core::BackupTrial, BackupError> {
    let kasten = state.require().map_err(BackupError::other)?;
    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|err| BackupError::other(err.to_string()))?;
    blocking(move || Ok::<_, BackupError>(kasten.try_backup(&cache, Instant::now())?)).await
}

/// What the look at the backup should do now, without making it: whether a
/// look is due and, if the person's setting is automatic, could be taken in.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LookDue {
    pub due: bool,
    pub can_take_in: bool,
}

fn due(kasten: &Kasten, unsaved_edits: bool) -> LookDue {
    LookDue {
        due: kasten.fetch_due(Instant::now().millis),
        can_take_in: kasten.can_auto_pull(unsaved_edits),
    }
}

/// Whether the backup is due to be looked at, and whether a fast-forward
/// could be taken in now. `unsaved_edits`: an open page has edits not yet saved.
#[tauri::command]
pub async fn backup_look_due(
    state: State<'_, OpenVault>,
    unsaved_edits: bool,
) -> Result<LookDue, BackupError> {
    let kasten = state.require().map_err(BackupError::other)?;
    blocking(move || Ok::<_, BackupError>(due(&kasten, unsaved_edits))).await
}

/// Tells the window that a sync changed the vault, so it reads it again.
fn tell(app: &AppHandle, answer: &SyncAnswer) {
    if matches!(answer, SyncAnswer::Synced(_)) {
        crate::page_window::tell(app, "vault-committed", kasten_core::Tick::default());
    }
}

/// Syncs by itself, as far as the settings allow: brings in what other
/// computers and the phone sent, joined with what was written here, and sends
/// the result. `unsaved_edits`: an open page has edits not yet saved, so
/// nothing is brought in.
#[tauri::command]
pub async fn backup_look(
    app: AppHandle,
    state: State<'_, OpenVault>,
    unsaved_edits: bool,
) -> Result<SyncAnswer, BackupError> {
    let kasten = state.require().map_err(BackupError::other)?;
    let asked = app.clone();
    let answer = blocking(move || {
        // The main window speaks only for itself: a page in a window of its own is asked here.
        let unsaved = unsaved_edits || ask::page_windows_unsaved(&asked);
        Ok::<_, BackupError>(kasten.sync(Instant::now(), unsaved, false)?)
    })
    .await?;
    tell(&app, &answer);
    Ok(answer)
}

/// Syncs because the person asked. A GitHub repository is looked at first:
/// one that became public gets nothing until the person decides (`PublicRepo`).
#[tauri::command]
pub async fn sync_now(
    app: AppHandle,
    state: State<'_, OpenVault>,
    unsaved_edits: bool,
) -> Result<SyncAnswer, BackupError> {
    let kasten = state.require().map_err(BackupError::other)?;
    let asked = app.clone();
    let answer = blocking(move || {
        visibility::require_cleared(&asked, &kasten)?;
        let unsaved = unsaved_edits || !ask::page_windows_write(&asked).is_empty();
        Ok::<_, BackupError>(kasten.sync(Instant::now(), unsaved, true)?)
    })
    .await?;
    tell(&app, &answer);
    Ok(answer)
}

/// Asks for a push soon, as when a page is left. The backup thread makes it.
#[tauri::command]
pub async fn sync_soon(state: State<'_, OpenVault>) -> Result<(), BackupError> {
    let kasten = state.require().map_err(BackupError::other)?;
    blocking(move || Ok::<_, BackupError>(kasten.sync_soon(Instant::now().millis)?)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use kasten_core::backup::{Held, Synced};

    #[test]
    fn the_answers_say_their_shape_to_the_window() {
        let held = serde_json::to_value(SyncAnswer::Held {
            why: Held::UnsavedEdits,
        })
        .unwrap();
        assert_eq!(held["result"], "held");
        assert_eq!(held["why"], "unsavedEdits");
        let synced = serde_json::to_value(SyncAnswer::Synced(Synced {
            brought: 4,
            files: 2,
            ..Synced::default()
        }))
        .unwrap();
        assert_eq!(
            (synced["result"].as_str(), synced["brought"].as_u64()),
            (Some("synced"), Some(4))
        );
        let done = serde_json::to_value(BackUpNow::Done { sent: 3 }).unwrap();
        assert_eq!(
            (done["answer"].as_str(), done["sent"].as_u64()),
            (Some("done"), Some(3))
        );
        let nothing = serde_json::to_value(BackUpNow::NothingToDo).unwrap();
        assert_eq!(nothing["answer"], "nothingToDo");
    }
}
