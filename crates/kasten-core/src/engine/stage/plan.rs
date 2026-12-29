//! Staging an agent op: the guardrails that always hold run first, then the
//! op is planned into the set, or, when it cannot be previewed, kept for
//! review as a proposal that never runs.

use serde_json::Value;

use super::super::page_edit::PageText;
use super::super::{Kasten, Outcome};
use crate::agent::{AgentOp, ChangeSet, Session, Step};
use crate::error::{Error, Result};
use crate::time::Instant;

/// What staging an op made of it.
pub(super) enum Planned {
    /// Held in the set: the files it touched, what the tool tells the agent,
    /// and the step in words.
    Staged {
        paths: Vec<String>,
        result: Value,
        summary: String,
    },
    /// Not previewed: it waits for review, for this reason.
    Review(String),
}

/// Why an op that is not previewed waits for review.
fn not_previewed(op: &AgentOp) -> String {
    let what = match op {
        AgentOp::Rename { .. } => "Renaming a note",
        AgentOp::Move { .. } | AgentOp::ToInbox { .. } => "Moving a note",
        AgentOp::Trash { .. } => "Moving something to the trash",
        AgentOp::Edit { .. } => "A full rewrite",
        AgentOp::TagSchema { .. } => "A change to a tag's schema",
        AgentOp::Template { .. } => "A template",
        AgentOp::MergeNotes { .. } => "Merging pages",
        AgentOp::SplitPage { .. } => "Splitting a page",
        AgentOp::SetParent { .. } => "Putting a page inside another",
        AgentOp::ReorderChildren { .. } => "Putting sub-pages in order",
        AgentOp::CreateProject { .. } => "A new project",
        AgentOp::SetProjectState { .. } => "A change to a project's state",
        AgentOp::ProjectStanding { .. } => "How a project stands",
        AgentOp::SetTagViews { .. } => "A change to a tag's views",
        AgentOp::RenameTag { .. } => "Giving a tag another name",
        AgentOp::SetViewOrder { .. } => "A change to the order of a table's rows",
        AgentOp::SaveSource { .. } | AgentOp::AppendLatexFile { .. } => "A change to a LaTeX file",
        AgentOp::CreateLatexDoc { .. } => "A new LaTeX document",
        AgentOp::TrashLatexFile { .. } => "Moving a LaTeX file to the trash",
        AgentOp::CiteReference { .. } => "A citation in a LaTeX file",
        AgentOp::ExportLatexPdf { .. } => "Keeping a LaTeX document's PDF",
        AgentOp::SendPageToLatex { .. } => "Sending a page to LaTeX",
        AgentOp::Organise { .. } => "A plan for a project",
        AgentOp::SaveProjectSetup { .. } => "Saving a project as a setup",
        AgentOp::RequestSmartPages { .. } => "A request to turn on smart pages",
        AgentOp::StudioCreate { .. } => "A new Studio",
        AgentOp::StudioWrite { .. } => "A change to a file of a Studio",
        AgentOp::DeckScript { .. } => "A script saved beside a slide deck",
        _ => "This change",
    };
    format!("{what} is not previewed with the other changes, so it waits for your review")
}

/// Ops a note that only the set has may be the target of: they change its
/// text in the set. The rest need a note that is in the vault.
fn works_on_staged_files(op: &AgentOp) -> bool {
    matches!(
        op,
        AgentOp::Append { .. }
            | AgentOp::ReplaceSection { .. }
            | AgentOp::EditPage { .. }
            | AgentOp::UpdateProps { .. }
            | AgentOp::Tags { .. }
            | AgentOp::EditDeck { .. }
            | AgentOp::MakeAnimation { .. }
            | AgentOp::EditAnimation { .. }
            | AgentOp::UpdateDiagram { .. }
            | AgentOp::EditDiagram { .. }
            | AgentOp::AddToBoard { .. }
            | AgentOp::Connect { .. }
            | AgentOp::Group { .. }
    )
}

