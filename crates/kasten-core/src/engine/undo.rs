//! Agent sessions in history, and undoing one: its commits are reverted
//! newest first as new commits. A later edit to the same lines stops the
//! undo and is reported, never overwritten.
//! One commit, such as an import, is undone the same way.

use std::collections::{BTreeMap, HashMap};

use serde::Serialize;

use super::restore::no_change;
use super::undo_projects::ProjectMove;
use super::undo_steps::{Stop, in_order, plan, write_one};
use super::{Change, Kasten};
use crate::agent::Session;
use crate::config::CONFIG_PATH;
use crate::desk::DESK_PATH;
use crate::error::{Error, Result};
use crate::history::{Actor, CommitInfo, FileChange, History};
use crate::import::ImportProgress;
use crate::import::watch::{ImportStage, Watch};
use crate::publish::RECORD_PATH;
use crate::rollback::Rollback;
use crate::time::Instant;

/// How far back history is searched for a session's commits.
pub(super) const LOOK_BACK: usize = 20_000;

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
    /// When a person's trust in the session ends, in milliseconds since the
    /// Unix epoch; left out when it is not trusted now, and always in what
    /// agents are told (`sessions`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trusted_until: Option<u64>,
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

impl Kasten {
    /// The files a commit changed, before and after (binary files as None).
    pub fn commit_changes(&self, rev: &str) -> Result<Vec<ChangedFile>> {
        let Some(history) = self.history.get() else {
            return Ok(Vec::new());
        };
        // A page in another encoding is text too; any other file of that kind
        // is shown as what it is.
        let as_text = |path: &str, bytes: Option<Vec<u8>>| {
            bytes.and_then(|bytes| {
                if crate::note_name::is_note(path) {
                    crate::note_text::decode(bytes).map(|(text, _)| text)
                } else {
                    String::from_utf8(bytes).ok()
                }
            })
        };
        let mut changed: Vec<ChangedFile> = history
            .changes(rev)?
            .into_iter()
            .map(|c| ChangedFile {
                before: as_text(&c.path, c.before),
                after: as_text(&c.path, c.after),
                path: c.path,
            })
            .collect();
        crate::veil::scope::sift(&mut changed, |file| &file.path);
        Ok(changed)
    }

    /// Agent sessions, newest first, as a person sees them: with the trust in
    /// each at `now`. A trusted session is listed however old it is, so that
    /// its trust can be seen and stopped.
    pub fn sessions_with_trust(&self, limit: usize, now: Instant) -> Result<Vec<SessionInfo>> {
        let trusted = self.trusted_sessions(now);
        let mut out = Vec::new();
        for (place, mut info) in self.sessions(usize::MAX)?.into_iter().enumerate() {
            info.trusted_until = trusted.get(&info.id).copied();
            if place < limit || info.trusted_until.is_some() {
                out.push(info);
            }
        }
        Ok(out)
    }

    /// Agent sessions, newest first.
    pub fn sessions(&self, limit: usize) -> Result<Vec<SessionInfo>> {
        // Who worked and when: nothing here says what was changed.
        let log = self.as_person(|| self.log(None, LOOK_BACK))?;
        // Agents may read this list, and are not told which are trusted.
        let trust = match crate::veil::scope::veil() {
            Some(_) => BTreeMap::new(),
            None => self.trusted_sessions(Instant::now()),
        };
        let undone = CommitInfo::taken_back(&log);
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
                trusted_until: trust.get(id).copied(),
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
        let undone = CommitInfo::taken_back(&log);
        let commits: Vec<_> = log
            .iter()
            // Only an agent's commit belongs to a session, as in the digest: a
            // trailer in a person's commit never makes it one to take back.
            .filter(|c| c.agent && ours(c) && !undone.contains(c.id.as_str()))
            .collect();
        let mut reverted = Vec::new();
        for commit in commits {
            if let Some(conflict) = self.revert(history, commit, now, by)? {
                return Ok(Undone {
                    reverted,
                    conflict: Some(conflict),
                });
            }
            reverted.push(commit.id.clone());
        }
        Ok(Undone {
            reverted,
            conflict: None,
        })
    }

    /// Reverts one commit, such as an import, as a new commit.
    pub fn undo_commit(&self, rev: &str, now: Instant) -> Result<Undone> {
        self.undo_commit_watched(rev, now, &|_| true)
    }

