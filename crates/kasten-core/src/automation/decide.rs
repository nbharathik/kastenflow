//! What the person decides of a run that waits: write it, or throw it away.
//! Each run is decided once, whichever window asks.

use super::ledger::Ledger;
use super::{Run, RunState};
use crate::Kasten;
use crate::agent::ApplyOutcome;
use crate::error::{Error, Result};
use crate::time::Instant;

/// Who declines what a run had proposed, once the run is thrown away.
const DECLINED_BY: &str = "KastenFlow";

/// Writes what a run left waiting, as one commit approved by `by`. A run is
/// decided once; one whose notes changed meanwhile is told so and waits on.
pub fn apply(
    kasten: &Kasten,
    ledger: &Ledger,
    id: &str,
    by: &str,
    now: Instant,
) -> Result<ApplyOutcome> {
    // Taken first, so that two windows never write it twice.
    let mut run = ledger.settle_run(id, &[RunState::Waiting], RunState::Applied)?;
    let outcome = ledger
        .will_write(&run.session, Instant::now())
        .and_then(|()| write_waiting(kasten, &run, by, now));
    let paths = match &outcome {
        Ok(ApplyOutcome::Applied { paths, .. }) => paths.as_slice(),
        _ => &[],
    };
    // It is written: a history that cannot be kept takes nothing back.
    let _ = ledger.wrote(&run.session, paths);
    match &outcome {
        Ok(ApplyOutcome::Applied { commit, paths }) => {
            if let Some(commit) = commit {
                run.after = Some(commit.clone());
            }
            run.wrote.clone_from(paths);
            let _ = ledger.save_run(&run);
        }
        _ => {
            ledger.settle_run(id, &[RunState::Applied], RunState::Waiting)?;
        }
    }
    outcome
}

fn write_waiting(kasten: &Kasten, run: &Run, by: &str, now: Instant) -> Result<ApplyOutcome> {
    if let Some(changes) = &run.changes {
        return kasten.apply_changes(&kasten.load_changes(changes)?, by, now);
    }
    // Only proposals: each is decided in Review, and then the run is done.
    if !still_waiting(kasten, &run.proposals).is_empty() {
        return Err(Error::Invalid(
            "What it proposes waits in Review: accept or decline it there".to_owned(),
        ));
    }
    Ok(ApplyOutcome::Applied {
        commit: None,
        paths: Vec::new(),
    })
}

/// Throws away what a run left waiting: its changes, and what it proposed in
/// Review, which stays in the archive there. Once, like `apply`.
pub fn discard(kasten: &Kasten, ledger: &Ledger, id: &str) -> Result<Run> {
    let_go(kasten, ledger, id, RunState::Discarded, None)
}

/// Ends a run that waits as `to`, for the reason given, and throws away what
/// it held.
pub(super) fn let_go(
    kasten: &Kasten,
    ledger: &Ledger,
    id: &str,
    to: RunState,
    why: Option<&str>,
) -> Result<Run> {
    let mut run = ledger.settle_run(id, &[RunState::Waiting], to)?;
    run.problem = why.map(str::to_owned);
    if let Some(changes) = run.changes.take() {
        match kasten.load_changes(&changes) {
            Ok(set) => kasten.discard_changes(&set)?,
            // Gone with the cache: nothing is left to throw away.
            Err(Error::NotFound(_)) => {}
            Err(other) => return Err(other),
        }
    }
    decline(kasten, &mut run.proposals);
    ledger.save_run(&run)?;
    Ok(run)
}

/// Declines the proposals that still wait, and keeps those it could not.
pub(super) fn decline(kasten: &Kasten, proposals: &mut Vec<String>) {
    let waiting = still_waiting(kasten, proposals);
    proposals.retain(|id| {
        waiting.contains(id)
            && kasten
                .reject_proposal(id, DECLINED_BY, Instant::now())
                .is_err()
    });
}

fn still_waiting(kasten: &Kasten, proposals: &[String]) -> Vec<String> {
    if proposals.is_empty() {
        return Vec::new();
    }
    let pending = kasten.proposals().unwrap_or_default();
    pending
        .into_iter()
        .map(|p| p.id)
        .filter(|id| proposals.contains(id))
        .collect()
}
