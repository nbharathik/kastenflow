//! Putting right what a vault opened without: its history, its settings, a
//! second copy of a page, and the backup of one whose folder was moved.

use std::path::Path;

use kasten_core::{HistorySource, Instant, Kasten, vault_id_at};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::notes::{HUMAN, OpenVault};
use crate::app_settings::{AppSettings, Whereabouts};
use crate::backup::blocking;

/// Tells the window to look at the history again.
fn told(app: &AppHandle) {
    crate::page_window::tell(app, "vault-committed", kasten_core::Tick::default());
}

/// Sets a damaged history aside and starts a new one. Answers the name the
/// damaged one has now in the vault's folder.
#[tauri::command]
pub async fn history_start_again(
    app: AppHandle,
    state: State<'_, OpenVault>,
) -> Result<Option<String>, String> {
    let kasten = state.require()?;
    let aside = blocking(move || {
        kasten
            .start_history_again(Instant::now())
            .map_err(|e| e.to_string())
    })
    .await?;
    told(&app);
    Ok(aside)
}

/// Sets a damaged history aside and brings back the one the backup holds, or
/// the backup file at `file`.
#[tauri::command]
pub async fn history_from_backup(
    app: AppHandle,
    state: State<'_, OpenVault>,
    file: Option<String>,
) -> Result<Option<String>, String> {
    let kasten = state.require()?;
    let home = app.path().home_dir().ok();
    let aside = blocking(move || {
        let now = Instant::now();
        match file {
            Some(file) => {
                let file = super::vaults::expand(&file, home);
                kasten.history_from_backup(&HistorySource::File(file), now)
            }
            None => kasten.history_from_remote(now),
        }
        .map_err(|e| e.to_string())
    })
    .await?;
    told(&app);
    Ok(aside)
}

/// Lets the vault's `.git` folder do what it holds, on this computer, and goes
/// on with the history. `mark` is of what the window showed.
#[tauri::command]
pub async fn history_trust_git(
    app: AppHandle,
    state: State<'_, OpenVault>,
    mark: String,
) -> Result<(), String> {
    let kasten = state.require()?;
    blocking(move || {
        kasten
            .trust_git_folder(&mark, Instant::now())
            .map_err(|e| e.to_string())
    })
    .await?;
    told(&app);
    Ok(())
}

/// Goes on with the history without what the vault's `.git` folder holds that
/// can start programs; it is kept beside under another name.
#[tauri::command]
pub async fn history_clean_git(
    app: AppHandle,
    state: State<'_, OpenVault>,
    mark: String,
) -> Result<(), String> {
    let kasten = state.require()?;
    blocking(move || {
        kasten
            .clean_git_folder(&mark, Instant::now())
            .map_err(|e| e.to_string())
    })
    .await?;
    told(&app);
    Ok(())
}

/// Writes the settings in force to the vault's settings file again. What a
/// damaged one held is kept beside it.
#[tauri::command(async)]
pub fn write_settings_again(state: State<'_, OpenVault>) -> Result<(), String> {
    state.run(Kasten::write_settings_again)
}

/// Puts the copy at `copy` in the place of `original`, which goes to the
/// trash. Answers the history entry, for Undo.
#[tauri::command(async)]
pub fn keep_copy(
    state: State<'_, OpenVault>,
    copy: String,
    original: String,
) -> Result<Option<String>, String> {
    state.run(|kasten| kasten.keep_copy(&HUMAN, &copy, &original, Instant::now()))
}

/// A vault that was in another folder before, and the backup it had there.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultMoved {
    pub from: String,
    /// The folder its backup files went to.
    pub folder: Option<String>,
    /// The backup repository.
    pub remote: Option<String>,
}

/// What the open vault's folder is to it.
fn whereabouts(settings: &AppSettings, kasten: &Kasten) -> Result<(String, Whereabouts), String> {
    let id = kasten.vault_id().map_err(|e| e.to_string())?;
    let here = kasten.root().display().to_string();
    let still_there = |folder: &str| vault_id_at(Path::new(folder)).as_ref() == Some(&id);
    let found = settings.whereabouts(&id, &here, still_there);
    Ok((id, found))
}

