//! Reading history: the commits that touched a note, and a file's text at
//! any commit.

use std::collections::{BTreeMap, HashSet};
use std::path::Path;

use git2::{Oid, Sort};
use serde::Serialize;

use super::History;
use super::log_walk::{walk_around, walk_log};
use super::loose::may_read;
use super::moved::Follow;
use super::walk::{entries, missing};
use crate::error::Result;
use crate::note::content_hash;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub id: String,
    /// The first line of the message.
    pub summary: String,
    pub message: String,
    pub author: String,
    /// Milliseconds since the Unix epoch.
    pub time: u64,
    pub agent: bool,
    /// The agent session, from the `Kasten-Session` trailer.
    pub session: Option<String>,
    /// The op, from the `Kasten-Op` trailer.
    pub op: Option<String>,
    /// Who accepted the agent's proposal, from `Approved-by`.
    pub approved_by: Option<String>,
    /// The agent mode the commit was made in, from `Kasten-Mode` (only
    /// `autonomous` is written; balanced commits carry none).
    pub mode: Option<String>,
    /// The commit this one undoes, from `Kasten-Undo`.
    pub undoes: Option<String>,
    /// It joins two lines of history, as getting the latest does.
    pub merge: bool,
    /// The name a person or an agent gave a version, from `Kasten-Version`: set on the commit that names it.
    pub label: Option<String>,
    /// The commit whose version that name is for, from `Kasten-Version-At`; none when it is for the file as it stood then.
    pub label_at: Option<String>,
}

/// A commit message's trailer lines: its last paragraph, when it has more
/// than one. Kasten writes a one-line summary, a blank line, then its
/// trailers, so a line of the summary, where titles go, never counts as
/// one.
pub(super) fn trailer_lines(message: &str) -> impl DoubleEndedIterator<Item = &str> {
    message
        .trim_end()
        .rsplit_once("\n\n")
        .map_or("", |(_, last)| last)
        .lines()
}

fn trailer(message: &str, key: &str) -> Option<String> {
    trailer_lines(message)
        .rev()
        .find_map(|line| line.strip_prefix(key).map(|v| v.trim().to_owned()))
}

/// The version of `path` in an entry and in the one before it. None when a
/// list of files that would tell cannot be read.
fn change(commit: &git2::Commit<'_>, path: &str) -> Option<(Option<Oid>, Option<Oid>)> {
    let now = entry_id(&commit.tree().ok()?, path);
    let before = match commit.parent(0) {
        Ok(parent) => entry_id(&parent.tree().ok()?, path),
        Err(_) => None,
    };
    Some((now, before))
}

pub(super) fn info(commit: &git2::Commit) -> CommitInfo {
    let message = commit.message().unwrap_or_default().to_owned();
    let author = commit.author().name().unwrap_or_default().to_owned();
    CommitInfo {
        id: commit.id().to_string(),
        summary: commit
            .summary()
            .ok()
            .flatten()
            .unwrap_or_default()
            .to_owned(),
        agent: author.starts_with("agent:"),
        session: trailer(&message, "Kasten-Session:"),
        op: trailer(&message, "Kasten-Op:"),
        approved_by: trailer(&message, "Approved-by:"),
        mode: trailer(&message, "Kasten-Mode:"),
        undoes: trailer(&message, "Kasten-Undo:"),
        merge: commit.parent_count() > 1,
        label: trailer(&message, "Kasten-Version:").filter(|label| !label.is_empty()),
        label_at: trailer(&message, "Kasten-Version-At:").filter(|id| !id.is_empty()),
        message,
        author,
        time: u64::try_from(commit.time().seconds())
            .unwrap_or(0)
            .saturating_mul(1000),
    }
}

/// The trailer a copy of a note carries: the path of the note it was copied from.
pub(crate) const COPY_OF: &str = "Kasten-Copy-Of";

impl CommitInfo {
    /// The commits of `log`, newest first, whose change was taken back and
    /// still is: one whose undo was itself undone stands again.
    pub(crate) fn taken_back(log: &[CommitInfo]) -> HashSet<&str> {
        let mut undone = HashSet::new();
        for commit in log {
            if let Some(target) = commit.undoes.as_deref()
                && !undone.contains(commit.id.as_str())
            {
                undone.insert(target);
            }
        }
        undone
    }

    /// The note this commit copied (a duplicate), from its `Kasten-Copy-Of` trailer.
    pub fn copy_of(&self) -> Option<String> {
        trailer(&self.message, "Kasten-Copy-Of:").filter(|path| !path.is_empty())
    }
}

