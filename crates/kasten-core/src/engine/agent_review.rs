//! Whether an agent op waits for review: the rules that hold even for a
//! trusted session, and the soft limits that what the agent changed lately
//! counts against (agent_counts.rs says whose changes those are).

use super::Kasten;
use super::agent::WINDOW_MS;
use super::agent_counts::Whose;
use super::agent_removed::page_share;
use crate::agent::{AgentOp, Session};
use crate::diff::removed_fraction;
use crate::error::Result;
use crate::frontmatter::split;
use crate::policy::OpClass;
use crate::time::Instant;

/// How long a note sent to the trash is held against the agent that sent it.
const HOUR_MS: u64 = 60 * 60 * 1000;

impl Kasten {
    /// Paths the op would change that exist now, and how many new files it makes.
    pub(super) fn touches(&self, op: &AgentOp) -> Result<(Vec<String>, usize)> {
        Ok(match op {
            // The file usually moves to its new title's name: one new path.
            AgentOp::Rename { path, .. } => {
                let title = self.vault.read(path)?.meta.title;
                let mut paths = self.index().linking(&title)?;
                for by_path in self.index().linking_by_path(&[path])? {
                    if by_path != *path && !paths.contains(&by_path) {
                        paths.push(by_path);
                    }
                }
                paths.push(path.clone());
                (paths, 1)
            }
            AgentOp::Move { path, .. } | AgentOp::ToInbox { path } => {
                let notes = self.list()?;
                let mut tree = vec![path.clone()];
                let mut i = 0;
                while i < tree.len() {
                    let id = notes
                        .iter()
                        .find(|n| n.path == tree[i])
                        .and_then(|n| n.id.clone());
                    if let Some(id) = id {
                        for n in notes.iter().filter(|n| n.parent.as_deref() == Some(&id)) {
                            if !tree.contains(&n.path) {
                                tree.push(n.path.clone());
                            }
                        }
                    }
                    i += 1;
                }
                // Every moved note gets a new path too.
                let moved = tree.len();
                (tree, moved)
            }
            AgentOp::Trash { path, .. } => (self.trash_touches(path)?, 0),
            // A page is built of many files; code edits are not counted as notes changed.
            AgentOp::SmartWrite { .. } | AgentOp::SmartDelete { .. } => (vec![], 0),
            // The new page, and the page it is shown in.
            AgentOp::SmartCreate { into, .. } => (into.iter().cloned().collect(), 1),
            // A saved script or note is not a note changed.
            AgentOp::DeckScript { .. } => (vec![], 0),
            // The file counts as a picture (its own limits); the page it goes into is a note changed.
            AgentOp::MakeAnimation { place: None, .. } => (vec![], 0),
            // The files of a Studio are not notes changed.
            AgentOp::StudioWrite { .. } => (vec![], 0),
            AgentOp::JournalAppend { date, project, .. } => {
                let path =
                    crate::journal_path::journal_path_in(&self.vault, project.as_deref(), date)?;
                if self.vault.exists(&path) {
                    (vec![path], 0)
                } else {
                    (vec![], 1)
                }
            }
            AgentOp::SetParent { .. } | AgentOp::CreateProject { .. } => {
                self.structure_touches(op)?
            }
            AgentOp::MergeNotes { .. } | AgentOp::SplitPage { .. } => self.reshape_touches(op)?,
            AgentOp::DuplicateNote { .. }
            | AgentOp::RestoreNote { .. }
            | AgentOp::JournalDay { .. }
            | AgentOp::CreateCollection { .. }
            | AgentOp::DuplicateDiagram { .. }
            | AgentOp::DuplicateBoard { .. } => self.parity_touches(op)?,
            other => match other.path() {
                Some(path) => (vec![path.to_owned()], 0),
                None => (vec![], usize::from(other.creates())),
            },
        })
    }

    /// What kind of op this is for the agent modes: one that waits for review
    /// whoever is trusted (`Always`, or `Person` when Autonomous does not lift it), one over a limit that holds now (`Soft`;
    /// a trusted session has had the limits lifted that trust lifts), or an
    /// ordinary one. The refusals have been made already (`refusals`).
    pub(super) fn op_class(
        &self,
        session: &Session,
        op: &AgentOp,
        now: Instant,
    ) -> Result<OpClass> {
        // A new animation takes nothing away: what waits is what its place would wait for.
        if let AgentOp::MakeAnimation {
            place: Some(place), ..
        } = op
        {
            return self.op_class(session, place, now);
        }
        // Skills: an instruction for every agent, so a change to one waits in every mode.
        let class = self.skill_review_reason(op)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // Decks: a deck to the trash waits even when trusted, and many slides taken out too.
        let class = self.deck_review_reason(session, op, now)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // Diagrams: one to the trash waits even when trusted; a rewrite that takes a lot out, when not.
        let class = self.diagram_review_reason(session, op, now)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // LaTeX sources: a rewrite that takes a lot out of a file, when not trusted.
        let class = self.latex_review_reason(session, op, now)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // A document's root file taken out waits whoever is trusted.
        let class = self.latex_files_class(op)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // Page edits by blocks: one that takes a lot out of the page, when not trusted.
        let class = self.page_review_reason(session, op, now)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // Structure: a project from a setup that makes schemas waits always; leaving out a view, when not trusted.
        let class = self.structure_review_reason(session, op, now)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        // Parity ops: another session's undo and a reference added always wait.
        let class = self.parity_review_reason(session, op)?;
        if class != OpClass::Ordinary {
            return Ok(class);
        }
        let always = |reason: &str| Ok(OpClass::Always(reason.to_owned()));
        match op {
            AgentOp::Edit { .. } => return always("A full rewrite always waits for review"),
            AgentOp::TagSchema { .. } => {
                return always("A tag schema change always waits for review");
            }
            AgentOp::Template { .. } => {
                return always("A template made or changed by an agent always waits for review");
            }
            AgentOp::ProjectStanding { .. } => {
                return always("How a project stands, said by an agent, always waits for review");
            }
            AgentOp::SaveProjectSetup { .. } => {
                return always(
                    "A setup saved by an agent is written into the templates folder, which always waits for review",
                );
            }
            AgentOp::Trash { path, .. } if path.ends_with(".canvas") => {
                return always("Trashing a board always waits for review");
            }
            _ => {}
        }
        match self.soft_limit(session, op, now)? {
            Some(reason) => Ok(OpClass::Soft(reason)),
            None => Ok(OpClass::Ordinary),
        }
    }

