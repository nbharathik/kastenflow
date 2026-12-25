//! Taking in what the web viewer captured (captures.rs). A capture for the
//! inbox is a note already and stays as it came. One for a day of the journal
//! goes to the end of that day's page, and its file to the trash: all that
//! wait in one change, which one undo takes back whole.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;

use serde::Serialize;

use super::trashing::with_companions;
use super::{Change, Kasten};
use crate::captures::{self, Capture, TRAILER};
use crate::error::Result;
use crate::history::Actor;
use crate::journal_path::journal_path;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::{MOST_NOTE_BYTES, Vault};

/// The largest file taken in as a capture. What a person writes on a phone is
/// far below it; a larger file stays in the inbox, where they can look at it.
const MOST_BYTES: u64 = 1024 * 1024;

/// What `take_in_captures` did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TakenIn {
    /// Always empty: a capture without a day stays where it came, so only
    /// whoever brought the files in knows which of them are new.
    pub notes: Vec<String>,
    /// How many captures went into the journal.
    pub lines: usize,
    /// The days they went to, the earliest first.
    pub days: Vec<String>,
    /// The history entry that holds it, for Undo.
    pub commit: Option<String>,
}

/// What is to be done with the captures that wait.
#[derive(Default)]
struct Plan {
    /// For each day, what goes to the end of its page, the oldest first.
    days: BTreeMap<String, Vec<Capture>>,
    /// Captures that are in the journal already and came once more.
    again: Vec<Capture>,
}

fn count(n: usize, one: &str) -> String {
    match n {
        1 => format!("1 {one}"),
        n => format!("{n} {one}s"),
    }
}

/// The captures that wait for a day of the journal, the oldest first. Only
/// the one folder is read. A file that is a link, holds nothing, is too large
/// or cannot be read is passed over, and stays where it is.
fn waiting(vault: &Vault) -> Vec<Capture> {
    // A folder that cannot be listed (it may be a link) has none to offer.
    let files = vault.files_in(captures::FOLDER, ".md").unwrap_or_default();
    let mut found: Vec<Capture> = files
        .iter()
        .filter(|file| file.size <= MOST_BYTES)
        .filter_map(|file| captures::read(&file.path, &vault.read(&file.path).ok()?.text))
        .filter(|capture| capture.day.is_some() && !capture.text.is_empty())
        .collect();
    // By the moment, not the text: two phones may write other offsets. The id
    // tells apart what was written within one second.
    found.sort_by_cached_key(|c| {
        (
            crate::days::moment(Some(&c.created)),
            c.id.clone(),
            c.path.clone(),
        )
    });
    found
}

/// Whether the trash holds a file that was at `path`.
fn in_trash(vault: &Vault, path: &str) -> bool {
    fs::read_dir(vault.root().join(".trash"))
        .into_iter()
        .flatten()
        .flatten()
        .any(|stamp| stamp.path().join(path).is_file())
}

/// Whether the page of `day` can take `lines`: one that is there has to be
/// readable, and stay small enough to be listed.
fn has_room(vault: &Vault, day: &str, lines: &[Capture]) -> bool {
    let Ok(path) = journal_path(None, day) else {
        return false;
    };
    if fs::symlink_metadata(vault.root().join(&path)).is_err() {
        return true;
    }
    let more: usize = lines.iter().map(|line| line.text.len() + 4).sum();
    vault
        .read(&path)
        .is_ok_and(|page| (page.text.len() + more) as u64 <= MOST_NOTE_BYTES)
}

/// Notes in `done` the folders that `file` still lacks, outermost first.
fn note_folders(root: &Path, file: &Path, done: &mut Rollback) {
    let mut missing: Vec<&Path> = file
        .ancestors()
        .skip(1)
        .take_while(|dir| *dir != root && !dir.exists())
        .collect();
    missing.reverse();
    for dir in missing {
        done.made_folder(dir);
    }
}

impl Kasten {
    /// Puts the captures meant for a day of the journal at the end of that
    /// day's page, and their files into the trash, as one change. A day
    /// without a page gets one as if it was opened. The commit names the
    /// captures, and one that was named before is not put in again: when its
    /// file is in the trash the one that came again follows it, else the
    /// person took it back, and it stays in the inbox.
    pub fn take_in_captures(&self, now: Instant) -> Result<TakenIn> {
        if waiting(&self.vault).is_empty() {
            return Ok(TakenIn::default());
        }
        // Looked at again under the lock: another program may have been
        // taking the same ones in.
        self.lock.hold(|| {
            // Its files are its own until it is finished.
            if self.unfinished_get_latest() {
                return Ok(TakenIn::default());
            }
            let plan = self.plan_captures()?;
            if plan.days.is_empty() && plan.again.is_empty() {
                return Ok(TakenIn::default());
            }
            // What history does not hold yet, a capture that came by other
            // ways too, goes in first: only then can undo bring it back.
            self.commit_waiting()?;
            self.carry_out(&plan, now)
        })
    }

