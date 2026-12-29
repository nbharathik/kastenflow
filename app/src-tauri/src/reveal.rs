//! A note, or the vault, shown in the system's file manager. Nothing here
//! reads or writes the vault: the path is checked to be a file inside it
//! and handed to the system, as a web address is handed to the browser.

use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::{AppHandle, Manager, State};

use crate::open_vault::OpenVault;
use crate::programs::system_command;
use crate::web::run_detached;

/// What Windows' file manager is given to mark the file at `path`. In quotes
/// also without a space: it reads a comma in a name as the start of another
/// argument. A name there cannot hold a quote.
#[cfg(any(windows, test))]
fn marked(path: &str) -> String {
    format!("/select,\"{path}\"")
}

/// The address of the file at `path`, with every byte of its name that is not
/// a plain letter, a digit or one of `-._~` as `%XX`.
#[cfg(all(unix, not(target_os = "macos")))]
fn file_address(path: &Path) -> String {
    use std::fmt::Write;
    use std::os::unix::ffi::OsStrExt;
    let mut address = "file://".to_owned();
    for &byte in path.as_os_str().as_bytes() {
        if byte.is_ascii_alphanumeric() || b"/-._~".contains(&byte) {
            address.push(char::from(byte));
        } else {
            // Writing to a string cannot fail.
            let _ = write!(address, "%{byte:02X}");
        }
    }
    address
}

/// Asks the desktop's file manager to show the folder of `file` with the file
/// marked, as most of them can. False when there is none that does.
#[cfg(all(unix, not(target_os = "macos")))]
fn mark(file: &Path) -> bool {
    let mut command = system_command("dbus-send");
    command
        .args([
            "--session",
            "--print-reply",
            "--reply-timeout=5000",
            "--dest=org.freedesktop.FileManager1",
            "/org/freedesktop/FileManager1",
            "org.freedesktop.FileManager1.ShowItems",
        ])
        .arg(format!("array:string:{}", file_address(file)))
        .arg("string:")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    command.status().is_ok_and(|status| status.success())
}

#[cfg(not(all(unix, not(target_os = "macos"))))]
fn mark(_file: &Path) -> bool {
    false
}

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
        use std::os::windows::process::CommandExt;
        // The file manager does not take the long form `\\?\C:\…` of a path.
        let target = crate::chat::cli::mcp::plain(target);
        let mut command = system_command("explorer.exe");
        if select {
            command.raw_arg(marked(&target));
        } else {
            command.arg(target);
        }
        command
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let command = {
        // Where no file manager could mark the file (`mark`), the folder
        // that holds it opens.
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
                // Any kind of file: nothing is opened but its folder.
                .file_of(rel, &[""])
                .map_err(|e| e.to_string())?;
            if !file.is_file() {
                return Err(format!("{rel} is not in the vault"));
            }
            (file, true)
        }
    };
    if select && mark(&target) {
        return Ok(());
    }
    run_detached(reveal(&target, select)).map_err(|e| format!("Could not open the folder: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_odd_name_is_handed_over_whole() {
        assert_eq!(marked("C:\\v\\a, b.md"), "/select,\"C:\\v\\a, b.md\"");
        #[cfg(all(unix, not(target_os = "macos")))]
        assert_eq!(
            file_address(Path::new("/v/a, é #1%.md")),
            "file:///v/a%2C%20%C3%A9%20%231%25.md"
        );
    }

    #[test]
    fn hands_the_path_over_as_one_argument() {
        let file = Path::new("/vault/library/a page; rm -rf ~.md");
        let command = reveal(file, true);
        let args: Vec<_> = command.get_args().collect();
        // Never through a shell: the path is its own argument, as it is.
        #[cfg(windows)]
        assert_eq!(
            args,
            [marked("/vault/library/a page; rm -rf ~.md").as_str()]
        );
        #[cfg(not(windows))]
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
