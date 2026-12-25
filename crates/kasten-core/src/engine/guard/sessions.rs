//! The start and end of a session the app watches. Both are snapshots: what
//! waits goes into history, and the commit the vault is at is noted, so that
//! it can be put back by a new commit.

use std::path::Path;

use super::super::Kasten;
use crate::error::{Error, Result};
use crate::guard::{
    GuardSession,
    sessions::{SHELL, load, save},
};
use crate::id::ulid_at;
use crate::policy::{Checkpoint, record_checkpoint};
use crate::time::Instant;

/// An agent's name as a person reads it.
pub(super) fn shown(client: &str) -> &str {
    match client {
        "claude-code" => "Claude Code",
        "codex" => "Codex",
        SHELL => "the terminal",
        other => other,
    }
}

impl Kasten {
    /// Begins to watch a session of `client`. With `copy`, it works in a copy of the vault made there.
    pub fn guard_start(
        &self,
        client: &str,
        copy: Option<&Path>,
        now: Instant,
    ) -> Result<GuardSession> {
        let history = self.history.get().ok_or_else(|| {
            Error::Invalid(
                "Turn on history first: without it nothing an agent does can be taken back"
                    .to_owned(),
            )
        })?;
        self.commit_edits()?;
        self.commit_external()?;
        let head = history
            .head()
            .ok_or_else(|| Error::Invalid("This vault's history has no commit yet".to_owned()))?;
        let session = GuardSession {
            id: ulid_at(now.millis),
            client: client.to_owned(),
            started: now.millis,
            ended: None,
            cut_short: false,
            before: head,
            after: None,
            copy: copy.map(|dir| dir.display().to_string()),
            copy_settled: false,
            kept: Vec::new(),
            put_back: Vec::new(),
            history_mended: 0,
        };
        if let Some(dir) = copy {
            self.make_copy(dir)?;
        }
        self.lock.hold(|| {
            history.guard_begin()?;
            self.hold_history(history, now.millis, true)?;
            if session.is_agent() {
                self.note_snapshot(
                    &session,
                    &session.before,
                    now,
                    &format!("Before {}", shown(client)),
                )?;
            }
            let mut all = load(self.root());
            all.push(session.clone());
            save(self.root(), &all)
        })?;
        self.state().guards.push(session.clone());
        Ok(session)
    }

    fn note_snapshot(
        &self,
        session: &GuardSession,
        head: &str,
        now: Instant,
        label: &str,
    ) -> Result<()> {
        record_checkpoint(
            self.root(),
            Checkpoint {
                id: ulid_at(now.millis),
                session: session.id.clone(),
                head: head.to_owned(),
                time: now.millis,
                label: label.to_owned(),
            },
        )
    }

    /// The session is over: what waits goes into history, and the vault as it is now is noted.
    /// Ending one that has ended changes nothing.
    pub fn guard_end(&self, id: &str, now: Instant) -> Result<GuardSession> {
        self.end_guard(id, now, false)
    }

    fn end_guard(&self, id: &str, now: Instant, cut_short: bool) -> Result<GuardSession> {
        let session = self.guard_session(id)?;
        if !session.live() {
            return Ok(session);
        }
        // While it still counts as running, so that its last changes are signed as its own.
        // A change that cannot go in now goes in later; the session ends all the same.
        let taken = self
            .commit_edits()
            .and_then(|_| self.commit_external())
            .err();
        let head = self.history.get().and_then(|h| h.head());
        let ended = self.change_guard_session(id, |s| {
            s.ended = Some(now.millis);
            s.after.clone_from(&head);
            s.cut_short = cut_short;
        })?;
        self.state().guards.retain(|s| s.id != id);
        if let (Some(head), true) = (
            &head,
            ended.is_agent() && head != Some(ended.before.clone()),
        ) {
            self.lock.hold(|| {
                self.note_snapshot(
                    &ended,
                    head,
                    now,
                    &format!("After {}", shown(&ended.client)),
                )
            })?;
        }
        if let Some(history) = self.history.get()
            && !self.all_guards().iter().any(GuardSession::live)
        {
            self.lock.hold(|| {
                history.guard_over();
                self.leave_shelter(history);
                Ok(())
            })?;
        }
        match taken {
            Some(err) => Err(err),
            None => Ok(ended),
        }
    }

    /// Ends the sessions an app that went away left running. For the app, once, when it opened the vault.
    pub fn guard_recover(&self, now: Instant) -> Result<Vec<GuardSession>> {
        let here: Vec<String> = self.state().guards.iter().map(|s| s.id.clone()).collect();
        let left: Vec<GuardSession> = load(self.root())
            .into_iter()
            .filter(|s| s.live() && !here.contains(&s.id))
            .collect();
        if !left.is_empty() {
            self.history_after_a_crash()?;
        }
        left.iter()
            .map(|s| self.end_guard(&s.id, now, true))
            .collect()
    }

    /// The sessions, newest first.
    pub fn guard_sessions(&self) -> Vec<GuardSession> {
        let mut all = self.all_guards();
        all.reverse();
        all
    }

    /// The sessions, oldest first: the list on disk, with the ones this
    /// program runs. The list is in the agent's reach: what this program
    /// knows of its own sessions wins, and beside them no other one runs.
    pub(super) fn all_guards(&self) -> Vec<GuardSession> {
        let mut all = load(self.root());
        let state = self.state();
        if !state.guards.is_empty() {
            all.retain(|s| !s.live() || state.guards.iter().any(|own| own.id == s.id));
        }
        for own in &state.guards {
            match all.iter_mut().find(|s| s.id == own.id) {
                Some(kept) => kept.clone_from(own),
                None => all.push(own.clone()),
            }
        }
        all
    }

    pub(super) fn guard_session(&self, id: &str) -> Result<GuardSession> {
        self.all_guards()
            .into_iter()
            .find(|s| s.id == id)
            .ok_or_else(|| Error::NotFound(format!("session {id}")))
    }

    /// Changes what is kept of a session.
    pub(super) fn change_guard_session(
        &self,
        id: &str,
        change: impl FnOnce(&mut GuardSession),
    ) -> Result<GuardSession> {
        self.lock.hold(|| {
            let mut all = self.all_guards();
            let session = all
                .iter_mut()
                .find(|s| s.id == id)
                .ok_or_else(|| Error::NotFound(format!("session {id}")))?;
            change(session);
            let after = session.clone();
            save(self.root(), &all)?;
            if let Some(own) = self.state().guards.iter_mut().find(|s| s.id == id) {
                *own = after.clone();
            }
            Ok(after)
        })
    }

    /// The person looked at these outside changes and keeps them.
    pub fn guard_keep(&self, id: &str, commits: &[String]) -> Result<GuardSession> {
        self.change_guard_session(id, |s| {
            for commit in commits {
                if !s.kept.contains(commit) {
                    s.kept.push(commit.clone());
                }
            }
        })
    }
}
