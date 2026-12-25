//! One-step setup: Settings › Agents connects an app to this vault with one button. Claude Code (and the Code tab of the Claude
//! desktop app, which uses Claude Code's settings) is set up by its own `claude mcp add`; Claude Desktop's chat, Cursor, VS Code
//! and Codex by adding the `kasten` entry to their settings file. Disconnect takes it out. Only that entry is added, changed or removed. Before the first change,
//! the file as it was is kept beside it (`<name>.before-kastenflow`), and the new file is written whole and then moved into
//! place, so the app never reads half of it.

mod claude;
mod codex;
mod edit;
mod paths;
#[cfg(all(test, unix))]
mod rights_tests;
#[cfg(test)]
mod tests;

use std::io::Write as _;
use std::path::Path;

use serde::Serialize;
use tauri::State;

use crate::chat::cli::Agent;
use crate::chat::cli::commands::saved;
use crate::chat::cli::mcp::plain;
use crate::chat::state::ChatState;
use crate::open_vault::OpenVault;
pub use edit::Launch;
use edit::{
    Found, codex_found, codex_merge, codex_without, json_entry, json_found, json_merge,
    json_without,
};
use paths::{FileApp, Homes};

/// An app as Settings shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupInfo {
    pub id: &'static str,
    pub label: &'static str,
    /// `missing` (not on this computer), `ready` (not connected), `connected` (to this vault, by this program), or `other`
    /// (connected to another vault, or by another copy of the app).
    pub state: &'static str,
    /// The file that is changed, or the program that is run.
    pub path: Option<String>,
}

const fn state_of(found: Found) -> &'static str {
    match found {
        Found::None => "ready",
        Found::Same => "connected",
        Found::Other => "other",
    }
}

/// How the open vault's server is started: this program, on this vault.
fn launch(root: &Path) -> Result<Launch, String> {
    let exe =
        std::env::current_exe().map_err(|e| format!("Could not tell where KastenFlow is: {e}"))?;
    Ok(Launch {
        exe: plain(&exe),
        vault: plain(root),
    })
}

/// What an app's settings file says, without changing it.
pub fn file_info(app: FileApp, homes: &Homes, launch: &Launch) -> SetupInfo {
    let file = app.file(homes);
    let state = if !app.installed(homes) {
        "missing"
    } else {
        let text = std::fs::read_to_string(&file).ok();
        state_of(match app.section() {
            Some(section) => json_found(text.as_deref(), section, launch),
            None => codex_found(text.as_deref(), launch),
        })
    };
    SetupInfo {
        id: app.id(),
        label: app.label(),
        state,
        path: Some(plain(&file)),
    }
}

/// Adds or puts right KastenFlow's entry in an app's settings file. Says what it did.
pub fn connect_file(app: FileApp, homes: &Homes, launch: &Launch) -> Result<String, String> {
    if !app.installed(homes) {
        return Err(format!(
            "{} is not on this computer, or has never been opened. Open it once, then connect.",
            app.label()
        ));
    }
    let file = app.file(homes);
    let shown = plain(&file);
    if is_link(&file) {
        return Err(link_refused(&file));
    }
    let old = match std::fs::read_to_string(&file) {
        Ok(text) => Some(text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(format!("Could not read {shown}: {e}")),
    };
    let next = match app.section() {
        Some(section) => json_merge(
            old.as_deref(),
            section,
            &json_entry(launch, app == FileApp::VsCode),
        )
        .map_err(|e| format!("{shown} {e}"))?,
        None => codex_merge(old.as_deref(), launch).map_err(|e| format!("{shown} {e}"))?,
    };
    if old.as_deref() == Some(next.as_str()) {
        return Ok(format!(
            "{} was already connected to this vault.",
            app.label()
        ));
    }
    let kept = old
        .is_some()
        .then(|| keep_original(&file))
        .transpose()?
        .flatten();
    write_whole(&file, &next).map_err(|e| format!("Could not write {shown}: {e}"))?;
    let restart = format!("Restart {} to use it.", app.label());
    Ok(match kept {
        Some(copy) => format!(
            "Connected {} to this vault. {restart} The file as it was is kept as {}.",
            app.label(),
            plain(&copy)
        ),
        None => format!("Connected {} to this vault. {restart}", app.label()),
    })
}

/// Takes KastenFlow's entry out of an app's settings file. Says what it did.
pub fn disconnect_file(app: FileApp, homes: &Homes) -> Result<String, String> {
    let file = app.file(homes);
    let shown = plain(&file);
    if is_link(&file) {
        return Err(format!(
            "{shown} is a link to another file, so KastenFlow left it as it is. Take the kasten entry out of the file it points to yourself."
        ));
    }
    let old = match std::fs::read_to_string(&file) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(format!("Could not read {shown}: {e}")),
    };
    let next = match app.section() {
        Some(section) => json_without(&old, section),
        None => codex_without(&old),
    }
    .map_err(|e| format!("{shown} {e}"))?;
    if next == old {
        return Ok(format!("{} was not connected.", app.label()));
    }
    write_whole(&file, &next).map_err(|e| format!("Could not write {shown}: {e}"))?;
    Ok(format!(
        "Disconnected {}. Restart it to finish; the rest of its settings is as it was.",
        app.label()
    ))
}