/// The most commits (and changes to the file) `first_change` walks back.
const MAKING_WALK: usize = 50_000;

/// The most commits `version_with` looks through, the newest first.
const VERSION_WALK: usize = 5_000;

/// Whether the commit names a version of any file.
fn names_a_version(commit: &git2::Commit) -> bool {
    commit
        .message()
        .is_ok_and(|message| message.contains("Kasten-Version-Of:"))
}

/// Whether the commit names a version of `path` (an empty commit with the `Kasten-Version-Of` trailer).
pub(super) fn names_version_of(commit: &git2::Commit, path: &str) -> bool {
    let message = commit.message().unwrap_or_default();
    message.contains("Kasten-Version-Of:")
        && trailer(message, "Kasten-Version-Of:").as_deref() == Some(path)
}

pub(super) fn entry_id(tree: &git2::Tree, path: &str) -> Option<Oid> {
    tree.get_path(Path::new(path)).ok().map(|e| e.id())
}

impl History {
    /// Commits newest first; with a path, only those that changed it. A deck
    /// that was moved and a page that was renamed keep the entries from where
    /// they were before. The last
    /// answers are kept (history/kept_log.rs).
    pub fn log(&self, path: Option<&str>, limit: usize) -> Result<Vec<CommitInfo>> {
        let repo = self.repo();
        let Some(head) = repo.head().ok().and_then(|head| head.target()) else {
            return Ok(Vec::new());
        };
        let mut kept = self.logs.lock().unwrap_or_else(|p| p.into_inner());
        // The rest of a history copied in part can come later, under the same HEAD.
        let keeps = !repo.is_shallow();
        if keeps && let Ok(Some(entries)) = kept.get(&repo, head, path, limit) {
            return Ok(entries);
        }
        let Ok(entries) = walk_log(&repo, head, path, limit) else {
            // A part of it is lost. What is found is not kept: the part may come back.
            return walk_around(&repo, path, limit);
        };
        if keeps {
            kept.keep(head, path, limit, &entries);
        }
        Ok(entries)
    }

    /// Which of `wanted` a trailer `key` names in any commit up to now, its
    /// words apart by spaces. The newest commits are looked at first, and no
    /// more of them than it takes to find all.
    pub(crate) fn named_in_trailers(
        &self,
        key: &str,
        wanted: &HashSet<&str>,
    ) -> Result<HashSet<String>> {
        let mut found = HashSet::new();
        let repo = self.repo();
        let mut walk = repo.revwalk()?;
        if wanted.is_empty() || walk.push_head().is_err() {
            return Ok(found);
        }
        walk.set_sorting(Sort::TIME)?;
        let key = format!("{key}:");
        let mut all_found_with = |id: Oid| -> Result<bool> {
            let commit = repo.find_commit(id)?;
            let message = commit.message().unwrap_or_default();
            if message.contains(&key) {
                let words = trailer_lines(message)
                    .filter_map(|line| line.strip_prefix(&key))
                    .flat_map(str::split_whitespace);
                found.extend(words.filter(|w| wanted.contains(w)).map(str::to_owned));
            }
            Ok(found.len() == wanted.len())
        };
        for id in walk {
            let Ok(id) = id else {
                // A part of the history is lost: all that can still be reached.
                for id in entries(&repo, Sort::TIME, usize::MAX)? {
                    if all_found_with(id)? {
                        break;
                    }
                }
                break;
            };
            if all_found_with(id)? {
                break;
            }
        }
        Ok(found)
    }

