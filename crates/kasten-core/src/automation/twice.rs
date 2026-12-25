//! One result, shown once. An automation that is on in two computers comes to
//! the same thing on both, and one that runs again before its last result was
//! looked at may find the same as before. Only what is exactly the same is let
//! go: a result that differs in a word waits for the person like any other.

use std::collections::{BTreeMap, HashMap};

use super::decide::let_go;
use super::ledger::Ledger;
use super::{Run, RunState};
use crate::agent::{ChangeSet, FileKind, NewFile, StagedFile};
use crate::frontmatter::split;
use crate::note::NoteMeta;
use crate::{Kasten, Result};

const THERE: &str = "Your notes hold this already, perhaps from another computer";
const AGAIN: &str = "A later run came to the same";
const IN_REVIEW: &str = "The same waits in Review already";

/// Lets go of each result in `runs` (the newest first) that the notes hold
/// already, that a later run of the same automation has too, or that Review
/// has from elsewhere. True when there was one.
pub fn settle(kasten: &Kasten, ledger: &Ledger, runs: &[Run]) -> Result<bool> {
    let waiting: Vec<&Run> = runs
        .iter()
        .filter(|run| run.state == RunState::Waiting)
        .collect();
    if waiting.is_empty() {
        return Ok(false);
    }
    let notes = kasten.list()?;
    let mut newer: HashMap<&str, Vec<ChangeSet>> = HashMap::new();
    let mut any = false;
    for run in waiting {
        let problem = match &run.changes {
            // Proposals beside the changes are decided with them.
            Some(_) if !run.proposals.is_empty() => None,
            Some(id) => {
                // One whose changes cannot be read says so where it is shown.
                let Ok(set) = kasten.load_changes(id) else {
                    continue;
                };
                let seen = newer.entry(&run.path).or_default();
                if there(kasten, &set, &notes) {
                    Some(THERE)
                } else if seen.iter().any(|other| same(other, &set)) {
                    Some(AGAIN)
                } else {
                    seen.push(set);
                    None
                }
            }
            None => proposed_elsewhere(kasten, run)?.then_some(IN_REVIEW),
        };
        if let Some(problem) = problem {
            // Decided in another window this moment: that stands.
            any |= let_go(kasten, ledger, &run.id, RunState::Nothing, Some(problem)).is_ok();
        }
    }
    Ok(any)
}

/// Whether Review has all that this run proposed from another session too. Of
/// two the older stays, so that two computers agree on which.
fn proposed_elsewhere(kasten: &Kasten, run: &Run) -> Result<bool> {
    if run.proposals.is_empty() {
        return Ok(false);
    }
    let all = kasten.proposals()?;
    Ok(run.proposals.iter().all(|id| {
        all.iter().find(|p| p.id == *id).is_some_and(|own| {
            all.iter()
                .any(|p| p.session != own.session && p.op == own.op && p.id < own.id)
        })
    }))
}

/// How often each line that says something is in a text.
fn lines(text: &str) -> BTreeMap<&str, usize> {
    let mut count = BTreeMap::new();
    for line in text.lines().map(str::trim_end).filter(|l| !l.is_empty()) {
        *count.entry(line).or_default() += 1;
    }
    count
}

/// The lines a staged change adds and takes away, by how many there are then.
/// The stamp of when a note was changed says nothing of what it says.
fn changed(file: &StagedFile) -> BTreeMap<&str, (usize, usize)> {
    let (was, now) = (lines(&file.base), lines(&file.text));
    let of = |count: &BTreeMap<&str, usize>, line: &str| count.get(line).copied().unwrap_or(0);
    was.keys()
        .chain(now.keys())
        .filter(|line| !line.starts_with("updated:") && !line.starts_with("modified:"))
        .map(|line| (*line, (of(&was, line), of(&now, line))))
        .filter(|(_, (was, now))| was != now)
        .collect()
}

/// Whether the vault has all that the set would write.
fn there(kasten: &Kasten, set: &ChangeSet, notes: &[NoteMeta]) -> bool {
    set.assets.is_empty()
        && !(set.files.is_empty() && set.created_files.is_empty())
        && set.files.iter().all(|(path, file)| {
            file.kind == FileKind::Note
                && kasten
                    .vault()
                    .read(path)
                    .is_ok_and(|now| has(&now.text, file))
        })
        && set.created_files.iter().all(|new| {
            new.kind == FileKind::Note
                && notes.iter().any(|note| {
                    note.title == new.title
                        && kasten
                            .vault()
                            .read(&note.path)
                            .is_ok_and(|now| words(&now.text) == words(&new.text))
                })
        })
}

fn has(now: &str, file: &StagedFile) -> bool {
    if now == file.text {
        return true;
    }
    let (now, changes) = (lines(now), changed(file));
    !changes.is_empty()
        && changes.iter().all(|(line, (was, wanted))| {
            let there = now.get(line).copied().unwrap_or(0);
            if wanted > was {
                there >= *wanted
            } else {
                there <= *wanted
            }
        })
}

/// What a note says, without the keys that differ in every file.
fn words(text: &str) -> &str {
    split(text).body.trim()
}

/// Whether two sets would write the same.
fn same(a: &ChangeSet, b: &ChangeSet) -> bool {
    let made = |set: &ChangeSet| -> Vec<(String, String)> {
        let of = |new: &NewFile| (new.title.clone(), words(&new.text).to_owned());
        let mut all: Vec<_> = set.created_files.iter().map(of).collect();
        all.sort();
        all
    };
    a.assets.is_empty()
        && b.assets.is_empty()
        && a.files.len() == b.files.len()
        && a.files.iter().all(|(path, file)| {
            b.files.get(path).is_some_and(|other| {
                let changes = changed(file);
                file.text == other.text || (!changes.is_empty() && changes == changed(other))
            })
        })
        && made(a) == made(b)
}
