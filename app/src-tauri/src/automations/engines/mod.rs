//! Who an automation's agent step asks: the person's own Claude Code or Codex,
//! started without a window, or the app's own chat. Nobody watches, so each
//! gets the few tools of `kasten_mcp::unattended` and nothing else: no shell,
//! no files, no web. What they change goes into the run's change set, and a
//! run that meets a limit, or does what it was never given, is ended here
//! whatever the program itself would do.
//!
//! The pieces: the arguments and the output of each program (`claude`,
//! `codex`), the watch over a program (`watch`), starting one (`program`), the
//! chat (`chat`), what a run came to so far (`tally`), and what the editor
//! shows of the engines (`about`).

mod about;
mod chat;
mod claude;
mod codex;
mod program;
mod tally;
mod watch;
mod words;

#[cfg(test)]
mod tests;

use kasten_core::automation::{Answer, Asker, Engine, Job};
use kasten_core::{Instant, Kasten};
use tauri::{AppHandle, Manager};

pub use crate::chat::cli::process::kill_all;
pub use about::{EngineInfo, Estimate, engine_infos, estimate};

use crate::chat::cli::commands::saved;
use crate::chat::cli::prefs::AllPrefs;
use crate::chat::state::ChatState;
use crate::commands::notes::OpenVault;
use watch::Bounds;

/// The engines of this computer.
pub struct Engines {
    app: AppHandle,
}

impl Engines {
    pub fn new(app: AppHandle) -> Engines {
        Engines { app }
    }

    fn prefs(&self) -> AllPrefs {
        self.app
            .try_state::<ChatState>()
            .map(|state| saved(&state))
            .unwrap_or_default()
    }

    fn chat(&self, job: &Job<'_>, bounds: &Bounds) -> Answer {
        let state = self.app.try_state::<ChatState>();
        let vault = self.app.try_state::<OpenVault>();
        let kasten = vault
            .and_then(|vault| vault.require().ok())
            .filter(|kasten| kasten.root() == job.kasten.root());
        match (state, kasten) {
            (Some(state), Some(kasten)) => chat::ask_provider(&state, &kasten, job, bounds),
            _ => no("The chat is not ready yet. Try again in a moment."),
        }
    }
}

/// An answer that is only the reason there is none.
fn no(why: impl Into<String>) -> Answer {
    Answer {
        problem: Some(why.into()),
        ..Answer::default()
    }
}

/// The notes read, each once by its path; what names no note of the vault (one
/// that is only in the change set) is left out.
fn known(kasten: &Kasten, read: Vec<String>) -> Vec<String> {
    let mut paths: Vec<String> = Vec::new();
    for path in read.iter().filter_map(|name| kasten.resolve(name).ok()) {
        if !paths.contains(&path) {
            paths.push(path);
        }
    }
    paths
}

impl Asker for Engines {
    fn ask(&self, job: &Job<'_>) -> Answer {
        let bounds = Bounds::of(&job.limits);
        let mut answer = match job.engine {
            Engine::ClaudeCode => program::claude(job, &self.prefs().claude_code, &bounds),
            Engine::Codex => program::codex(job, &bounds),
            Engine::Chat => self.chat(job, &bounds),
        };
        answer.read = known(job.kasten, answer.read);
        answer
    }
}

/// The run's change set as the engine goes on with it.
fn open_set(job: &Job<'_>) -> Result<kasten_core::agent::ChangeSet, String> {
    job.kasten
        .open_changes(job.changes, job.session, Instant::now())
        .map_err(|e| format!("The run's changes could not be opened: {e}"))
}