/// Remembers the folder the vault is in, unless the person has to be asked
/// something about it first. Best effort: it only helps when the folder moves.
pub(crate) fn note_folder(settings_dir: &Path, kasten: &Kasten) {
    let settings = AppSettings::load(settings_dir);
    let id = match whereabouts(&settings, kasten) {
        Ok((id, Whereabouts::Settled)) => id,
        Ok((_, Whereabouts::Copy)) => match kasten.rename_vault_id() {
            Ok(id) => id,
            Err(_) => return,
        },
        Ok((_, Whereabouts::Moved(_))) | Err(_) => return,
    };
    let here = kasten.root().display().to_string();
    let _ = AppSettings::update(settings_dir, |settings| {
        settings.vault_folders.insert(id, here);
    });
}

/// Whether the open vault's folder was moved or renamed and its backup still
/// waits for a word on it. None once that is answered.
#[tauri::command(async)]
pub fn vault_moved(
    app: AppHandle,
    state: State<'_, OpenVault>,
) -> Result<Option<VaultMoved>, String> {
    let kasten = state.require()?;
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let settings = AppSettings::load(&dir);
    let (_, found) = whereabouts(&settings, &kasten)?;
    let Whereabouts::Moved(from) = found else {
        return Ok(None);
    };
    Ok(Some(VaultMoved {
        folder: settings.backup_folders.get(&from).cloned(),
        remote: settings.remotes.get(&from).cloned(),
        from,
    }))
}

/// The answer to `vault_moved`: goes on with the backup as before, or leaves
/// it to be set up anew. Asked once.
#[tauri::command(async)]
pub fn answer_vault_moved(
    app: AppHandle,
    state: State<'_, OpenVault>,
    go_on: bool,
) -> Result<(), String> {
    let kasten = state.require()?;
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let (id, found) = whereabouts(&AppSettings::load(&dir), &kasten)?;
    let Whereabouts::Moved(from) = found else {
        return Ok(());
    };
    let here = kasten.root().display().to_string();
    let settings = AppSettings::update(&dir, |settings| {
        if go_on {
            settings.carry_backup(&from, &here);
        }
        settings.vault_folders.insert(id, here.clone());
        settings.clone()
    })
    .map_err(|e| format!("Could not keep the answer: {e}"))?;
    if go_on {
        let confirmed = settings.confirmed_remote(&here);
        // One that may be public waits for a look at who can see it, as when
        // a vault opens.
        if !crate::git_host::visibility::waits_for_a_look(&settings, confirmed) {
            kasten.confirm_remote(confirmed);
        }
        kasten.wake_workers();
        told(&app);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn a_renamed_vault_folder_is_asked_about_once_and_a_copy_never() {
        let base = std::env::temp_dir().join(format!(
            "kasten-app-moved-{}",
            kasten_core::ulid_at(Instant::now().millis)
        ));
        let settings_dir = base.join("settings");
        fs::create_dir_all(&settings_dir).unwrap();
        let old = base.join("Notes");
        let kasten = Kasten::init(&old, "Notes").unwrap();
        let old = kasten.root().to_path_buf();
        note_folder(&settings_dir, &kasten);
        let id = kasten.vault_id().unwrap();
        drop(kasten);
        AppSettings::update(&settings_dir, |s| {
            s.backup_folders
                .insert(old.display().to_string(), "/sync".into());
        })
        .unwrap();

        let new = old.with_file_name("My notes");
        fs::rename(&old, &new).unwrap();
        let kasten = Kasten::open(&new).unwrap();
        note_folder(&settings_dir, &kasten);
        let settings = AppSettings::load(&settings_dir);
        let (same, found) = whereabouts(&settings, &kasten).unwrap();
        assert_eq!(same, id);
        assert_eq!(found, Whereabouts::Moved(old.display().to_string()));

        // The old folder is there again, as a copy would leave it.
        fs::create_dir_all(old.join(".kasten/cache")).unwrap();
        fs::copy(
            new.join(".kasten/cache/vault-id"),
            old.join(".kasten/cache/vault-id"),
        )
        .unwrap();
        note_folder(&settings_dir, &kasten);
        assert_ne!(kasten.vault_id().unwrap(), id);
        let settings = AppSettings::load(&settings_dir);
        assert_eq!(settings.vault_folders.len(), 2);
        drop(kasten);
        // Only the test's own folder under the system temp folder.
        let _ = fs::remove_dir_all(&base);
    }
}
