//! Agent sessions in history, and undoing one: its commits are reverted
//! newest first as new commits. A later edit to the same lines stops the
//! undo and is reported, never overwritten.
//! One commit, such as an import, is undone the same way.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;

use serde::Serialize;

use super::undo_projects::{project_moved, rest_goes_along};
use super::{Change, Kasten};
use crate::agent::Session;
use crate::deck;
use crate::error::{Error, Result};
use crate::history::{Actor, CommitInfo, History};
use crate::merge::merge3;
use crate::rollback::Rollback;
use crate::time::Instant;

/// How far back history is searched for a session's commits.
const LOOK_BACK: usize = 20_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub id: String,
    pub client: String,
    /// First and last commit, in milliseconds since the Unix epoch.
    pub started: u64,
    pub last: u64,
    pub commits: usize,
    /// Every commit of the session has been undone.
    pub undone: bool,
    /// The chat's own session, when this one is of a second agent in that chat (`Session::id_beside`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chat: Option<String>,
}

/// A commit an undo could not revert without losing a later edit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoConflict {
    pub commit: String,
    pub summary: String,
    pub path: String,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Undone {
    /// The session's commits now reverted, newest first.
    pub reverted: Vec<String>,
    pub conflict: Option<UndoConflict>,
}

/// One file a commit changed, as text for showing a diff.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    pub before: Option<String>,
    pub after: Option<String>,
}

/// The name of the agent a commit is by.
fn client_of(commit: &CommitInfo) -> &str {
    commit
        .author
        .strip_prefix("agent:")
        .unwrap_or(&commit.author)
}

fn text(bytes: &[u8]) -> Option<&str> {
    std::str::from_utf8(bytes).ok()
}

/// One write of an undo: the path, the bytes to put there (None: the file
/// goes) and the bytes it holds now.
pub(super) type Write = (String, Option<Vec<u8>>, Option<Vec<u8>>);

impl Kasten {
    /// The files a commit changed, before and after (binary files as None).
    pub fn commit_changes(&self, rev: &str) -> Result<Vec<ChangedFile>> {
        let Some(history) = self.history.get() else {
            return Ok(Vec::new());
        };
        let as_text = |b: Option<Vec<u8>>| b.and_then(|b| String::from_utf8(b).ok());
        Ok(history
            .changes(rev)?
            .into_iter()
            .map(|c| ChangedFile {
                path: c.path,
                before: as_text(c.before),
                after: as_text(c.after),
            })
            .collect())
    }

    /// Agent sessions, newest first.
    pub fn sessions(&self, limit: usize) -> Result<Vec<SessionInfo>> {
        let log = self.log(None, LOOK_BACK)?;
        let undone: HashSet<&str> = log.iter().filter_map(|c| c.undoes.as_deref()).collect();
        let mut by: BTreeMap<&str, SessionInfo> = BTreeMap::new();
        for commit in log.iter().filter(|c| c.agent) {
            let Some(id) = commit.session.as_deref() else {
                continue;
            };
            let client = client_of(commit);
            let entry = by.entry(id).or_insert_with(|| SessionInfo {
                id: id.to_owned(),
                client: client.to_owned(),
                started: commit.time,
                last: commit.time,
                commits: 0,
                undone: true,
                chat: None,
            });
            entry.commits += 1;
            entry.started = entry.started.min(commit.time);
            entry.last = entry.last.max(commit.time);
            entry.undone &= undone.contains(commit.id.as_str());
        }
        let mut out: Vec<SessionInfo> = by.into_values().collect();
        // Ids of one chat begin alike, which leaves few to compare.
        let mut alike: HashMap<String, Vec<String>> = HashMap::new();
        for info in &out {
            let began = info.id.chars().take(10).collect();
            alike.entry(began).or_default().push(info.id.clone());
        }
        for info in &mut out {
            let began: String = info.id.chars().take(10).collect();
            info.chat = alike[&began]
                .iter()
                .find(|chat| Session::id_beside(chat, &info.client) == info.id)
                .cloned();
        }
        out.sort_by(|a, b| b.last.cmp(&a.last).then(b.id.cmp(&a.id)));
        out.truncate(limit);
        Ok(out)
    }

    /// Reverts a session's commits newest first, one new commit each.
    pub fn undo_session(&self, session: &str, now: Instant) -> Result<Undone> {
        self.undo_session_with(session, now, &[])
    }

