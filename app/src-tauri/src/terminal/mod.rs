//! The terminal: the person's own Claude Code, Codex or shell beside their
//! notes, on the vault itself. An agent is held by the files the core writes
//! for it (its rules, and its own tool's limits), by the `kasten` command it
//! finds first on its path, and by the core's watch over its session, which
//! signs, shows and puts back what it did past that. The app reads none of
//! the programs' sign-ins and gives them no key.
//!
//! The pieces: the programs and where they are (`programs`), what they are
//! given (`env`, `shim`), the terminals that run (`pty`, `flow`, `tree`), the
//! yes a person gives once per vault (`agree`), and what the window calls
//! (`commands` for the terminals, `sessions` for what an agent did).

pub mod agree;
pub mod commands;
mod env;
mod flow;
mod programs;
mod pty;
pub mod sessions;
mod shim;
mod tree;

#[cfg(test)]
mod tests;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use kasten_core::{Instant, Kasten};
use tauri::{AppHandle, Emitter, Manager};

use crate::app_settings::AppSettings;
use crate::chat::store::vault_hash;
use crate::closing::MAIN;
use crate::crash;
use crate::open_vault::OpenVault;

/// The event that says a session began, ended or changed; it carries the session's id.
const EVENT: &str = "terminal-session";

/// The terminals that run, and the sessions the core watches for them.
#[derive(Default)]
pub struct Terminal {
    ptys: pty::Terminals,
    live: Arc<Live>,
}

/// The sessions that have begun and not ended.
#[derive(Default)]
struct Live(Mutex<BTreeSet<String>>);

impl Live {
    fn held(&self) -> MutexGuard<'_, BTreeSet<String>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn all(&self) -> Vec<String> {
        self.held().iter().cloned().collect()
    }

    /// Ends the session `id` in the core, once, whoever comes first.
    fn end(&self, kasten: &Kasten, id: &str) {
        if !self.held().remove(id) {
            return;
        }
        let ended = crash::caught(|| {
            kasten
                .guard_end(id, Instant::now())
                .map_err(|e| e.to_string())
        });
        if let Err(problem) = ended {
            eprintln!("An agent's session did not end as it should: {problem}");
        }
    }
}

/// Tells the window that something about the session `id` is new.
fn tell(app: &AppHandle, id: &str) {
    let _ = app.emit_to(MAIN, EVENT, id);
}

/// The vault has a new commit: a session that runs may have more to show.
pub fn vault_committed(app: &AppHandle) {
    for id in app.state::<Terminal>().live.all() {
        tell(app, &id);
    }
}

/// Tells the core where to hold the vault's history while an agent works: in
/// the app's own data, one folder per vault. An agent that deletes `.git` does
/// not take history with it then.
fn shelter(data: &Path, kasten: &Kasten) {
    kasten.guard_shelter(&held_history(data, &kasten.root().display().to_string()));
}

fn held_history(data: &Path, vault: &str) -> PathBuf {
    data.join("held-history").join(vault_hash(vault))
}

/// Ends the sessions that were running when the app went away. Once, when it opened the vault.
pub fn recover(app: &AppHandle, kasten: &Kasten) {
    match data_dir(app) {
        Ok(data) => shelter(&data, kasten),
        Err(problem) => eprintln!("A history held for this vault cannot be reached: {problem}"),
    }
    let ended = crash::caught(|| {
        kasten
            .guard_recover(Instant::now())
            .map_err(|e| e.to_string())
    });
    if let Err(problem) = ended {
        eprintln!("The agents' sessions from before could not be ended: {problem}");
    }
}

/// Ends every terminal and every session. For the app's exit, before its last commit.
pub fn end_all(app: &AppHandle) {
    let terminal = app.state::<Terminal>();
    terminal.ptys.shut_down();
    // One whose terminal would not end is not left running in the vault's list.
    if let Some(kasten) = app.state::<OpenVault>().kasten() {
        for id in terminal.live.all() {
            terminal.live.end(&kasten, &id);
        }
    }
}

/// Turns the terminal on or off for this computer. Off ends what runs in one:
/// without its pane nobody would see it work.
pub fn set_enabled(app: &AppHandle, on: bool) -> Result<(), String> {
    AppSettings::update(&config_dir(app)?, |s| s.terminal = Some(on)).map_err(|e| e.to_string())?;
    if !on {
        app.state::<Terminal>().ptys.close_all();
    }
    Ok(())
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_local_data_dir().map_err(|e| e.to_string())
}