/// Keeps the file as it was before KastenFlow first changed it, beside it. An older copy is never replaced: it is the
/// person's own settings. The copy's path when one was made now.
fn keep_original(file: &Path) -> Result<Option<std::path::PathBuf>, String> {
    let name = file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let copy = file.with_file_name(format!("{name}.before-kastenflow"));
    if copy.exists() {
        return Ok(None);
    }
    std::fs::copy(file, &copy)
        .map_err(|e| format!("Could not keep a copy of {}: {e}", plain(file)))?;
    Ok(Some(copy))
}

/// Whether `file` is a link to another file (a settings file kept in a dotfiles folder, say). Moving a new file into
/// place would replace the link, so such a file is left as it is.
fn is_link(file: &Path) -> bool {
    std::fs::symlink_metadata(file).is_ok_and(|m| m.file_type().is_symlink())
}

fn link_refused(file: &Path) -> String {
    format!(
        "{} is a link to another file, so KastenFlow left it as it is. Add the kasten entry to the file it points to yourself.",
        plain(file)
    )
}

/// Writes the new file beside the old one, then moves it into place. A write that fails leaves no `.kastenflow-new` file
/// behind (it is KastenFlow's own temporary file), and a link is never replaced. Who may read the file stays as it was:
/// such files can hold keys.
fn write_whole(file: &Path, text: &str) -> std::io::Result<()> {
    if is_link(file) {
        return Err(std::io::Error::other(link_refused(file)));
    }
    let name = file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let fresh = file.with_file_name(format!("{name}.kastenflow-new"));
    let done = std::fs::File::create(&fresh)
        .and_then(|mut new| {
            // Before the text goes in, so nobody else can read it meanwhile.
            #[cfg(unix)]
            if let Ok(old) = std::fs::metadata(file) {
                new.set_permissions(old.permissions())?;
            }
            new.write_all(text.as_bytes())
        })
        .and_then(|()| kasten_core::in_use::rename(&fresh, file));
    if done.is_err() {
        let _ = std::fs::remove_file(&fresh);
    }
    done
}

/// The program path the person saved for Claude Code in Settings › Agents (empty when none).
fn claude_command(chat: &ChatState) -> String {
    saved(chat).of(Agent::ClaudeCode).command.clone()
}

/// Every app, with whether it is connected to the open vault. Claude Code is asked (`claude mcp get`), which takes a moment.
#[tauri::command(async)]
pub fn mcp_setup_status(
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
) -> Result<Vec<SetupInfo>, String> {
    let kasten = state.require()?;
    let launch = launch(kasten.root())?;
    let homes = Homes::from_env();
    let mut all = vec![claude::info(&launch, &claude_command(&chat))];
    all.extend(
        FileApp::ALL
            .into_iter()
            .map(|app| file_info(app, &homes, &launch)),
    );
    Ok(all)
}

/// Connects one app to the open vault. Says what was done.
#[tauri::command(async)]
pub fn mcp_setup_connect(
    state: State<'_, OpenVault>,
    chat: State<'_, ChatState>,
    id: String,
) -> Result<String, String> {
    let kasten = state.require()?;
    let launch = launch(kasten.root())?;
    if id == claude::ID {
        return claude::connect(&launch, &claude_command(&chat));
    }
    let app = FileApp::parse(&id).ok_or_else(|| format!("No app called {id}"))?;
    connect_file(app, &Homes::from_env(), &launch)
}

/// Takes KastenFlow out of one app again. Says what was done.
#[tauri::command(async)]
pub fn mcp_setup_disconnect(chat: State<'_, ChatState>, id: String) -> Result<String, String> {
    if id == claude::ID {
        return claude::disconnect(&claude_command(&chat));
    }
    let app = FileApp::parse(&id).ok_or_else(|| format!("No app called {id}"))?;
    disconnect_file(app, &Homes::from_env())
}