    /// The soft limit an op is over, if it is and its session is not trusted.
    fn soft_limit(&self, session: &Session, op: &AgentOp, now: Instant) -> Result<Option<String>> {
        if self.trusted(&session.id, now) {
            return Ok(None);
        }
        let limits = self.config().guardrails;
        if let AgentOp::BoardChanges { changes, .. } = op {
            let going = crate::board::removed_by(changes);
            // Added up over the last ten minutes, so a limit of ten cannot be
            // kept a call at a time.
            let over = self.over(session, limits.max_board_nodes_removed, now, |_, tally| {
                (tally.cards_taken_off(now.millis, WINDOW_MS), going)
            });
            if let Some(over) = over {
                let max = over.limit;
                return Ok(Some(if over.earlier == 0 {
                    format!(
                        "Takes {going} cards or arrows off a board at once (the limit is {max})"
                    )
                } else {
                    format!(
                        "{} already took {} cards or arrows off boards in the last 10 minutes; this would make {} (the limit is {max})",
                        over.whose.who(),
                        over.earlier,
                        over.total()
                    )
                }));
            }
        }
        if let AgentOp::ReplaceSection {
            path,
            heading,
            markdown,
        } = op
        {
            let note = self.vault.read(path)?;
            let parts = split(&note.text);
            let new = crate::sections::replace_section(parts.body, heading, markdown)?;
            let alone = removed_fraction(parts.body, &new);
            let after = format!("{}{new}", parts.prefix);
            let texts = (note.text.as_str(), after.as_str());
            if let Some(over) =
                self.removes_too_much(session, path, texts, alone, page_share, now)?
            {
                return Ok(Some(over.told("the note's text")));
            }
        }
        let going = match op {
            AgentOp::Trash { path, .. } => self.trash_touches(path)?.len(),
            // What is merged goes to the trash.
            AgentOp::MergeNotes { from, .. } => from.len(),
            _ => 0,
        };
        if going > 0 {
            let doing = match op {
                AgentOp::Trash { .. } => "With its sub-pages this moves",
                _ => "This moves",
            };
            if let Some(over) = self.trash_limit(session, going, doing, now)? {
                return Ok(Some(over));
            }
        }
        let (paths, new) = self.touches(op)?;
        let over = self.over(
            session,
            limits.max_notes_per_session_10min,
            now,
            |_, tally| {
                let recent = tally.recent(now.millis, WINDOW_MS);
                let fresh = paths.iter().filter(|p| !recent.contains(p.as_str()));
                (recent.len(), fresh.count() + new)
            },
        );
        Ok(over.map(|over| {
            format!(
                "{} changed {} notes in the last 10 minutes; this would make {} (the limit is {})",
                over.whose.who(),
                over.earlier,
                over.total(),
                over.limit
            )
        }))
    }

    /// The limit on notes sent to the trash, when `going` more are over it;
    /// `doing` starts the sentence that says so ("This moves").
    pub(super) fn trash_limit(
        &self,
        session: &Session,
        going: usize,
        doing: &str,
        now: Instant,
    ) -> Result<Option<String>> {
        let limits = self.config().guardrails;
        // A session counts all it ever sent there; an agent that comes and
        // goes, what its sessions sent in the last hour.
        let over = self.over(
            session,
            limits.max_trash_per_session,
            now,
            |whose, tally| {
                let earlier = match whose {
                    Whose::Session => tally.trashed,
                    Whose::Agent | Whose::Everyone => tally.trashed_lately(now.millis, HOUR_MS),
                };
                (earlier, going)
            },
        );
        if let Some(over) = over {
            let (earlier, max) = (over.earlier, over.limit);
            let lately = match over.whose {
                Whose::Session => "",
                Whose::Agent | Whose::Everyone => " in the last hour",
            };
            return Ok(Some(if going > 1 {
                format!(
                    "{doing} {going} notes to the trash, after {earlier} already{lately}{} (the limit is {max})",
                    over.whose.by()
                )
            } else {
                format!(
                    "{} already moved {earlier} notes to the trash{lately} (the limit is {max})",
                    over.whose.who()
                )
            }));
        }
        Ok(None)
    }
}
