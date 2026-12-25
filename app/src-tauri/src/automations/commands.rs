//! The window's calls about automations. Each works off the async threads,
//! and each that changes a file or a run tells the window so.

use std::sync::Arc;

use kasten_core::Instant;
use kasten_core::agent::ApplyOutcome;
use kasten_core::automation::{Draft, Run, RunState, run};
use tauri::{AppHandle, State};

use super::clock::{Clock, NO_HISTORY, News, thread};
use super::views::{self, Automation, Trial};
use super::{Automations, engines};
use crate::chat::changes::{ChangesView, Recalculated};
use crate::chat::state::blocking;
use crate::commands::agents::owner;
use crate::commands::notes::HUMAN;

fn words(err: kasten_core::Error) -> String {
    err.to_string()
}

/// A run whose changes may be looked at and decided: refused while it runs.
fn ended(clock: &Clock, id: &str) -> Result<Run, String> {
    let run = clock.ledger.load_run(id).map_err(words)?;
    if run.state == RunState::Running {
        return Err("This automation is still running; stop it first".to_owned());
    }
    Ok(run)
}

#[tauri::command]
pub async fn automations(state: State<'_, Automations>) -> Result<Vec<Automation>, String> {
    let clock = state.clock()?;
    blocking(move || views::list(&clock.kasten, &clock.ledger, Instant::now()).map_err(words)).await
}

/// Makes an automation, or changes the one at `path`.
#[tauri::command]
pub async fn automation_save(
    state: State<'_, Automations>,
    path: Option<String>,
    hash: Option<String>,
    draft: Draft,
) -> Result<Automation, String> {
    let clock = state.clock()?;
    blocking(move || {
        let now = Instant::now();
        let file = clock
            .kasten
            .save_automation(&HUMAN, path.as_deref(), hash.as_deref(), &draft, now)
            .map_err(words)?;
        clock.tell(News::Changed);
        views::one(&clock.kasten, &clock.ledger, file, now).map_err(words)
    })
    .await
}

#[tauri::command]
pub async fn automation_trash(state: State<'_, Automations>, path: String) -> Result<(), String> {
    let clock = state.clock()?;
    blocking(move || {
        clock
            .kasten
            .trash_automation(&HUMAN, &path, Instant::now())
            .map_err(words)?;
        clock.tell(News::Changed);
        Ok(())
    })
    .await
}

/// Turns one on, for the file the person looked at (`hash`), or off.
#[tauri::command]
pub async fn automation_switch(
    state: State<'_, Automations>,
    path: String,
    hash: String,
    on: bool,
) -> Result<Automation, String> {
    let clock = state.clock()?;
    blocking(move || switch(&clock, &path, &hash, on)).await
}

pub(super) fn switch(
    clock: &Clock,
    path: &str,
    hash: &str,
    on: bool,
) -> Result<Automation, String> {
    if on && !clock.kasten.has_history() {
        return Err(NO_HISTORY.to_owned());
    }
    let now = Instant::now();
    clock
        .ledger
        .switch(&clock.kasten, path, hash, on, now)
        .map_err(words)?;
    clock.tell(News::Changed);
    let file = clock.kasten.automation(path).map_err(words)?;
    views::one(&clock.kasten, &clock.ledger, file, now).map_err(words)
}

/// What a run would do. Changes nothing and asks no model.
#[tauri::command]
pub async fn automation_try(state: State<'_, Automations>, draft: Draft) -> Result<Trial, String> {
    let clock = state.clock()?;
    blocking(move || {
        let plan = run::try_out(&clock.kasten, &draft, Instant::now()).map_err(words)?;
        views::trial(&clock.kasten, plan)
    })
    .await
}

/// Runs one now; answers once it has begun.
#[tauri::command]
pub async fn automation_run(state: State<'_, Automations>, path: String) -> Result<Run, String> {
    let clock = state.clock()?;
    blocking(move || {
        let (run, due) = clock.press(&path, Instant::now())?;
        let (begun, going) = (run.clone(), Arc::clone(&clock));
        if let Err(err) = thread("kasten-automation-press", move || going.finish(run, &due)) {
            clock.give_up(&begun.id, format!("It could not start: {err}"));
        }
        Ok(begun)
    })
    .await
}

#[tauri::command]
pub async fn automation_stop(state: State<'_, Automations>, run: String) -> Result<(), String> {
    let clock = state.clock()?;
    blocking(move || clock.halt(&run)).await
}

/// The history, newest first: of one automation, or of all.
#[tauri::command]
pub async fn automation_runs(
    state: State<'_, Automations>,
    path: Option<String>,
    limit: usize,
) -> Result<Vec<Run>, String> {
    let clock = state.clock()?;
    blocking(move || clock.ledger.runs(path.as_deref(), limit).map_err(words)).await
}

/// What a run holds for the person to look at.
#[tauri::command]
pub async fn automation_changes(
    state: State<'_, Automations>,
    run: String,
) -> Result<ChangesView, String> {
    let clock = state.clock()?;
    blocking(move || views::changes(&clock.kasten, &clock.ledger.load_run(&run).map_err(words)?))
        .await
}

/// Writes what a run holds, as one commit approved by the person.
#[tauri::command]
pub async fn automation_apply(
    state: State<'_, Automations>,
    run: String,
) -> Result<ApplyOutcome, String> {
    let clock = state.clock()?;
    blocking(move || apply(&clock, &run)).await
}

pub(super) fn apply(clock: &Clock, id: &str) -> Result<ApplyOutcome, String> {
    ended(clock, id)?;
    let outcome = run::apply(&clock.kasten, &clock.ledger, id, &owner(), Instant::now());
    clock.tell(News::Changed);
    outcome.map_err(words)
}

/// Plans what a run holds again, on the vault as it is now.
#[tauri::command]
pub async fn automation_recalc(
    state: State<'_, Automations>,
    run: String,
) -> Result<Recalculated, String> {
    let clock = state.clock()?;
    blocking(move || {
        let run = ended(&clock, &run)?;
        let id = run
            .changes
            .filter(|_| run.state == RunState::Waiting)
            .ok_or("This run has no changes waiting")?;
        let set = clock.kasten.load_changes(&id).map_err(words)?;
        let (_, dropped) = clock
            .kasten
            .rebase_changes(&set, Instant::now())
            .map_err(words)?;
        clock.tell(News::Changed);
        Ok(Recalculated { dropped })
    })
    .await
}

/// Throws away what a run holds. The vault is not touched.
#[tauri::command]
pub async fn automation_discard(state: State<'_, Automations>, run: String) -> Result<(), String> {
    let clock = state.clock()?;
    blocking(move || {
        ended(&clock, &run)?;
        run::discard(&clock.kasten, &clock.ledger, &run).map_err(words)?;
        clock.tell(News::Changed);
        Ok(())
    })
    .await
}

/// The engines an agent's step can use on this computer.
#[tauri::command]
pub async fn automation_engines(app: AppHandle) -> Result<Vec<engines::EngineInfo>, String> {
    blocking(move || Ok(engines::engine_infos(&app))).await
}

/// What the automation may take, before it is turned on.
#[tauri::command]
pub async fn automation_estimate(draft: Draft) -> Result<engines::Estimate, String> {
    blocking(move || Ok(engines::estimate(&draft))).await
}
