//! Keeping part of a proposed change: the reviewer takes some of a text
//! proposal's changes and leaves others out, all in one go
//! (`accept_proposal_hunks`) or one after another (`settle_proposal_part`).
//! What is written is the text they chose, as the proposing agent's change
//! approved by them, merged with edits made since (refused where those
//! overlap, as a whole acceptance is).

use serde::Serialize;
use serde_json::Value;

use super::{Change, Kasten};
use crate::agent::{AgentOp, Proposal, ProposalStatus};
use crate::diff::unified;
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::history::Actor;
use crate::merge::merge3;
use crate::note::NoteFile;
use crate::time::Instant;

/// One step of deciding a text proposal change by change. All three texts
/// are bodies, without frontmatter.
#[derive(Debug, Clone, Copy)]
pub struct ProposalPart<'a> {
    /// The page's text the reviewer decided on: what stood there, saved.
    pub base: &'a str,
    /// `base` with the changes they just kept; None when they kept none now.
    pub body: Option<&'a str>,
    /// The page as it would be with all that still waits; None when nothing does.
    pub rest: Option<&'a str>,
}

/// What deciding a part of a proposal did.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettledPart {
    /// The page as it was written; None when nothing was kept now.
    pub note: Option<NoteFile>,
    /// The commit that wrote it, for Undo.
    pub commit: Option<String>,
    /// The commit that wrote down the decision: undone, the change waits again.
    pub decision: Option<String>,
    /// The proposal as it still waits; None when all of it is decided.
    pub waits: Option<Proposal>,
}

/// The page a proposal changes and the text it was made against. Only a
/// change that has the text before and after it (an append, a section
/// replaced, a full rewrite, a page edited by blocks) has parts.
fn text_change(proposal: &Proposal) -> Result<(String, String)> {
    match (&proposal.op, &proposal.before, &proposal.after) {
        (
            AgentOp::Append { path, .. }
            | AgentOp::ReplaceSection { path, .. }
            | AgentOp::Edit { path, .. }
            | AgentOp::EditPage { path, .. },
            Some(before),
            Some(_),
        ) if crate::note_name::is_note(path) => Ok((path.clone(), before.clone())),
        _ => Err(Error::Invalid(
            "Only a change to the text of a page can be kept in part".to_owned(),
        )),
    }
}

fn overlap() -> Error {
    Error::Invalid("The note changed on the same lines since this was proposed".to_owned())
}

/// `text`, written against `base`, with what `now` changed since.
fn merged(base: &str, text: &str, now: &str) -> Result<String> {
    merge3(base, text, now).ok_or_else(overlap)
}

impl Kasten {
    /// Accepts a proposed change to a page's text with `body` in place of the
    /// text it proposed: the body the reviewer put together from the changes
    /// they kept.
    pub fn accept_proposal_hunks(
        &self,
        id: &str,
        by: &str,
        body: &str,
        now: Instant,
    ) -> Result<Value> {
        // One decision at a time, as `accept_proposal`.
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut proposal = Proposal::read(self.vault.root(), id)?;
        let (path, before) = text_change(&proposal)?;
        // The guardrails that held the change back still hold: a locked note stays read-only.
        self.refusals(&proposal.op)?;
        let actor = approved(&proposal, by);
        let kept = AgentOp::Edit {
            path,
            body: body.to_owned(),
            base: before,
            reason: None,
        };
        let value = self.execute(&actor, &kept, now)?;
        proposal.status = ProposalStatus::Accepted;
        self.archive(&actor, proposal, by, "accept", now)?;
        Ok(value)
    }

    /// Decides some of a proposed change to a page's text and leaves the rest
    /// waiting: writes `part.body` when something was kept, then has the
    /// proposal ask for `part.rest` against the page as it now is, or
    /// archives it when nothing is left.
    ///
    /// The page goes first. Should the app end in between, the page has what
    /// was kept and the proposal still says the whole of it: nothing is lost,
    /// and the same step taken again finds its text on the page and does not
    /// put it in twice.
    pub fn settle_proposal_part(
        &self,
        id: &str,
        by: &str,
        part: &ProposalPart<'_>,
        now: Instant,
    ) -> Result<SettledPart> {
        // One decision at a time, as `accept_proposal`.
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut proposal = Proposal::read(self.vault.root(), id)?;
        let (path, _) = text_change(&proposal)?;
        let mut done = SettledPart {
            note: None,
            commit: None,
            decision: None,
            waits: None,
        };
        let (stands, rest) = match part.body {
            Some(body) => {
                // The guardrails that held the change back still hold: a locked note stays read-only.
                self.refusals(&proposal.op)?;
                let actor = approved(&proposal, by);
                let ((note, rest), commit) = self.apply_committing(
                    &actor,
                    "propose_edit",
                    false,
                    now.millis,
                    &[],
                    |vault| {
                        let current = vault.read(&path)?;
                        let text = merged(part.base, body, split(&current.text).body)?;
                        // Before anything is written: what waits has to fit the page as it will be.
                        let rest = part
                            .rest
                            .map(|rest| merged(body, rest, &text))
                            .transpose()?;
                        let note = crate::ops::save_body(vault, &path, &text, &current.hash, now)?
                            .note()
                            .clone();
                        Ok(Change {
                            message: format!("edit: {}", note.meta.title),
                            paths: vec![note.meta.path.clone()],
                            value: (note, rest),
                        })
                    },
                )?;
                let stands = split(&note.text).body.to_owned();
                (done.note, done.commit) = (Some(note), commit);
                (stands, rest)
            }
            None => {
                let current = self.vault.read(&path)?;
                let stands = split(&current.text).body.to_owned();
                let rest = part
                    .rest
                    .map(|rest| merged(part.base, rest, &stands))
                    .transpose()?;
                (stands, rest)
            }
        };
        proposal.kept |= part.body.is_some();
        let verb = if part.body.is_some() {
            "accept"
        } else {
            "reject"
        };
        // The decisions are the person's own steps, not the session's: undoing
        // the session takes its words off the page and meets nothing else.
        let Some(rest) = rest.filter(|rest| *rest != stands) else {
            proposal.status = if proposal.kept {
                ProposalStatus::Accepted
            } else {
                ProposalStatus::Rejected
            };
            done.decision = self.archive(&Actor::Human, proposal, by, verb, now)?;
            return Ok(done);
        };
        proposal.diff = unified(&path, &stands, &rest, 3);
        proposal.before = Some(stands.clone());
        proposal.after = Some(rest.clone());
        // What a whole acceptance, here or on the command line, would run.
        proposal.op = AgentOp::Edit {
            path,
            body: rest,
            base: stands,
            reason: proposal.note.clone(),
        };
        let rel = Proposal::pending_path(id);
        let ((), decision) =
            self.apply_committing(&Actor::Human, verb, false, now.millis, &[], |vault| {
                proposal.write(vault.root(), &rel)?;
                Ok(Change {
                    message: format!("{verb}: part of {}", proposal.summary()),
                    paths: vec![rel.clone()],
                    value: (),
                })
            })?;
        (done.decision, done.waits) = (decision, Some(proposal));
        Ok(done)
    }
}

fn approved(proposal: &Proposal, by: &str) -> Actor {
    Actor::Approved {
        client: proposal.client.clone(),
        session: proposal.session.clone(),
        by: by.to_owned(),
    }
}
