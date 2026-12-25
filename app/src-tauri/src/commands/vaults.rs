//! Choosing the vault: the first-run screen and Settings create one or open a
//! folder, the choice is saved in the app's settings, and the app restarts
//! on it (the watcher and clock belong to one vault) once the page has
//! written what was typed.

use std::path::{Path, PathBuf};

use kasten_core::{Instant, Kasten};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::notes::{HUMAN, OpenVault};
use crate::app_settings::{AppSettings, default_vault};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultChoices {
    /// The vault the app is set to open, if any.
    pub current: Option<String>,
    /// Whether that one is open now.
    pub open: bool,
    /// Vaults opened lately, newest first.
    pub recent: Vec<String>,
    /// Where a new vault would go.
    pub suggested: String,
    /// `KASTEN_VAULT` is set and wins over any choice made here.
    pub from_env: bool,
}

fn settings_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

/// `~/Notes` as the home folder's `Notes`; other paths as given.
pub(crate) fn expand(path: &str, home: Option<PathBuf>) -> PathBuf {
    let path = path.trim();
    let rest = path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\"));
    match (rest, home) {
        (Some(rest), Some(home)) => home.join(rest),
        (None, Some(home)) if path == "~" => home,
        _ => PathBuf::from(path),
    }
}

/// The folder `path` names, from its start, without a slash at its end or a
/// `.` in it: each vault's things are kept under its folder, spelled one way.
pub(crate) fn folder_at(path: &str, home: Option<PathBuf>) -> Result<PathBuf, String> {
    let folder = std::path::absolute(expand(path, home)).map_err(|e| e.to_string())?;
    Ok(folder.components().collect())
}

/// Whether `folder` has nothing in it, or only what a program that went on
/// working left there after the vault was moved away: a `.kasten` with neither
/// settings nor the vault's name.
fn is_empty(folder: &Path) -> bool {
    std::fs::read_dir(folder)
        .is_ok_and(|entries| entries.flatten().all(|e| e.file_name() == ".kasten"))
        && !folder.join(".kasten/config.yaml").exists()
        && kasten_core::vault_id_at(folder).is_none()
}

/// An error when `folder` had a vault on this computer and has nothing in it
/// now: the place of a drive that is not connected looks so, or of a vault
/// that was moved. Opening it would start a new vault there, which then hides
/// the real one.
pub(crate) fn still_there(settings_dir: Option<&Path>, folder: &str) -> Result<(), String> {
    let Some(dir) = settings_dir.filter(|_| is_empty(Path::new(folder))) else {
        return Ok(());
    };
    let place = |folder: &str| std::fs::canonicalize(folder).ok();
    let was_a_vault = AppSettings::load(dir)
        .vault_folders
        .values()
        .any(|known| known == folder || place(known).is_some_and(|p| Some(p) == place(folder)));
    if was_a_vault {
        return Err(format!(
            "The vault folder {folder} is empty now. If the vault was moved, open it from where it is now. If it is on a drive or in a sync app, connect that and try again."
        ));
    }
    Ok(())
}

#[tauri::command(async)]
pub fn vault_choices(app: AppHandle, state: State<'_, OpenVault>) -> Result<VaultChoices, String> {
    let settings = AppSettings::load(&settings_dir(&app)?);
    let paths = app.path();
    Ok(VaultChoices {
        current: crate::vault_path::chosen(Some(&settings_dir(&app)?)).map(|v| v.resolved),
        open: state.kasten().is_some(),
        recent: settings.recent,
        suggested: default_vault(paths.document_dir().ok(), paths.home_dir().ok())
            .display()
            .to_string(),
        from_env: std::env::var_os("KASTEN_VAULT").is_some(),
    })
}