    fn plan_captures(&self) -> Result<Plan> {
        let found = waiting(&self.vault);
        let named = match self.history.get() {
            Some(history) => {
                let ids: HashSet<&str> = found.iter().map(|c| c.id.as_str()).collect();
                history.named_in_trailers(TRAILER, &ids)?
            }
            // Without a history the trash alone can tell.
            None => found
                .iter()
                .filter(|c| in_trash(&self.vault, &c.path))
                .map(|c| c.id.clone())
                .collect(),
        };
        let mut plan = Plan::default();
        let mut seen = HashSet::new();
        for capture in found {
            if named.contains(&capture.id) {
                if in_trash(&self.vault, &capture.path) {
                    plan.again.push(capture);
                }
            } else if let Some(day) = capture.day.clone()
                // Of two files with one id the second waits: it may say something else.
                && seen.insert(capture.id.clone())
            {
                plan.days.entry(day).or_default().push(capture);
            }
        }
        plan.days
            .retain(|day, lines| has_room(&self.vault, day, lines));
        Ok(plan)
    }

    fn carry_out(&self, plan: &Plan, now: Instant) -> Result<TakenIn> {
        let lines: Vec<&Capture> = plan.days.values().flatten().collect();
        let ids: Vec<&str> = lines.iter().map(|c| c.id.as_str()).collect();
        let trailers = if ids.is_empty() {
            Vec::new()
        } else {
            vec![(TRAILER, ids.join(" "))]
        };
        let message = match plan.days.keys().collect::<Vec<_>>().as_slice() {
            [] => format!("trash: {}", count(plan.again.len(), "repeated capture")),
            [day] => format!("journal: {} for {day}", count(lines.len(), "captured line")),
            days => format!(
                "journal: {} for {} days",
                count(lines.len(), "captured line"),
                days.len()
            ),
        };
        let template = self.config().journal_template;
        let actor = Actor::Human;
        let (taken, commit) = self.apply_committing(
            &actor,
            "take_in_captures",
            false,
            now.millis,
            &trailers,
            |vault| {
                let mut done = Rollback::default();
                match move_all(vault, plan, template.as_deref(), now, &mut done) {
                    Ok(paths) => Ok(Change {
                        value: TakenIn {
                            notes: Vec::new(),
                            lines: lines.len(),
                            days: plan.days.keys().cloned().collect(),
                            commit: None,
                        },
                        paths,
                        message,
                    }),
                    Err(err) => {
                        done.put_back();
                        Err(err)
                    }
                }
            },
        )?;
        Ok(TakenIn { commit, ..taken })
    }
}

/// Writes the days' pages, then moves the captures to the trash; returns
/// every path touched. In this order, power lost in between leaves a line
/// twice and never nowhere.
fn move_all(
    vault: &Vault,
    plan: &Plan,
    template: Option<&str>,
    now: Instant,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut paths = Vec::new();
    for (day, lines) in &plan.days {
        let path = journal_path(None, day)?;
        let file = vault.path_of(&path)?;
        let page = if vault.exists(&path) {
            vault.read(&path)?
        } else {
            note_folders(vault.root(), &file, done);
            let page = crate::templated::journal_day_from(vault, None, day, template, now)?;
            done.made(&file);
            page
        };
        let text = lines.iter().fold(page.text.clone(), |text, line| {
            captures::added(&text, &line.text)
        });
        done.write(&file, text.as_bytes(), Some(page.text.into_bytes()))?;
        paths.push(path);
    }
    let gone: Vec<String> = plan
        .days
        .values()
        .flatten()
        .chain(&plan.again)
        .map(|capture| capture.path.clone())
        .collect();
    // Comments a person made on a capture go with it, as with every note.
    let (files, folders) = with_companions(vault, &gone);
    let mut moved = files.clone();
    for dir in &folders {
        moved.extend(crate::companions::members(vault, dir));
    }
    let stamp =
        crate::trash::trash_with_folders(vault, &files, &folders, now, &|_, _| Ok(()), done)?;
    paths.extend(moved.iter().map(|path| format!("{stamp}/{path}")));
    paths.extend(moved);
    Ok(paths)
}
