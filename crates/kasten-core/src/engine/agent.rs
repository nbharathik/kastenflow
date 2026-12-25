//! Agent ops through the guardrails: each op is
//! refused, run, or kept as a proposal for review, by what it touches, how
//! much it writes and what its session did lately.

use std::collections::BTreeMap;

use serde::Serialize;
use serde_json::Value;

use super::Kasten;
use crate::agent::{AgentOp, Session, load_trust};
use crate::error::{Error, Result};
use crate::policy::Decision;
use crate::time::Instant;

/// A note as an agent sees it after a write.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NoteRef {
    pub path: String,
    pub id: Option<String>,
    pub title: String,
}

/// What an agent op came to (MCP tools return it as is).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Outcome {
    Done {
        result: Value,
    },
    PendingReview {
        proposal: String,
        reason: String,
    },
    /// Held back in a change set for the person to look at and apply: nothing
    /// is in the vault yet. `result` is what `Done` would have said.
    Staged {
        change_set: String,
        paths: Vec<String>,
        result: Value,
    },
}

/// Proposals that may wait for review before an agent is refused more
/// (`room_to_propose`).
pub const MAX_PENDING: usize = 100;
/// The window for "notes changed in 10 minutes", and for the slides and
/// pictures an agent may take out or add in as long.
pub(super) const WINDOW_MS: u64 = 10 * 60 * 1000;

impl Kasten {
    /// A note's path from its path (`.md` optional), id or title, or a
    /// link to it (`[[path|Title]]`, `[[Title#Heading]]`). Titles shared by
    /// several notes are an error naming their paths.
    pub fn resolve(&self, reference: &str) -> Result<String> {
        let r = reference.trim();
        let r = match r.strip_prefix("[[").and_then(|x| x.strip_suffix("]]")) {
            Some(inner) => crate::links::parts(inner).target,
            None => r,
        };
        if crate::note_name::is_note(r) && self.vault.exists(r) {
            return Ok(r.to_owned());
        }
        if r.contains('/')
            && !crate::note_name::is_note(r)
            && let Some(path) = self.vault.note_at(r)
        {
            return Ok(path);
        }
        if let Some(path) = self.path_of_id(r)? {
            return Ok(path);
        }
        let found: Vec<String> = self
            .index()
            .by_title(r)?
            .into_iter()
            .filter(|p| !crate::vault::in_templates(p))
            .collect();
        match found.as_slice() {
            [one] => Ok(one.clone()),
            [] => Err(Error::Invalid(format!("No note called “{r}”"))),
            many => Err(Error::Invalid(format!(
                "Several notes are called “{r}”; name one by path: {}",
                many.join(", ")
            ))),
        }
    }

    /// Runs an agent op: refused with an error, done, or kept for review, as
    /// the mode that holds for what it touches says (`decide`).
    pub fn agent_run(&self, session: &Session, op: &AgentOp, now: Instant) -> Result<Outcome> {
        self.refuse_hidden(session, op)?;
        // Weighed and made with the whole vault in sight: a locked page that is
        // hidden as well still holds, and links in hidden pages stay right.
        self.as_person(|| {
            self.in_agent_turn(|| {
                let decision = self.decide(session, op, now)?;
                if let Decision::Refuse(err) = decision {
                    return Err(err);
                }
                self.unchanged_since_read(session, op)?;
                self.note_doing(session, op, now);
                // The same is weighed once more under the write lock.
                let _named = self.names(op);
                match decision {
                    Decision::Refuse(err) => Err(err),
                    Decision::Propose(reason) => self.hold_for_review(session, op, reason, now),
                    Decision::Commit(how) => {
                        let made = self.execute_committed(session, op, how, now);
                        match (made, self.why_held_back()) {
                            (Ok(result), _) => Ok(Outcome::Done { result }),
                            // It is taken back whole, and waits (engine/last_look.rs).
                            (Err(_), Some(why)) => self.hold_for_review(session, op, why, now),
                            (Err(err), None) => Err(err),
                        }
                    }
                }
            })
        })
    }

    /// Runs `op` while no other agent's op is weighed or made, in this program
    /// or another: what it was weighed against still holds when it is made.
    pub(super) fn in_agent_turn<T>(&self, op: impl FnOnce() -> Result<T>) -> Result<T> {
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        self.agents_lock.hold(op)
    }

    /// Keeps `op` for review, for `reason`, when the queue has room for it.
    pub(super) fn hold_for_review(
        &self,
        session: &Session,
        op: &AgentOp,
        reason: String,
        now: Instant,
    ) -> Result<Outcome> {
        self.room_to_propose(session)?;
        let id = self.propose(session, op, &reason, now)?;
        Ok(Outcome::PendingReview {
            proposal: id,
            reason,
        })
    }

    /// Whether a person trusted this session, lifting the soft limits.
    pub fn trusted(&self, session: &str, now: Instant) -> bool {
        load_trust(self.vault.root())
            .get(session)
            .is_some_and(|until| *until > now.millis)
    }

    /// Trusts a session until `until`.
    pub fn trust_session(&self, session: &str, until: u64) -> Result<()> {
        self.lock.hold(|| {
            let mut trust = load_trust(self.vault.root());
            trust.retain(|_, end| *end > crate::time::Instant::now().millis);
            trust.insert(session.to_owned(), until);
            crate::agent::save_trust(self.vault.root(), &trust)
        })
    }

    /// Ends the trust in a session at once and keeps every other session's;
    /// false when it was not trusted. Trust is read from its file each time an
    /// agent's change is weighed, so an MCP server that is running holds the
    /// session to the limits again from its very next change. For a person
    /// alone, as `trust_session` is: no agent op or tool leads to either.
    pub fn stop_trusting(&self, session: &str) -> Result<bool> {
        self.lock.hold(|| {
            let mut trust = load_trust(self.vault.root());
            let Some(until) = trust.remove(session) else {
                return Ok(false);
            };
            crate::agent::save_trust(self.vault.root(), &trust)?;
            Ok(until > Instant::now().millis)
        })
    }

    /// The sessions trusted at `now`, each with when that ends in milliseconds
    /// since the Unix epoch. For the person's eyes, never an agent's.
    pub fn trusted_sessions(&self, now: Instant) -> BTreeMap<String, u64> {
        load_trust(self.vault.root())
            .into_iter()
            .filter(|(_, until)| *until > now.millis)
            .collect()
    }

    /// `stop_trusting`, for a caller that need not know whether it was trusted.
    pub fn untrust_session(&self, session: &str) -> Result<()> {
        self.stop_trusting(session).map(|_| ())
    }
}