    /// Reverts all that was done in the chat whose own session is `chat`,
    /// newest first: also what a second agent did, which has a session of its
    /// own beside it. For the person only: an agent takes back its own.
    pub fn undo_chat(&self, chat: &str, now: Instant) -> Result<Undone> {
        self.undo_commits(now, &[], |c| {
            c.session.as_deref().is_some_and(|session| {
                session == chat || session == Session::id_beside(chat, client_of(c))
            })
        })
    }

    /// `undo_session`, its commits carrying the extra trailers `by`: how an
    /// agent's undo says whose it was, since the revert itself is committed as
    /// the person's (it never joins the session it takes back).
    pub(super) fn undo_session_with(
        &self,
        session: &str,
        now: Instant,
        by: &[(&str, String)],
    ) -> Result<Undone> {
        self.undo_commits(now, by, |c| c.session.as_deref() == Some(session))
    }

    /// Reverts the agents' commits `ours` picks, newest first.
    fn undo_commits(
        &self,
        now: Instant,
        by: &[(&str, String)],
        ours: impl Fn(&CommitInfo) -> bool,
    ) -> Result<Undone> {
        let history = self.history_for_undo()?;
        let log = self.log(None, LOOK_BACK)?;
        let done: HashSet<String> = log.iter().filter_map(|c| c.undoes.clone()).collect();
        let commits: Vec<_> = log
            .into_iter()
            // Only an agent's commit belongs to a session, as in the digest: a
            // trailer in a person's commit never makes it one to take back.
            .filter(|c| c.agent && ours(c) && !done.contains(&c.id))
            .collect();
        let mut reverted = Vec::new();
        for commit in commits {
            if let Some(conflict) = self.revert(history, &commit, now, by)? {
                return Ok(Undone {
                    reverted,
                    conflict: Some(conflict),
                });
            }
            reverted.push(commit.id);
        }
        Ok(Undone {
            reverted,
            conflict: None,
        })
    }

    /// Reverts one commit, such as an import, as a new commit.
    pub fn undo_commit(&self, rev: &str, now: Instant) -> Result<Undone> {
        let history = self.history_for_undo()?;
        let commit = history
            .commit_info(rev)
            .map_err(|_| Error::Invalid(format!("No change {rev} in this vault's history")))?;
        // Its changes against one side are the other side's whole history.
        if commit.merge {
            return Err(Error::Invalid(format!(
                "“{}” joins two lines of history, so it can't be undone as one change. Restore the vault to a point before it instead.",
                commit.summary
            )));
        }
        let log = self.log(None, LOOK_BACK)?;
        if log
            .iter()
            .any(|c| c.undoes.as_deref() == Some(commit.id.as_str()))
        {
            return Err(Error::Invalid(format!(
                "“{}” is already undone",
                commit.summary
            )));
        }
        if let Some(conflict) = self.revert(history, &commit, now, &[])? {
            return Ok(Undone {
                reverted: Vec::new(),
                conflict: Some(conflict),
            });
        }
        Ok(Undone {
            reverted: vec![commit.id],
            conflict: None,
        })
    }

    fn history_for_undo(&self) -> Result<&History> {
        self.history.get().ok_or_else(|| {
            Error::Invalid("This vault keeps no history, so there is nothing to undo".to_owned())
        })
    }

