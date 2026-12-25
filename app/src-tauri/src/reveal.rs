//! A note, or the vault, shown in the system's file manager. Nothing here
//! reads or writes the vault: the path is checked to be a file inside it
//! and handed to the system, as a web address is handed to the browser.

use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::{AppHandle, Manager, State};

use crate::open_vault::OpenVault;
use crate::programs::system_command;
use crate::web::run_detached;

/// The kinds of file a person may ask to see: notes, boards, PDFs, tag
/// schemas.
const KINDS: [&str; 4] = [".md", ".canvas", ".pdf", ".yaml"];

/// The system's way to show `target`: selected in its folder where the
/// file manager can do that, else the folder that holds it.
pub(crate) fn reveal(target: &Path, select: bool) -> Command {
    #[cfg(target_os = "macos")]
    let command = {
        let mut command = system_command("open");
        if select {
            command.arg("-R");
        }
        command.arg(target);
        command
    };
    #[cfg(windows)]
    let command = {
        let mut command = system_command("explorer.exe");
        if select {
            command.arg("/select,");
        }
        command.arg(target);
        command
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let command = {
        // No file manager call selects a file everywhere, so it opens the
        // folder that holds it.
        let mut command = system_command("xdg-open");
        command.arg(if select {
            target.parent().unwrap_or(target)
        } else {
            target
        });
        command
    };
    command
}

/// The folder the app is set to open, also when it could not be opened: what
/// is wrong with it is easiest to see there. The folder above it when it is
/// gone.
fn vault_folder(app: &AppHandle, state: &OpenVault) -> Result<PathBuf, String> {
    if let Some(kasten) = state.kasten() {
        return Ok(kasten.root().to_path_buf());
    }
    let settings = app.path().app_config_dir().ok();
    let chosen = crate::vault_path::chosen(settings.as_deref())
        .map(|vault| PathBuf::from(vault.resolved))
        .ok_or("No vault is chosen yet")?;
    chosen
        .ancestors()
        .find(|folder| folder.is_dir())
        .map(Path::to_path_buf)
        .ok_or_else(|| format!("No folder at {}", chosen.display()))
}

/// Shows the vault file at `path` in its folder, or with no path the
/// vault's own folder.
#[tauri::command(async)]
pub fn reveal_in_folder(
    app: AppHandle,
    state: State<'_, OpenVault>,
    path: Option<String>,
) -> Result<(), String> {
    let (target, select): (PathBuf, bool) = match path.as_deref() {
        None => (vault_folder(&app, &state)?, false),
        Some(rel) => {
            let kasten = state.require()?;
            let file = kasten
                .vault()
                .file_of(rel, &KINDS)
                .map_err(|e| e.to_string())?;
            if !file.is_file() {
                return Err(format!("{rel} is not in the vault"));
            }
            (file, true)
        }
    };
    run_detached(reveal(&target, select)).map_err(|e| format!("Could not open the folder: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hands_the_path_over_as_one_argument() {
        let file = Path::new("/vault/library/a page; rm -rf ~.md");
        let command = reveal(file, true);
        let args: Vec<_> = command.get_args().collect();
        // Never through a shell: the path is its own argument, as it is.
        assert!(
            args.iter()
                .any(|a| Path::new(a) == file || Path::new(a) == file.parent().unwrap()),
            "{args:?}"
        );
        let folder = reveal(Path::new("/vault"), false);
        assert_eq!(folder.get_args().last().unwrap(), "/vault");
        // The system's own program, and not started in the vault.
        for command in [&command, &folder] {
            let program = Path::new(command.get_program());
            assert!(program.is_absolute(), "{program:?} may be any file");
            assert!(command.get_current_dir().is_some(), "not the app's folder");
        }
    }
}
