//! What the window is told of automations: the list, a trial and what failed.

use std::collections::HashMap;

use kasten_core::automation::file::AutomationFile;
use kasten_core::automation::ledger::Ledger;
use kasten_core::automation::run::TrialPlan;
use kasten_core::automation::{Draft, Run, RunState, twice};
use kasten_core::{Instant, Kasten};
use serde::Serialize;

use super::clock::NO_HISTORY;
use crate::chat::changes::{ChangesView, view_of};

/// A file in the list.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Automation {
    pub path: String,
    pub hash: String,
    pub title: String,
    /// None when the file cannot run; `problem` says why.
    pub draft: Option<Draft>,
    pub problem: Option<String>,
    pub on: bool,
    /// It was on, and its file changed since.
    pub changed: bool,
    pub next: Option<u64>,
    pub last: Option<Run>,
    /// Runs whose changes wait for the person.
    pub waiting: usize,
}

/// What a run would do.
#[derive(Debug, Serialize)]
pub struct Trial {
    pub steps: Vec<String>,
    pub changes: ChangesView,
    pub prompt: Option<String>,
    pub notes: Vec<String>,
}

/// An automation that is on and whose last run failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Failure {
    pub path: String,
    pub title: String,
    pub problem: String,
    /// Milliseconds since the Unix epoch.
    pub when: u64,
}

/// One automation, with its last run and how many wait.
fn view(
    kasten: &Kasten,
    ledger: &Ledger,
    file: AutomationFile,
    (last, waiting): (Option<Run>, usize),
    now: Instant,
) -> Automation {
    let switch = ledger.state_of(&file);
    let history = kasten.has_history();
    let on = switch.on && history;
    let next = on.then(|| ledger.next(&file, now)).flatten();
    let (draft, problem) = match file.draft {
        Ok(draft) => (Some(draft), (!history).then(|| NO_HISTORY.to_owned())),
        Err(problem) => (None, Some(problem)),
    };
    Automation {
        path: file.path,
        hash: file.hash,
        title: file.title,
        draft,
        problem,
        on,
        changed: switch.changed,
        next: next.map(|at| at.millis),
        last,
        waiting,
    }
}

/// Runs looked through for the list, newest first: years of history must not
/// make it slow to open.
const RECENT: usize = 1_000;

/// The last run of each automation, by path, and how many of its runs wait.
/// A result that is there already is let go first, so it is never shown, and
/// one that is on stays so when a tag in its file got another name.
fn known(
    kasten: &Kasten,
    ledger: &Ledger,
) -> kasten_core::Result<HashMap<String, (Option<Run>, usize)>> {
    ledger.follow(kasten)?;
    let mut kept = ledger.runs(None, RECENT)?;
    if twice::settle(kasten, ledger, &kept)? {
        kept = ledger.runs(None, RECENT)?;
    }
    let mut runs: HashMap<String, (Option<Run>, usize)> = HashMap::new();
    for run in kept {
        let (last, waiting) = runs.entry(run.path.clone()).or_default();
        *waiting += usize::from(run.state == RunState::Waiting);
        // The newest comes first.
        last.get_or_insert(run);
    }
    Ok(runs)
}

/// Every automation of the vault.
pub fn list(
    kasten: &Kasten,
    ledger: &Ledger,
    now: Instant,
) -> kasten_core::Result<Vec<Automation>> {
    let mut runs = known(kasten, ledger)?;
    Ok(kasten
        .automations()?
        .into_iter()
        .map(|file| {
            let of_it = runs.remove(&file.path).unwrap_or_default();
            view(kasten, ledger, file, of_it, now)
        })
        .collect())
}

/// The automation a call was about, as the list shows it.
pub fn one(
    kasten: &Kasten,
    ledger: &Ledger,
    file: AutomationFile,
    now: Instant,
) -> kasten_core::Result<Automation> {
    let of_it = known(kasten, ledger)?
        .remove(&file.path)
        .unwrap_or_default();
    Ok(view(kasten, ledger, file, of_it, now))
}

pub fn trial(kasten: &Kasten, plan: TrialPlan) -> Result<Trial, String> {
    Ok(Trial {
        changes: view_of(kasten, &plan.set)?,
        steps: plan.words,
        prompt: plan.prompt,
        notes: plan.notes,
    })
}

/// What a run holds for the person to look at; nothing for one without changes.
pub fn changes(kasten: &Kasten, run: &Run) -> Result<ChangesView, String> {
    let Some(id) = &run.changes else {
        return Ok(ChangesView {
            id: String::new(),
            files: Vec::new(),
            pictures: Vec::new(),
            steps: Vec::new(),
        });
    };
    view_of(kasten, &kasten.load_changes(id).map_err(|e| e.to_string())?)
}

pub fn failures(kasten: &Kasten, ledger: &Ledger) -> kasten_core::Result<Vec<Failure>> {
    let mut runs = known(kasten, ledger)?;
    let mut failed = Vec::new();
    for file in kasten.automations()? {
        if !ledger.state_of(&file).on {
            continue;
        }
        let (last, _) = runs.remove(&file.path).unwrap_or_default();
        if let Some(run) = last.filter(|run| run.state == RunState::Failed) {
            failed.push(Failure {
                path: file.path,
                title: file.title,
                problem: run.problem.unwrap_or_default(),
                when: run.ended.unwrap_or(run.started),
            });
        }
    }
    Ok(failed)
}
