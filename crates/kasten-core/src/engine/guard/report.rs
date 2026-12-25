//! What a session did, read from history, and taking it back.

use std::collections::HashSet;

use super::super::Kasten;
use super::watch::{DURING, OUTSIDE, PUT_BACK};
use crate::error::Result;
use crate::guard::{GuardChange, GuardKind, GuardReport, GuardSession, GuardUndone, TouchedFile};
use crate::history::{CommitInfo, History};
use crate::time::Instant;

/// The most commits looked through for one session.
const MOST_COMMITS: usize = 5_000;
/// The most changes a report lists; the newest ones.
const MOST_CHANGES: usize = 500;
/// The most files named of one change.
const MOST_FILES: usize = 200;

/// Commit times are whole seconds.
const SECOND: u64 = 1_000;

/// The sessions a commit's trailer names.
fn during(commit: &CommitInfo) -> Vec<&str> {
    commit
        .message
        .lines()
        .rev()
        .find_map(|line| line.strip_prefix(DURING)?.strip_prefix(':'))
        .map(|ids| ids.split_whitespace().collect())
        .unwrap_or_default()
}

/// Whether the session ran when the commit was made.
fn ran_at(session: &GuardSession, time: u64) -> bool {
    time + SECOND > session.started && session.ended.is_none_or(|end| time <= end + SECOND)
}

impl Kasten {
    pub fn guard_report(&self, id: &str) -> Result<GuardReport> {
        let session = self.guard_session(id)?;
        let waiting = self
            .proposals()
            .unwrap_or_default()
            .iter()
            .filter(|p| p.session == session.id)
            .count();
        let changes = match self.history.get() {
            Some(history) => self.guard_changes(history, &session)?,
            None => Vec::new(),
        };
        let stands = |c: &&GuardChange| c.kind != GuardKind::PutBack && !c.undone;
        Ok(GuardReport {
            count: changes.iter().filter(stands).count(),
            to_look_at: changes
                .iter()
                .filter(stands)
                .filter(|c| c.kind == GuardKind::Outside && !c.kept)
                .count(),
            waiting,
            changes,
            session,
        })
    }

    fn guard_changes(&self, history: &History, session: &GuardSession) -> Result<Vec<GuardChange>> {
        let log = history.since(&session.before, MOST_COMMITS)?;
        let undone = CommitInfo::taken_back(&log);
        let by_git = history.made_with_git();
        let others: Vec<GuardSession> = self
            .all_guards()
            .into_iter()
            .filter(|s| s.id != session.id && s.is_agent())
            .collect();
        let mut out = Vec::new();
        // The app's own joins with another computer's work are nobody's change here.
        for commit in log.iter().filter(|c| !c.merge || by_git.contains(&c.id)) {
            let Some((kind, shared)) = whose(session, commit, &by_git, &others) else {
                continue;
            };
            if out.len() >= MOST_CHANGES {
                break;
            }
            let files = history
                .touched(&commit.id)?
                .into_iter()
                .filter(|t| !t.path.starts_with(".kasten/proposals/"))
                .take(MOST_FILES)
                .map(|t| TouchedFile {
                    title: self.name_of(&t.path),
                    path: t.path,
                    what: t.what,
                    from: t.from,
                })
                .collect();
            out.push(GuardChange {
                commit: commit.id.clone(),
                time: commit.time,
                kind,
                summary: commit.summary.clone(),
                files,
                undone: undone.contains(commit.id.as_str()),
                kept: session.kept.contains(&commit.id),
                shared,
            });
        }
        Ok(out)
    }

    /// What a person calls the file: its page's title, else the file's name.
    pub(super) fn name_of(&self, path: &str) -> String {
        let titled = !path.starts_with('.')
            && (crate::note_name::is_note(path)
                || path.ends_with(".deck")
                || path.ends_with(".canvas"));
        titled
            .then(|| crate::board::file_title(&self.vault, path))
            .flatten()
            .unwrap_or_else(|| {
                let name = path.rsplit('/').next().unwrap_or(path);
                name.strip_suffix(".md").unwrap_or(name).to_owned()
            })
    }

    /// Takes back every change of the session that still stands, newest
    /// first. One that a later edit stands on is left and named; the others
    /// go all the same, each as a new commit. What another agent may have made
    /// is left too.
    pub fn guard_undo_all(&self, id: &str, now: Instant) -> Result<GuardUndone> {
        let history = self.history_for_undo()?;
        self.commit_edits()?;
        self.commit_external()?;
        let session = self.guard_session(id)?;
        let mut undone = GuardUndone::default();
        for change in self.guard_changes(history, &session)? {
            if change.undone || change.shared || change.kind == GuardKind::PutBack {
                continue;
            }
            let commit = history.commit_info(&change.commit)?;
            match self.revert(history, &commit, now, &[])? {
                Some(conflict) => undone.conflicts.push(conflict),
                None => undone.reverted.push(change.commit),
            }
        }
        Ok(undone)
    }
}

/// How `commit` belongs to the session, and whether another agent may have made it; None when it does not.
fn whose(
    session: &GuardSession,
    commit: &CommitInfo,
    by_git: &HashSet<String>,
    others: &[GuardSession],
) -> Option<(GuardKind, bool)> {
    // Made with git in the terminal: whatever its words say, KastenFlow did not sign it.
    if by_git.contains(&commit.id) {
        if session.copy.is_some() || !ran_at(session, commit.time) {
            return None;
        }
        let shared = others.iter().any(|s| ran_at(s, commit.time));
        return Some((GuardKind::Outside, shared));
    }
    if commit.agent {
        if commit.session.as_deref() != Some(session.id.as_str()) {
            return None;
        }
        return match commit.op.as_deref() {
            // Asked for, not made: it waits in Review.
            Some("propose") => None,
            Some(OUTSIDE) => Some((GuardKind::Outside, false)),
            _ => Some((GuardKind::Tool, false)),
        };
    }
    let named = during(commit);
    if named.contains(&session.id.as_str()) {
        return if commit.op.as_deref() == Some(PUT_BACK) || commit.summary.starts_with("put back:")
        {
            Some((GuardKind::PutBack, false))
        } else {
            // Of an agent in a copy it is only a guess, so "Undo all" leaves it.
            Some((
                GuardKind::Outside,
                named.len() > 1 || session.copy.is_some(),
            ))
        };
    }
    None
}