    /// Takes one commit's changes out as a new commit, keeping later edits
    /// to other lines. A later edit on the same lines is a conflict, and
    /// then nothing is written.
    fn revert(
        &self,
        history: &History,
        commit: &CommitInfo,
        now: Instant,
        by: &[(&str, String)],
    ) -> Result<Option<UndoConflict>> {
        let changes = history.changes(&commit.id)?;
        let mut trailers = vec![("Kasten-Undo", commit.id.clone())];
        trailers.extend(by.iter().cloned());
        // Files that went along with a project and that History does not hold.
        let mut unnamed = Vec::new();
        let conflict = self.apply_with(
            &Actor::Human,
            "undo",
            false,
            now.millis,
            &trailers,
            |vault| {
                let root = vault.root();
                // Every path is checked before anything is read or written.
                let files = changes
                    .iter()
                    .map(|c| vault.tracked_file(&c.path))
                    .collect::<Result<Vec<_>>>()?;
                let stops = |path: &str, detail: &str| -> Result<Change<Option<UndoConflict>>> {
                    Ok(Change {
                        value: Some(UndoConflict {
                            commit: commit.id.clone(),
                            summary: commit.summary.clone(),
                            path: path.to_owned(),
                            detail: detail.to_owned(),
                        }),
                        paths: Vec::new(),
                        message: String::new(),
                    })
                };
                let mut writes: Vec<Write> = Vec::new();
                for (change, file) in changes.iter().zip(&files) {
                    let current = crate::atomic::read_if_there(file)?;
                    if current == change.before {
                        continue;
                    }
                    if current == change.after {
                        writes.push((change.path.clone(), change.before.clone(), current));
                        continue;
                    }
                    // Edited since: take the commit's change out, keep the later edit.
                    let merged = match (&change.before, &change.after, &current) {
                        (Some(b), Some(a), Some(c)) => match (text(b), text(a), text(c)) {
                            (Some(b), Some(a), Some(c)) => merge3(a, c, b),
                            _ => None,
                        },
                        _ => None,
                    };
                    match merged {
                        Some(m) => {
                            // Lines that merge cleanly can still make a deck the
                            // tools cannot open (a section left without its slide).
                            if change.path.ends_with(".deck")
                                && let Some(why) = deck::structure_problem(&m)
                            {
                                return stops(&change.path, &format!(
                                    "It was edited after this change, and taking the change out would leave a deck that is not usable: {why}"
                                ));
                            }
                            writes.push((change.path.clone(), Some(m.into_bytes()), current));
                        }
                        None => {
                            return stops(&change.path, match (&change.after, current) {
                                (_, None) => "It was moved or trashed after this change",
                                (None, Some(_)) => {
                                    "Another file has taken its place after this change"
                                }
                                _ => "It was edited on the same lines after this change",
                            });
                        }
                    }
                }
                if let Some(path) = self.left_alone(vault, &writes)? {
                    return stops(
                        &path,
                        "It was added to the project after this change, and would be left without it. Move the project to the trash instead",
                    );
                }
                let project = project_moved(&writes);
                // All or nothing: a file that cannot be written puts back the
                // ones already written, so nothing is half undone and no
                // commit is made.
                let mut done = Rollback::default();
                let written = (|| -> Result<()> {
                    for (path, bytes, current) in &writes {
                        let full = vault.tracked_file(path)?;
                        match bytes {
                            Some(bytes) => done.write(&full, bytes, current.clone())?,
                            // The commit made this file and nothing changed it
                            // since; its text stays in that commit. Folders it
                            // leaves empty go too.
                            None => {
                                crate::in_use::remove_file(&full)?;
                                if let Some(was) = current {
                                    done.replaced(&full, was.clone());
                                }
                                let mut dir = full.parent();
                                while let Some(d) = dir.filter(|d| *d != root) {
                                    if fs::remove_dir(d).is_err() {
                                        break;
                                    }
                                    dir = d.parent();
                                }
                            }
                        }
                    }
                    if let Some((from, to)) = &project {
                        unnamed = rest_goes_along(vault, (from, to), &mut done)?;
                    }
                    Ok(())
                })();
                if let Err(err) = written {
                    done.put_back();
                    return Err(err);
                }
                if let Some((from, _)) = &project {
                    if from.starts_with(".trash/") {
                        crate::trash::tidy(vault, from);
                    } else if let Ok(folder) = vault.tracked_file(from) {
                        crate::trash::remove_empty(&folder);
                    }
                }
                Ok(Change {
                    value: None,
                    paths: writes.into_iter().map(|(p, _, _)| p).collect(),
                    message: format!("undo: {}", commit.summary),
                })
            },
        )?;
        self.moved_unnamed(&unnamed);
        if conflict.is_some() {
            return Ok(conflict);
        }
        // Already reverted by later changes: record the undo anyway, so the
        // commit reads as undone.
        // The look at HEAD and the marker are one step under the lock: another undo of the same commit may not slip in between and
        // leave two markers.
        self.lock.hold(|| {
            if history.commit_info("HEAD")?.undoes.as_deref() != Some(commit.id.as_str()) {
                history.commit_marker(
                    &format!("undo: {}", commit.summary),
                    &Actor::Human,
                    "undo",
                    &trailers,
                )?;
            }
            Ok(())
        })?;
        Ok(None)
    }
}