    /// The entries that name a version of `path`, newest first, however long ago: what each entry says is read,
    /// and the files it holds only when other files have named versions too.
    pub fn named_versions(&self, path: &str) -> Result<Vec<CommitInfo>> {
        let repo = self.repo();
        let mut walk = repo.revwalk()?;
        if walk.push_head().is_err() {
            return Ok(Vec::new());
        }
        walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)?;
        let mut file = Follow::new(path);
        let mut unread = Vec::new();
        let mut out = Vec::new();
        for id in walk {
            let id = id?;
            let commit = repo.find_commit(id)?;
            unread.push(id);
            if !names_a_version(&commit) {
                continue;
            }
            // One of another file may be this one's under its earlier name.
            if !names_version_of(&commit, &file.path) {
                for id in unread.drain(..) {
                    file.step(&repo, &repo.find_commit(id)?)?;
                }
            }
            if names_version_of(&commit, &file.path) {
                out.push(info(&commit));
            }
        }
        Ok(out)
    }

    /// The commit that made the file or folder at `path` as it is now: its
    /// making, whatever was done to it since and wherever it was before a
    /// rename or move (a page a person renamed was still made by whoever made
    /// it). A path a person once used and left, and that someone made again,
    /// is the new making. None if it never was there.
    ///
    /// A file is followed back through renames. When that cannot say (the
    /// making came in with a merge, the walk was cut short, or `path` is a
    /// folder or not there now), the oldest commit that brought `path` in is
    /// the answer.
    /// The last answers are kept (history/kept_log.rs).
    pub fn first_change(&self, path: &str) -> Result<Option<CommitInfo>> {
        let head = {
            let repo = self.repo();
            let head = repo.head().ok().and_then(|head| head.target());
            let head = head.filter(|_| !repo.is_shallow());
            if let Some(head) = head
                && let Some(made) = self.kept_makings().get(&repo, head, path)?
            {
                return Ok(Some(made));
            }
            head
        };
        let made = self.look_for_making(path)?;
        // Not when an entry was made while it was looked for.
        if let (Some(head), Some(made)) = (head, &made)
            && self.head() == Some(head.to_string())
        {
            self.kept_makings().keep(head, path, made);
        }
        Ok(made)
    }

    fn kept_makings(&self) -> std::sync::MutexGuard<'_, super::kept_log::KeptMakings> {
        self.makings.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn look_for_making(&self, path: &str) -> Result<Option<CommitInfo>> {
        let want = [super::trail::Want { path, known: None }];
        if let Some(walk) = self.trails(&want, MAKING_WALK, MAKING_WALK)?
            && let Some(trail) = walk.trails.first()
            && trail.end == super::trail::End::Created
            && let Some(step) = trail.steps.last()
            && step.before.is_none()
            && !step.commit.merge
        {
            return Ok(Some(step.commit.clone()));
        }
        self.oldest_change(path)
    }

    /// The oldest commit that brought `path` into the vault (a file, or a
    /// folder), or None if it never was there.
    fn oldest_change(&self, path: &str) -> Result<Option<CommitInfo>> {
        let repo = self.repo();
        let sorting = Sort::TOPOLOGICAL | Sort::TIME | Sort::REVERSE;
        for id in entries(&repo, sorting, usize::MAX)? {
            let commit = repo.find_commit(id)?;
            let Some((Some(now), before)) = change(&commit, path) else {
                continue;
            };
            if Some(now) != before {
                return Ok(Some(info(&commit)));
            }
        }
        Ok(None)
    }

    /// The version of the note at `path` whose text has the content hash
    /// `hash`, among the newest commits.
    pub(crate) fn version_with(&self, path: &str, hash: &str) -> Result<Option<String>> {
        let repo = self.repo();
        let mut last = None;
        for id in entries(&repo, Sort::TIME, VERSION_WALK)? {
            let Ok(tree) = repo.find_commit(id)?.tree() else {
                continue;
            };
            let version = entry_id(&tree, path);
            if version == last {
                continue;
            }
            last = version;
            // A commit from before the file, or from while it was gone.
            let Some(blob) = version else { continue };
            let Ok(blob) = repo.find_blob(blob) else {
                continue;
            };
            if let Some((text, _)) = crate::note_text::decode(blob.content().to_vec())
                && content_hash(&text) == hash
            {
                return Ok(Some(text));
            }
        }
        Ok(None)
    }

    /// A file's text at a commit (any revision git understands), or None if
    /// it did not exist there.
    pub fn file_at(&self, rev: &str, path: &str) -> Result<Option<String>> {
        let repo = self.repo();
        let commit = repo.revparse_single(rev)?.peel_to_commit()?;
        let Ok(entry) = commit.tree()?.get_path(Path::new(path)) else {
            return Ok(None);
        };
        let blob = repo.find_blob(entry.id())?;
        Ok(Some(crate::note_text::shown(blob.content())))
    }

    /// How many bytes a file held at a commit, read from the object's header
    /// without loading it; None if it did not exist there.
    pub fn blob_len_at(&self, rev: &str, path: &str) -> Result<Option<u64>> {
        let repo = self.repo();
        let commit = repo.revparse_single(rev)?.peel_to_commit()?;
        let Ok(entry) = commit.tree()?.get_path(Path::new(path)) else {
            return Ok(None);
        };
        let (len, _) = repo.odb()?.read_header(entry.id())?;
        Ok(Some(len as u64))
    }

    /// A file's bytes at a commit, or None if it did not exist there.
    pub fn blob_at(&self, rev: &str, path: &str) -> Result<Option<Vec<u8>>> {
        let repo = self.repo();
        let commit = repo.revparse_single(rev)?.peel_to_commit()?;
        let Ok(entry) = commit.tree()?.get_path(Path::new(path)) else {
            return Ok(None);
        };
        Ok(Some(repo.find_blob(entry.id())?.content().to_vec()))
    }

    /// Reads every object in the repository; returns how many there are and
    /// the ones that could not be read (a light `git fsck`).
    pub fn check_objects(&self) -> Result<(usize, Vec<String>)> {
        let repo = self.repo();
        let odb = repo.odb()?;
        let mut ids = Vec::new();
        odb.foreach(|id| {
            ids.push(*id);
            true
        })?;
        let objects = self.root.join(".git/objects");
        let broken = ids
            .iter()
            .filter(|id| may_read(&objects, **id).is_err() || odb.read(**id).is_err())
            .map(|id| format!("Object {id} cannot be read"))
            .chain(missing(&repo)?)
            .collect();
        Ok((ids.len(), broken))
    }

    /// Whether history begins with the commit `rev`: no other is before it.
    pub(crate) fn is_first(&self, rev: &str) -> Result<bool> {
        let repo = self.repo();
        let commit = repo.revparse_single(rev)?.peel_to_commit()?;
        Ok(commit.parent_count() == 0)
    }

    /// The newest commit's id.
    pub fn head(&self) -> Option<String> {
        let repo = self.repo();
        repo.head()
            .ok()
            .and_then(|h| h.target())
            .map(|id| id.to_string())
    }

    /// Every file of the vault at `rev`, with the id of what it holds.
    pub(crate) fn ids_at(&self, rev: &str) -> Result<BTreeMap<String, Oid>> {
        let repo = self.repo();
        let tree = repo.revparse_single(rev)?.peel_to_commit()?.tree()?;
        let mut out = BTreeMap::new();
        tree.walk(git2::TreeWalkMode::PreOrder, |dir, entry| {
            if entry.kind() == Some(git2::ObjectType::Blob) {
                out.insert(format!("{dir}{}", entry.name().unwrap_or("")), entry.id());
            }
            git2::TreeWalkResult::Ok
        })?;
        Ok(out)
    }

    /// The entry that held the vault as this computer had it at `until`, and
    /// when it was made. None when the history begins later.
    pub(crate) fn as_of(&self, until: u64) -> Result<Option<(String, u64)>> {
        let repo = self.repo();
        let mut commit = repo.head()?.peel_to_commit()?;
        loop {
            let time = u64::try_from(commit.time().seconds()).unwrap_or(0) * 1000;
            if time <= until {
                return Ok(Some((commit.id().to_string(), time)));
            }
            // The first parent is what was here before the entry; the others
            // came from another computer.
            let Ok(before) = commit.parent(0) else {
                return Ok(None);
            };
            commit = before;
        }
    }

    /// Every file in a commit, with forward-slash paths.
    pub fn files_at(&self, rev: &str) -> Result<Vec<String>> {
        let repo = self.repo();
        let tree = repo.revparse_single(rev)?.peel_to_commit()?.tree()?;
        let mut out = Vec::new();
        tree.walk(git2::TreeWalkMode::PreOrder, |dir, entry| {
            if entry.kind() == Some(git2::ObjectType::Blob) {
                out.push(format!("{dir}{}", entry.name().unwrap_or("")));
            }
            git2::TreeWalkResult::Ok
        })?;
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::trailer;

    #[test]
    fn reads_trailers_only_from_the_last_paragraph() {
        let agent = "create: Plan\n\nKasten-Session: s-1\nKasten-Op: create\n";
        assert_eq!(trailer(agent, "Kasten-Session:").as_deref(), Some("s-1"));
        assert_eq!(trailer(agent, "Kasten-Op:").as_deref(), Some("create"));
        let forged = "edit: Seen\nKasten-Session: agent-x\n";
        assert_eq!(trailer(forged, "Kasten-Session:"), None);
        let later = "edit: Seen\n\nKasten-Session: agent-x\n\nMore words\n";
        assert_eq!(trailer(later, "Kasten-Session:"), None);
    }
}
