//! The last answers of `log`, kept so that a page's history is not looked up
//! from the newest entry to the first each time it is shown. An answer is good
//! while HEAD is where it was. When HEAD has moved on by plain entries, each
//! with one parent, down to that old HEAD, only those are looked at and put in
//! front. Anything else (a merge, a history that was replaced or is another
//! branch) makes the answer again from the start.

use std::collections::{HashMap, VecDeque};
use std::path::Path;

use git2::{Commit, ObjectType, Oid, Repository};

use super::log::entry_id;
use super::log::{CommitInfo, info};
use super::log_walk::is_about;
use crate::error::Result;

/// Answers kept: the vault's, and those of the pages looked at last.
const MOST: usize = 16;
/// The longest answer kept.
const MOST_ENTRIES: usize = 1_000;
/// Makings kept (who made which page).
const MOST_MADE: usize = 256;
/// More new entries than this are not worth walking one by one.
const MOST_NEW: usize = 1_000;

struct Kept {
    path: Option<String>,
    head: Oid,
    entries: Vec<CommitInfo>,
    /// Nothing older belongs to it.
    whole: bool,
}

#[derive(Default)]
pub(super) struct KeptLogs(VecDeque<Kept>);

/// Looks at the entries from `head` back to `old` (not at it), the newest
/// first, when they are one line of entries with one parent each. False when
/// they are not, or when `look` says to stop.
fn each_since(
    repo: &Repository,
    head: Oid,
    old: Oid,
    look: &mut dyn FnMut(&Commit) -> Result<bool>,
) -> Result<bool> {
    let mut at = head;
    for _ in 0..MOST_NEW {
        if at == old {
            return Ok(true);
        }
        let commit = repo.find_commit(at)?;
        if commit.parent_count() != 1 || !look(&commit)? {
            return Ok(false);
        }
        at = commit.parent_id(0)?;
    }
    Ok(false)
}

/// The new entries about `path`, or None when what is kept is no good.
fn since(
    repo: &Repository,
    head: Oid,
    old: Oid,
    path: Option<&str>,
) -> Result<Option<Vec<CommitInfo>>> {
    let mut out = Vec::new();
    let moves = path.filter(|path| path.ends_with(".deck") || path.ends_with(".md"));
    let whole = each_since(repo, head, old, &mut |commit| {
        if is_about(repo, commit, path)? {
            // A deck or a page that came to its place or left it may have been moved: what
            // is kept is then not the history of the file that is there now.
            if let Some(file) = moves {
                let now = entry_id(&commit.tree()?, file).is_some();
                if now != entry_id(&commit.parent(0)?.tree()?, file).is_some() {
                    return Ok(false);
                }
            }
            out.push(info(commit));
        }
        Ok(true)
    })?;
    Ok(whole.then_some(out))
}

impl KeptLogs {
    /// The `limit` newest entries about `path` at `head`, if what is kept
    /// tells them.
    pub(super) fn get(
        &mut self,
        repo: &Repository,
        head: Oid,
        path: Option<&str>,
        limit: usize,
    ) -> Result<Option<Vec<CommitInfo>>> {
        let Some(at) = self.0.iter().position(|kept| kept.path.as_deref() == path) else {
            return Ok(None);
        };
        // Taken out: it goes back in front, or not at all when it is no good.
        let Some(mut kept) = self.0.remove(at) else {
            return Ok(None);
        };
        if !kept.whole && kept.entries.len() < limit {
            return Ok(None);
        }
        if kept.head != head {
            let Some(mut entries) = since(repo, head, kept.head, path)? else {
                return Ok(None);
            };
            entries.append(&mut kept.entries);
            kept.whole &= entries.len() <= MOST_ENTRIES;
            entries.truncate(MOST_ENTRIES);
            kept.entries = entries;
            kept.head = head;
            if !kept.whole && kept.entries.len() < limit {
                return Ok(None);
            }
        }
        let answer = kept.entries.iter().take(limit).cloned().collect();
        self.0.push_front(kept);
        Ok(Some(answer))
    }

    /// Keeps what `log` found for `limit` entries at `head`.
    pub(super) fn keep(
        &mut self,
        head: Oid,
        path: Option<&str>,
        limit: usize,
        entries: &[CommitInfo],
    ) {
        if entries.len() > MOST_ENTRIES {
            return;
        }
        self.0.retain(|kept| kept.path.as_deref() != path);
        self.0.truncate(MOST - 1);
        self.0.push_front(Kept {
            path: path.map(str::to_owned),
            head,
            entries: entries.to_vec(),
            whole: entries.len() < limit,
        });
    }
}

/// The entry that made each page asked about, with the HEAD it was found at.
#[derive(Default)]
pub(super) struct KeptMakings(HashMap<String, (Oid, CommitInfo)>);

impl KeptMakings {
    /// The entry that made `path`, if what is kept still tells it: no entry
    /// since has made it, taken it away or put something else in its place.
    /// Changes to its text do not matter.
    pub(super) fn get(
        &mut self,
        repo: &Repository,
        head: Oid,
        path: &str,
    ) -> Result<Option<CommitInfo>> {
        let Some((found_at, made)) = self.0.remove(path) else {
            return Ok(None);
        };
        let kind = |commit: &Commit| -> Result<Option<ObjectType>> {
            let entry = commit.tree()?.get_path(Path::new(path)).ok();
            Ok(entry.and_then(|entry| entry.kind()))
        };
        let stands = each_since(repo, head, found_at, &mut |commit| {
            Ok(kind(commit)? == kind(&commit.parent(0)?)?)
        })?;
        if !stands {
            return Ok(None);
        }
        self.0.insert(path.to_owned(), (head, made.clone()));
        Ok(Some(made))
    }

    pub(super) fn keep(&mut self, head: Oid, path: &str, made: &CommitInfo) {
        if self.0.len() >= MOST_MADE {
            self.0.clear();
        }
        self.0.insert(path.to_owned(), (head, made.clone()));
    }
}
