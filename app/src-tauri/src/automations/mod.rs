//! Automations while the app is open: a clock that looks for what is due, a
//! thread that runs it, one after the other, and the window's calls. What an
//! automation is, when it is due and what a run does is kasten-core's
//! (`automation`); which are on and what came of them is kept in the app's
//! data on this computer, a folder for each vault, beside the saved chats.

mod clock;
pub mod commands;
mod engines;
#[cfg(test)]
mod tests;
pub mod views;

use std::sync::{Arc, OnceLock};

use kasten_core::Kasten;
use kasten_core::automation::FOLDER;
use kasten_core::automation::ledger::Ledger;
use tauri::{AppHandle, Emitter, Manager};

use crate::closing::MAIN;
use crate::notify::{Notice, tell};
use clock::{Clock, News};

/// The open vault's clock; none until the vault is open.
#[derive(Default)]
pub struct Automations(OnceLock<Arc<Clock>>);

impl Automations {
    fn clock(&self) -> Result<Arc<Clock>, String> {
        self.0
            .get()
            .cloned()
            .ok_or_else(|| "Automations are not ready yet. Try again in a moment.".to_owned())
    }
}

/// Tells the main window that a file or a run changed.
fn changed(app: &AppHandle) {
    let _ = app.emit_to(MAIN, "automations-changed", ());
}

/// Starts the clock of the vault that has just opened.
pub fn start(app: &AppHandle, kasten: &Arc<Kasten>) {
    let Ok(data) = app.path().app_local_data_dir() else {
        eprintln!("Automations cannot run: this computer has no folder for the app's data");
        return;
    };
    let vault = crate::chat::store::vault_hash(&kasten.root().display().to_string());
    let window = app.clone();
    let clock = Arc::new(Clock::new(
        Arc::clone(kasten),
        Ledger::open(&data.join("automations").join(vault)),
        Box::new(engines::Engines::new(app.clone())),
        Box::new(move |news| {
            match news {
                News::Changed => {}
                News::Waiting => tell(&window, Notice::AutomationWaiting),
                News::Failed => tell(&window, Notice::AutomationFailed),
            }
            changed(&window);
        }),
    ));
    if app.state::<Automations>().0.set(Arc::clone(&clock)).is_ok() {
        clock::start(&clock);
    }
}

/// Stops what runs, and ends the programs it started, as the app closes.
pub fn stop(app: &AppHandle) {
    if let Some(clock) = app.state::<Automations>().0.get() {
        clock.close(engines::kill_all);
    }
}

/// Files changed outside the app: the window hears of it when an automation
/// may be among them.
pub fn files_changed(app: &AppHandle, paths: &[String], everything: bool) {
    let ours = |path: &String| {
        path.split_once('/')
            .is_some_and(|(folder, _)| folder == FOLDER)
    };
    if everything || paths.iter().any(ours) {
        changed(app);
    }
}

/// The automations that are on and whose last run failed, for Health.
pub fn failures(app: &AppHandle) -> Vec<views::Failure> {
    app.state::<Automations>()
        .0
        .get()
        .and_then(|clock| views::failures(&clock.kasten, &clock.ledger).ok())
        .unwrap_or_default()
}