impl Kasten {
    /// Runs an agent op as a chat that previews its changes does: refused
    /// when a guardrail that no trust lifts says so, held in `set` when it
    /// can be previewed, kept for review when it cannot. Nothing reaches the
    /// vault, and the op's soft limits are not counted: the person looks at
    /// the whole set before it is applied.
    pub fn stage(
        &self,
        set: &mut ChangeSet,
        session: &Session,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Outcome> {
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        self.refuse_hidden(session, op)?;
        self.as_person(|| self.stage_held(set, session, op, now))
    }

    /// `stage`, with the turn lock already held.
    pub(super) fn stage_held(
        &self,
        set: &mut ChangeSet,
        session: &Session,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Outcome> {
        // Staged changes are an agent's work like any other. A page the set
        // holds already is weighed against the vault when the set is applied.
        self.agent_may_write(&session.client)?;
        self.unchanged_since_read_but(session, op, &|path| set.files.contains_key(path))?;
        self.note_doing(session, op, now);
        match self.plan_into(set, op, now)? {
            Planned::Review(reason) => self.hold_for_review(session, op, reason, now),
            Planned::Staged { paths, result, .. } => Ok(Outcome::Staged {
                change_set: set.id.clone(),
                paths,
                result,
            }),
        }
    }

    /// Plans `op` into `set`, the refusals first. A step that fails leaves
    /// the set as it was; one that changes something is recorded and the set
    /// kept in the cache.
    fn plan_into(&self, set: &mut ChangeSet, op: &AgentOp, now: Instant) -> Result<Planned> {
        self.staged_refusals(set, op)?;
        let mut work = set.clone();
        let planned = self.plan_op(&mut work, op, now)?;
        if let Planned::Staged { paths, summary, .. } = &planned
            && !paths.is_empty()
        {
            work.steps.push(Step {
                op: Some(op.clone()),
                name: op.name().to_owned(),
                summary: summary.clone(),
                paths: paths.clone(),
            });
            self.save_changes(&work)?;
            *set = work;
        }
        Ok(planned)
    }

    /// Plans `op` into `set` with nothing kept anywhere, neither the set nor
    /// a proposal: why it would wait for review instead, if it would.
    pub(super) fn plan_only(
        &self,
        set: &mut ChangeSet,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Option<String>> {
        self.staged_refusals(set, op)?;
        let mut work = set.clone();
        match self.plan_op(&mut work, op, now)? {
            Planned::Review(reason) => Ok(Some(reason)),
            Planned::Staged { paths, summary, .. } => {
                if !paths.is_empty() {
                    work.steps.push(Step {
                        op: Some(op.clone()),
                        name: op.name().to_owned(),
                        summary,
                        paths,
                    });
                    *set = work;
                }
                Ok(None)
            }
        }
    }

    /// Plans `op` into `set` again, for `rebase_changes`: whether it was
    /// staged (else it would wait for review, which a replay never starts).
    pub(super) fn replan(&self, set: &mut ChangeSet, op: &AgentOp, now: Instant) -> Result<bool> {
        Ok(matches!(
            self.plan_into(set, op, now)?,
            Planned::Staged { .. }
        ))
    }

    /// The refusals no trust lifts, with the notes only the set has taken as
    /// the notes they are.
    pub(super) fn staged_refusals(&self, set: &ChangeSet, op: &AgentOp) -> Result<()> {
        self.set_refusals(set, op, PageText::Staged(set))
    }

    /// `staged_refusals`, with the page edits' blocks not tried again: the
    /// staged page is the result of the set's steps (they named the blocks of
    /// the page as each step left it), and `apply_changes` weighs what the
    /// vault holds now when it puts the page together with the set.
    pub(super) fn applying_refusals(&self, set: &ChangeSet, op: &AgentOp) -> Result<()> {
        self.set_refusals(set, op, PageText::Unchecked)
    }

    fn set_refusals(&self, set: &ChangeSet, op: &AgentOp, pages: PageText) -> Result<()> {
        let new_paths = op
            .path()
            .into_iter()
            .chain(match op {
                AgentOp::AddToBoard { notes, .. } => notes.iter().map(String::as_str).collect(),
                _ => Vec::new(),
            })
            .filter(|p| set.is_new(p));
        for path in new_paths {
            let board_note = matches!(op, AgentOp::AddToBoard { board, .. } if board != path);
            if !works_on_staged_files(op) || board_note {
                return Err(Error::Invalid(format!(
                    "{path} is only in the staged changes so far, not in the vault. Apply the changes first, then do this"
                )));
            }
        }
        self.refusals_with(op, &|p| set.is_new(p) || set.asset_at(p).is_some(), pages)
    }

    /// Plans a batch into `set`: every change in turn, each as the staged
    /// notes before it left them. A change that cannot be staged refuses the
    /// batch, and one that needs review makes the whole batch wait for it
    /// (`set` is the caller's copy, thrown away unless the batch is staged).
    fn plan_batch(&self, set: &mut ChangeSet, ops: &[AgentOp], now: Instant) -> Result<Planned> {
        crate::batch::check_shape(ops)?;
        let total = ops.len();
        let mut paths = Vec::new();
        let mut results = Vec::with_capacity(total);
        let mut names = crate::batch::Renamed::default();
        for (index, op) in ops.iter().enumerate() {
            let op = &names.told_in(op)?;
            let planned = self
                .staged_refusals(set, op)
                .and_then(|()| self.plan_op(set, op, now))
                .map_err(|err| crate::batch::refused(index, total, op, &err))?;
            match planned {
                Planned::Review(reason) => {
                    return Ok(Planned::Review(format!(
                        "{}: {reason}; a batch waits for review as a whole",
                        crate::batch::position(index, total, op)
                    )));
                }
                Planned::Staged {
                    paths: staged,
                    result,
                    ..
                } => {
                    names.after(op, &result);
                    paths.extend(staged);
                    results.push(result);
                }
            }
        }
        paths.sort();
        paths.dedup();
        Ok(Planned::Staged {
            paths,
            result: serde_json::json!({ "changes": total, "results": results }),
            summary: format!("Batch: {}", crate::batch::describe(ops)),
        })
    }

    /// Plans `op` into `set`.
    pub(super) fn plan_op(
        &self,
        set: &mut ChangeSet,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Planned> {
        if let AgentOp::Batch { ops, .. } = op {
            return self.plan_batch(set, ops, now);
        }
        // A picture is not held with the other changes: a proposal would carry its bytes into history.
        if matches!(op, AgentOp::AddLatexAsset { .. }) {
            return Err(Error::Invalid(
                "A picture for a LaTeX document cannot be held with the other changes. Apply the held changes first, then add it".to_owned(),
            ));
        }
        if let Some(planned) = self.plan_animation_op(set, op, now)? {
            return Ok(planned);
        }
        if let Some(planned) = self.plan_note_op(set, op, now)? {
            return Ok(planned);
        }
        if let Some(planned) = self.plan_file_op(set, op, now)? {
            return Ok(planned);
        }
        if let Some(planned) = self.plan_board_op(set, op, now)? {
            return Ok(planned);
        }
        Ok(Planned::Review(not_previewed(op)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_studio_or_a_deck_script_is_named_in_the_reason_it_waits_for_review() {
        let create = AgentOp::StudioCreate {
            title: "Trip".to_owned(),
            starter: None,
            reason: None,
        };
        let write = AgentOp::StudioWrite {
            page: "projects/trip/_project.md".to_owned(),
            path: "app/app.js".to_owned(),
            content: String::new(),
            base: String::new(),
            reason: None,
        };
        let script = AgentOp::DeckScript {
            deck: "library/talk.deck".to_owned(),
            file: "build.js".to_owned(),
            content: String::new(),
            base: String::new(),
            reason: None,
        };
        for (op, what) in [
            (&create, "A new Studio"),
            (&write, "A change to a file of a Studio"),
            (&script, "A script saved beside a slide deck"),
        ] {
            let told = not_previewed(op);
            assert!(told.starts_with(what), "{told}");
            assert!(!told.starts_with("This change"), "{told}");
        }
    }
}