/// The sync app that copies `path` (OneDrive, Dropbox, iCloud Drive…), so
/// the chooser can warn before a vault is made or opened there.
#[tauri::command(async)]
pub fn folder_synced(app: AppHandle, path: String) -> Option<String> {
    let home = app.path().home_dir().ok();
    let folder = expand(&path, home.clone());
    kasten_core::synced_by(&folder, home.as_deref()).map(str::to_owned)
}

/// Checks the folder (making a new vault there when `create` is set), saves
/// the choice and restarts the app on it.
#[tauri::command(async)]
pub fn open_vault(
    app: AppHandle,
    path: String,
    create: bool,
    name: Option<String>,
    kit: Option<String>,
) -> Result<(), String> {
    let folder = folder_at(&path, app.path().home_dir().ok())?;
    if !create {
        let settings = settings_dir(&app)?;
        still_there(Some(&settings), &folder.display().to_string())?;
    }
    crate::crash::caught(|| prepare(&folder, create, name.as_deref(), kit.as_deref()))?;
    let chosen = folder.display().to_string();
    AppSettings::update(&settings_dir(&app)?, |settings| settings.choose(&chosen))
        .map_err(|e| format!("Could not save the choice: {e}"))?;
    // The page's waiting typing is written first, then the app restarts
    // on the new vault.
    crate::closing::restart_when_written(&app);
    Ok(())
}

/// Whether something a person can see is in `folder`: what a system or git
/// leaves in an empty folder does not count.
fn in_use(folder: &Path) -> bool {
    std::fs::read_dir(folder).is_ok_and(|entries| {
        entries.flatten().any(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            !name.starts_with('.') && !name.eq_ignore_ascii_case("desktop.ini")
        })
    })
}

