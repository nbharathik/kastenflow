//! The `kasten` command for the agents in the terminal: a folder with small
//! scripts that start this app as the command line (`--cli`). The app itself
//! is the program, so the command is there wherever the app is, and always of
//! the same version.
//!
//! On Windows the installed app has no console of its own. What it prints
//! reaches a pipe, which is how agents run commands; typed by hand in the
//! terminal pane, the same command may show nothing.

use std::path::{Path, PathBuf};

const NAME: &str = "kasten";

/// This program. An AppImage runs from a folder that is gone when the app is
/// closed; its own file is what can be started again.
fn program(appimage: Option<PathBuf>) -> Result<PathBuf, String> {
    match appimage.filter(|path| path.is_file()) {
        Some(path) => Ok(path),
        None => std::env::current_exe()
            .map_err(|err| format!("Could not tell where KastenFlow is: {err}")),
    }
}

/// `exe` as Git Bash names it: `C:\Apps\x.exe` is `/c/Apps/x.exe`.
fn for_git_bash(exe: &str) -> String {
    let exe = exe.strip_prefix(r"\\?\").unwrap_or(exe).replace('\\', "/");
    match exe.split_once(':') {
        Some((drive, rest)) if drive.len() == 1 => {
            format!("/{}{rest}", drive.to_ascii_lowercase())
        }
        _ => exe,
    }
}

fn sh_script(exe: &str) -> String {
    // In single quotes only a single quote means something.
    let quoted = exe.replace('\'', r"'\''");
    format!("#!/bin/sh\nexec '{quoted}' --cli \"$@\"\n")
}

fn cmd_script(exe: &str) -> String {
    // Windows allows no quote in a path; a percent sign is doubled in a script.
    let exe = exe.strip_prefix(r"\\?\").unwrap_or(exe).replace('%', "%%");
    // The prompt reads a script in an old alphabet unless it is told otherwise.
    let letters = if exe.is_ascii() {
        ""
    } else {
        "@chcp 65001 >nul\r\n"
    };
    format!("{letters}@\"{exe}\" --cli %*\r\n")
}

/// Writes `text` to `file` unless it is there already. A terminal may be
/// running the script just now, so it is replaced whole.
fn put(file: &Path, text: &str) -> std::io::Result<()> {
    let there = std::fs::read(file).is_ok_and(|held| held == text.as_bytes());
    if !there {
        let new = file.with_extension(format!("{}.new", std::process::id()));
        std::fs::write(&new, text)?;
        std::fs::rename(&new, file)?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o755))?;
    }
    Ok(())
}

fn scripts(dir: &Path, exe: &str, windows: bool) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    if windows {
        put(&dir.join(format!("{NAME}.cmd")), &cmd_script(exe))?;
        return put(&dir.join(NAME), &sh_script(&for_git_bash(exe)));
    }
    put(&dir.join(NAME), &sh_script(exe))
}

/// The folder in the app's own data that holds the `kasten` command, made or
/// brought up to date. It goes first on the terminal's `PATH`.
pub fn folder(app_data: &Path) -> Result<PathBuf, String> {
    let exe = program(std::env::var_os("APPIMAGE").map(PathBuf::from))?;
    let exe = exe.to_str().ok_or(
        "KastenFlow is in a folder whose name is not plain text, so agents cannot use it.",
    )?;
    let dir = app_data.join("bin");
    scripts(&dir, exe, cfg!(windows))
        .map_err(|err| format!("Could not set up the command agents use: {err}"))?;
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        std::env::temp_dir().join(format!(
            "kasten-shim-{}",
            kasten_core::ulid_at(kasten_core::Instant::now().millis)
        ))
    }

    #[test]
    fn a_path_is_quoted_for_each_shell() {
        assert_eq!(
            sh_script("/opt/it's $HOME/app"),
            "#!/bin/sh\nexec '/opt/it'\\''s $HOME/app' --cli \"$@\"\n"
        );
        assert_eq!(
            for_git_bash(r"C:\Program Files\KastenFlow\app.exe"),
            "/c/Program Files/KastenFlow/app.exe"
        );
        assert_eq!(for_git_bash(r"\\?\D:\app.exe"), "/d/app.exe");
        assert_eq!(
            for_git_bash(r"\\server\apps\app.exe"),
            "//server/apps/app.exe"
        );
        assert_eq!(
            cmd_script(r"C:\100%\app.exe"),
            "@\"C:\\100%%\\app.exe\" --cli %*\r\n"
        );
        assert!(cmd_script(r"C:\Jürgen\app.exe").starts_with("@chcp 65001 >nul\r\n@\"C:\\Jürgen"));
    }

    #[test]
    fn windows_gets_a_script_for_each_shell() {
        let dir = temp();
        scripts(&dir, r"C:\app.exe", true).unwrap();
        let cmd = std::fs::read_to_string(dir.join("kasten.cmd")).unwrap();
        let sh = std::fs::read_to_string(dir.join("kasten")).unwrap();
        assert!(cmd.contains(r"C:\app.exe") && sh.contains("'/c/app.exe'"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn the_command_hands_every_word_on() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp();
        std::fs::create_dir_all(dir.join("it's an app")).unwrap();
        let app = dir.join("it's an app/program");
        std::fs::write(&app, "#!/bin/sh\nprintf '[%s]' \"$@\"\nexit 2\n").unwrap();
        std::fs::set_permissions(&app, std::fs::Permissions::from_mode(0o755)).unwrap();
        let bin = dir.join("bin");
        scripts(&bin, app.to_str().unwrap(), false).unwrap();
        let written = || {
            std::fs::metadata(bin.join("kasten"))
                .unwrap()
                .modified()
                .unwrap()
        };
        let first = written();
        scripts(&bin, app.to_str().unwrap(), false).unwrap();
        assert_eq!(written(), first, "written only when different");
        let out = std::process::Command::new("sh")
            .arg("-c")
            .arg("\"$0\" capture 'two words' '$x' ''")
            .arg(bin.join("kasten"))
            .output()
            .unwrap();
        assert_eq!(
            String::from_utf8_lossy(&out.stdout),
            "[--cli][capture][two words][$x][]"
        );
        assert_eq!(out.status.code(), Some(2));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn an_appimage_is_started_by_its_own_file() {
        let here = std::env::current_exe().unwrap();
        assert_eq!(program(Some(PathBuf::from("no-such-file"))).unwrap(), here);
        assert_eq!(program(Some(here.clone())).unwrap(), here);
        assert_eq!(program(None).unwrap(), here);
    }
}
