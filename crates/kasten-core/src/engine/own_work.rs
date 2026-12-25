//! The newest thing in each project the person changed themselves, for "where
//! I was": read from History, which says who made each change. An agent's
//! commits, what another program or a sync brought, and links that merely
//! followed a rename are no work of the person's.
//!
//! Read newest first and only until every project has one, then kept: after a
//! new commit only the commits since are read.

use std::collections::{HashMap, HashSet};

use super::Kasten;
use super::boards::project_of;
use crate::error::Result;
use crate::history::{CommitInfo, History, LINK_FOLLOWING_OPS, SpanCommit};

/// The most commits read at once. A project with nothing newer than that has
/// no answer rather than a slow one.
const MOST: usize = 2_000;

/// Ops that write files nobody worked on: brought in whole, changed outside
/// Kasten (a sync, another program), put back, or changed for a tag's name.
const NOT_WORK: [&str; 11] = [
    "init",
    "tour",
    "import",
    "add_kit",
    "add_templates",
    "restore_vault",
    "external",
    "outside",
    "put_back",
    "undo",
    "rename_tag",
];

/// The same for a person's commits, which carry no op: how their summaries start.
const NOT_WORK_SAID: [&str; 10] = [
    "init: ",
    "tour: ",
    "import: ",
    "kit: ",
    "templates: ",
    "restore: vault to ",
    "external: ",
    "put back: ",
    "undo: ",
    "tags: ",
];

/// How the summaries of a person's commits start that also rewrite the links
/// in other pages (`LINK_FOLLOWING_OPS`).
const LINK_FOLLOWING_SAID: [&str; 5] = ["rename: ", "move: ", "nest: ", "convert: ", "trash: "];

/// Whether the commit is one of `ops`, or, having no op, says it is.
fn is_one_of(info: &CommitInfo, ops: &[&str], said: &[&str]) -> bool {
    match info.op.as_deref() {
        Some(op) => ops.contains(&op),
        None => said.iter().any(|start| info.summary.starts_with(start)),
    }
}

/// A file and when the person last changed it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Own {
    pub path: String,
    /// Milliseconds since the Unix epoch.
    pub at: u64,
}

/// What was read, and the newest commit it was read at.
#[derive(Debug, Default)]
pub(super) struct KeptOwn {
    head: String,
    by_folder: HashMap<String, Own>,
}

/// What a stretch of commits says, read newest first.
#[derive(Default)]
struct Stretch {
    found: HashMap<String, Own>,
    /// Where a file that was moved is now, by where it was.
    moved: HashMap<String, String>,
    /// A change made before the stretch was taken back in it.
    undoes_older: bool,
}

fn is_work(commit: &SpanCommit) -> bool {
    let info = &commit.info;
    !info.agent
        && !commit.root
        && info.op.as_deref() != Some("propose")
        && !is_one_of(info, &NOT_WORK, &NOT_WORK_SAID)
}

impl Stretch {
    /// Follows `ids`, newest first. With `enough`, it stops once that many
    /// projects have an answer.
    fn read(
        history: &History,
        ids: &[String],
        enough: Option<usize>,
        there: &dyn Fn(&str) -> bool,
    ) -> Result<Stretch> {
        let known: HashSet<&str> = ids.iter().map(String::as_str).collect();
        let mut dead: HashSet<String> = HashSet::new();
        let mut out = Stretch::default();
        for id in ids {
            if enough.is_some_and(|n| out.found.len() >= n) {
                break;
            }
            let Some(commit) = history.commit_under(id, "projects")? else {
                continue;
            };
            // What was taken back, and the taking back, changed nothing in the end.
            if dead.contains(id) {
                continue;
            }
            if let Some(undone) = &commit.info.undoes {
                out.undoes_older |= !known.contains(undone.as_str());
                dead.insert(undone.clone());
                continue;
            }
            out.take(&commit, there);
        }
        Ok(out)
    }

    fn take(&mut self, commit: &SpanCommit, there: &dyn Fn(&str) -> bool) {
        let follows = is_one_of(&commit.info, &LINK_FOLLOWING_OPS, &LINK_FOLLOWING_SAID)
            && commit
                .changes
                .iter()
                .any(|c| c.from.is_some() || c.before.is_none() || c.after.is_none());
        let work = is_work(commit);
        let mut moves = Vec::new();
        for change in &commit.changes {
            if change.after.is_none() {
                continue;
            }
            let now = self.moved.get(&change.path).unwrap_or(&change.path).clone();
            if let Some(from) = &change.from {
                moves.push((from.clone(), now.clone()));
            }
            let only_links = follows && change.from.is_none() && change.before.is_some();
            if !work || only_links || !there(&now) {
                continue;
            }
            if let Some(folder) = project_of(&now) {
                self.found.entry(folder).or_insert(Own {
                    path: now,
                    at: commit.info.time,
                });
            }
        }
        self.moved.extend(moves);
    }
}

impl Kasten {
    /// The newest thing the person changed in each of `folders`, by folder.
    /// `there` says whether a path is something the app lists. A vault
    /// without history knows of none.
    pub(super) fn own_work(
        &self,
        folders: &HashSet<&str>,
        there: &dyn Fn(&str) -> bool,
    ) -> Result<HashMap<String, Own>> {
        let Some(history) = self.history.get() else {
            return Ok(HashMap::new());
        };
        let mut out = self.kept_own_work(history, folders, there)?;
        // Edits that wait for their commit are the person's too.
        let edits = self.state().edits.clone();
        for (path, at) in edits {
            let Some(folder) = project_of(&path) else {
                continue;
            };
            if out.get(&folder).is_none_or(|own| at > own.at) && there(&path) {
                out.insert(folder, Own { path, at });
            }
        }
        Ok(out)
    }

    fn kept_own_work(
        &self,
        history: &History,
        folders: &HashSet<&str>,
        there: &dyn Fn(&str) -> bool,
    ) -> Result<HashMap<String, Own>> {
        let Some(head) = history.head() else {
            return Ok(HashMap::new());
        };
        let mut kept = self.kept_own_work.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(found) = kept.as_mut() {
            let current = found.head == head || found.catch_up(history, &head, there)?;
            if current && found.by_folder.values().all(|own| there(&own.path)) {
                return Ok(found.by_folder.clone());
            }
        }
        let ids = history.newest_ids(MOST)?;
        let by_folder = Stretch::read(history, &ids, Some(folders.len()), there)?.found;
        *kept = Some(KeptOwn {
            head,
            by_folder: by_folder.clone(),
        });
        Ok(by_folder)
    }
}

impl KeptOwn {
    /// Takes in the commits made since; false when everything has to be read
    /// again (the history was rewritten, an older change was taken back, or a
    /// page left its project).
    fn catch_up(
        &mut self,
        history: &History,
        head: &str,
        there: &dyn Fn(&str) -> bool,
    ) -> Result<bool> {
        let Some(ids) = history.ids_since(&self.head, MOST)? else {
            return Ok(false);
        };
        let Stretch {
            found,
            moved,
            undoes_older,
        } = Stretch::read(history, &ids, None, there)?;
        if undoes_older {
            return Ok(false);
        }
        for (folder, own) in &mut self.by_folder {
            if let Some(path) = moved.get(&own.path) {
                own.path.clone_from(path);
            }
            // It left the project: what the person changed there before it is
            // in the commits read long ago.
            if project_of(&own.path).as_ref() != Some(folder) {
                return Ok(false);
            }
        }
        self.by_folder.extend(found);
        self.head = head.to_owned();
        Ok(true)
    }
}