    /// `undo_commit`, telling `go_on` how far it is, as an import does; false
    /// stops it with nothing changed, until the last file is written.
    pub fn undo_commit_watched(
        &self,
        rev: &str,
        now: Instant,
        go_on: &dyn Fn(ImportProgress) -> bool,
    ) -> Result<Undone> {
        let watch = Watch {
            what: "undo",
            go_on,
        };
        let history = self.history_for_undo()?;
        let commit = history.commit_info(rev).map_err(|_| no_change(rev))?;
        // Taking out the first one would take away all the vault began with.
        if history.is_first(&commit.id)? {
            return Err(Error::Invalid(format!(
                "“{}” is where this vault's history begins, so there is nothing before it to go back to",
                commit.summary
            )));
        }
        // Its changes against one side are the other side's whole history.
        if commit.merge {
            return Err(Error::Invalid(format!(
                "“{}” joins two lines of history, so it can't be undone as one change. Restore the vault to a point before it instead.",
                commit.summary
            )));
        }
        let log = self.log(None, LOOK_BACK)?;
        if CommitInfo::taken_back(&log).contains(commit.id.as_str()) {
            return Err(Error::Invalid(format!(
                "“{}” is already undone",
                commit.summary
            )));
        }
        watch.step(ImportStage::Reading, 0, 0)?;
        let changes = history.changes(&commit.id)?;
        if !changes.is_empty() && changes.iter().all(|c| c.path == RECORD_PATH) {
            return Err(Error::Invalid(
                "Take it back from “What is published”. Undoing this only here would leave the pages on the web as they are"
                    .to_owned(),
            ));
        }
        if !changes.is_empty() && changes.iter().all(|c| c.path == DESK_PATH) {
            return Err(Error::Invalid(
                "This is where you keep your favourites, pins and tab sets. Change them where they are shown"
                    .to_owned(),
            ));
        }
        if let Some(conflict) = self.revert_watched(history, &commit, changes, now, &[], &watch)? {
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

    pub(super) fn history_for_undo(&self) -> Result<&History> {
        self.history.get().ok_or_else(|| {
            Error::Invalid("This vault keeps no history, so there is nothing to undo".to_owned())
        })
    }

    /// Takes one commit's changes out as a new commit, keeping later edits
    /// to other lines. A later edit on the same lines is a conflict, and
    /// then nothing is written.
    pub(super) fn revert(
        &self,
        history: &History,
        commit: &CommitInfo,
        now: Instant,
        by: &[(&str, String)],
    ) -> Result<Option<UndoConflict>> {
        let watch = Watch {
            what: "undo",
            go_on: &|_| true,
        };
        let changes = history.changes(&commit.id)?;
        self.revert_watched(history, commit, changes, now, by, &watch)
    }

    /// `revert`, with what the commit changed read already, and how far it is told to `watch`.
    fn revert_watched(
        &self,
        history: &History,
        commit: &CommitInfo,
        mut changes: Vec<FileChange>,
        now: Instant,
        by: &[(&str, String)],
        watch: &Watch,
    ) -> Result<Option<UndoConflict>> {
        // What is on the web does not change by an undo here, so the record
        // of it stays, also when a commit of outside changes holds it.
        // Neither do favourites and pins, which went in with somebody's typing.
        changes.retain(|change| change.path != RECORD_PATH && change.path != DESK_PATH);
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
                let changes = self.as_drawn_since(vault, &changes);
                let moved = ProjectMove::of(&changes);
                let from_trash = moved.as_ref().is_some_and(ProjectMove::out_of_trash);
                let stops = |path: &str, detail: &str| -> Result<Change<Option<UndoConflict>>> {
                    let way_out = if from_trash {
                        ". Restore it from Trash instead"
                    } else {
                        ""
                    };
                    Ok(Change {
                        value: Some(UndoConflict {
                            commit: commit.id.clone(),
                            summary: commit.summary.clone(),
                            path: path.to_owned(),
                            detail: format!("{detail}{way_out}"),
                        }),
                        paths: Vec::new(),
                        message: String::new(),
                    })
                };
                // A project's folder that can move as one does; what the
                // commit changed besides is taken out file by file.
                let whole = moved.as_ref().filter(|moved| moved.can_go_whole(vault));
                let planned = match whole {
                    Some(moved) => moved.plan(vault, &changes),
                    None => plan(vault, &changes, watch),
                };
                let writes = match planned {
                    Ok(writes) => writes,
                    Err(Stop::At(path, detail)) => return stops(&path, &detail),
                    Err(Stop::Failed(Error::InvalidPath(path))) if from_trash => {
                        return stops(&path, "This computer can't write a file of that name");
                    }
                    Err(Stop::Failed(err)) => return Err(err),
                };
                if let Some(path) = self.left_alone(vault, &writes)? {
                    return stops(
                        &path,
                        "It was added to the project after this change, and would be left without it. Move the project to the trash instead",
                    );
                }
                // All or nothing: a file that cannot be written puts back the
                // ones already written, so nothing is half undone and no
                // commit is made.
                let mut done = Rollback::default();
                let written = (|| -> Result<Vec<String>> {
                    let mut named = match whole {
                        Some(moved) => {
                            let (named, others) = self.goes_back(vault, moved, &mut done)?;
                            unnamed = others;
                            named
                        }
                        None => Vec::new(),
                    };
                    for (i, (path, bytes, current)) in in_order(&writes).enumerate() {
                        watch.step(ImportStage::Writing, i, writes.len())?;
                        // It went with the folder, and is as it should be.
                        if bytes == current || whole.is_some_and(|m| m.has_left(path)) {
                            continue;
                        }
                        write_one(vault, path, bytes.as_deref(), current.as_ref(), &mut done)?;
                    }
                    if let Some(moved) = moved.as_ref().filter(|_| whole.is_none()) {
                        unnamed = self.rest_goes_along(vault, moved, &mut done)?;
                    }
                    named.extend(writes.iter().map(|(path, _, _)| path.clone()));
                    watch.step(ImportStage::Saving, writes.len(), writes.len())?;
                    Ok(named)
                })();
                let paths = match written {
                    Ok(paths) => paths,
                    Err(err) => {
                        done.put_back();
                        return Err(err);
                    }
                };
                if let Some(moved) = &moved {
                    moved.tidy(vault);
                }
                Ok(Change {
                    value: None,
                    paths,
                    message: format!("undo: {}", commit.summary),
                })
            },
        )?;
        if changes.iter().any(|c| c.path == CONFIG_PATH) {
            self.config_from_file();
        }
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