/// Makes `folder` a vault, with a starter kit when one was picked, or checks
/// it opens as one. A new vault never goes among files that are there: its
/// templates and pages would mix with another vault's.
fn prepare(
    folder: &Path,
    create: bool,
    name: Option<&str>,
    kit: Option<&str>,
) -> Result<(), String> {
    if create {
        if folder.join(".kasten/config.yaml").is_file() {
            return Err(format!(
                "There is a vault at {} already. Open that one, or give the new one another name.",
                folder.display()
            ));
        }
        if in_use(folder) {
            return Err(format!(
                "There are files in {} already. Give the vault another name, or open that folder instead.",
                folder.display()
            ));
        }
        let name = name
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .map(str::to_owned)
            .or_else(|| folder.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_else(|| "Kasten".to_owned());
        // One that is there already is opened by its own button: a new name or a kit is not put into it.
        if folder.join(".kasten/config.yaml").is_file() {
            return Err(format!(
                "There is a vault at {} already. Choose Open a folder to open it, or another name for the new one.",
                folder.display()
            ));
        }
        let kasten = Kasten::init(folder, &name).map_err(|e| e.to_string())?;
        if let Some(kit) = kit {
            kasten.add_kit(&HUMAN, kit, Instant::now()).map_err(|e| {
                format!("The vault is made, but its starter kit was not added: {e}")
            })?;
        }
        return Ok(());
    }
    if !folder.is_dir() {
        return Err(format!(
            "There is no folder at {}. If it was moved or renamed, open it from where it is now.",
            folder.display()
        ));
    }
    Kasten::open(folder).map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join(format!("kasten-app-vaults-{}", std::process::id()))
            .join(name);
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn expands_the_home_folder() {
        assert_eq!(
            expand(" ~/Notes ", Some("/home/a".into())),
            PathBuf::from("/home/a/Notes")
        );
        assert_eq!(
            expand("/srv/notes", Some("/home/a".into())),
            PathBuf::from("/srv/notes")
        );
    }

    #[test]
    fn creates_a_vault_or_opens_a_folder() {
        let fresh = scratch("fresh");
        prepare(&fresh, true, Some("My notes"), None).unwrap();
        assert!(fresh.join("templates/meeting.md").is_file());
        assert!(fresh.join(".git").is_dir(), "history starts at once");
        // Opening it again works, and a missing folder is refused.
        prepare(&fresh, false, None, None).unwrap();
        // It is not made again, and no kit is put into it.
        let again = prepare(&fresh, true, Some("Other"), Some("daily-planner")).unwrap_err();
        assert!(again.contains("already"), "{again}");
        assert!(!fresh.join("library/daily-planner.md").exists());
        assert!(prepare(&scratch("missing"), false, None, None).is_err());
    }

    #[test]
    fn a_new_vault_never_goes_into_one_that_is_there_or_among_files() {
        let taken = scratch("taken");
        prepare(&taken, true, Some("Mine"), None).unwrap();
        std::fs::remove_file(taken.join("templates/meeting.md")).unwrap();
        let refused = prepare(&taken, true, Some("Kasten"), Some("daily-planner")).unwrap_err();
        assert!(refused.contains("a vault at"), "{refused}");
        assert!(!taken.join("templates/meeting.md").exists());
        assert!(!taken.join("library/daily-planner.md").exists());

        let files = scratch("files");
        std::fs::create_dir_all(&files).unwrap();
        std::fs::write(files.join("letter.odt"), "Dear").unwrap();
        assert!(prepare(&files, true, None, None).is_err());
        assert_eq!(std::fs::read_dir(&files).unwrap().count(), 1);
        // An empty folder, or one with what a system leaves in it, is fine.
        std::fs::rename(files.join("letter.odt"), files.join(".DS_Store")).unwrap();
        prepare(&files, true, None, None).unwrap();
    }

    #[test]
    fn a_vaults_folder_that_is_empty_now_is_not_opened_as_a_new_vault() {
        let base = scratch("drive");
        let (settings, drive) = (base.join("settings"), base.join("drive"));
        std::fs::create_dir_all(&settings).unwrap();
        std::fs::create_dir_all(&drive).unwrap();
        let folder = drive.display().to_string();
        assert!(
            still_there(Some(&settings), &folder).is_ok(),
            "a folder nobody knows"
        );
        AppSettings::update(&settings, |s| {
            s.vault_folders.insert("ID".into(), folder.clone());
        })
        .unwrap();
        let refused = still_there(Some(&settings), &folder).unwrap_err();
        assert!(refused.contains(&folder), "{refused}");
        assert_eq!(std::fs::read_dir(&drive).unwrap().count(), 0);
        // What an agent's program left there is no vault either.
        std::fs::create_dir_all(drive.join(".kasten/cache")).unwrap();
        std::fs::write(drive.join(".kasten/write.lock"), "").unwrap();
        assert!(still_there(Some(&settings), &folder).is_err());
        std::fs::write(drive.join("a.md"), "Back").unwrap();
        assert!(still_there(Some(&settings), &folder).is_ok());
    }

    #[test]
    fn a_folder_is_spelled_one_way() {
        let home = Some(PathBuf::from("/home/a"));
        for path in ["~/Notes", "~/Notes/", "/home/a/./Notes//"] {
            assert_eq!(
                folder_at(path, home.clone()).unwrap().as_os_str(),
                std::path::absolute("/home/a/Notes").unwrap().as_os_str()
            );
        }
        let mut settings = AppSettings::default();
        settings.choose("/home/a/Notes/");
        settings.choose("/home/a/Notes");
        assert_eq!(settings.recent, ["/home/a/Notes"]);
    }

    #[test]
    fn a_new_vault_can_start_with_a_kit() {
        let fresh = scratch("with-kit");
        prepare(&fresh, true, Some("Planned"), Some("daily-planner")).unwrap();
        assert!(fresh.join("library/daily-planner.md").is_file());
        let journal = std::fs::read_to_string(fresh.join("templates/journal.md")).unwrap();
        assert_eq!(journal, "---\ntitle: \"{{date}}\"\ntype: journal\n---\n");
        assert!(prepare(&scratch("bad-kit"), true, None, Some("nope")).is_err());
    }
}
