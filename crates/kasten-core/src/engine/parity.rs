//! The parity ops of agents: what a person does with the page menu, the
//! journal, to-dos, comments, saved searches, the bibliography, diagram files
//! and the history, as ops that go through the modes like the rest. What is
//! refused is in parity_refusals.rs, what a reviewer reads in parity_words.rs.

use serde_json::{Value, json};

use super::boards::project_of;
use super::execute::{day_of, note_ref};
use super::{Change, Kasten};
use crate::agent::{AgentOp, Session};
use crate::bib::NewReference;
use crate::comments::NewComment;
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::history::Actor;
use crate::index::TaskRow;
use crate::journal_path::journal_path_in;
use crate::note::NoteFile;
use crate::policy::OpClass;
use crate::repeat::{NextTask, Ticked, tick};
use crate::time::Instant;
use crate::trash::original_of;

fn to_json(value: impl serde::Serialize) -> Result<Value> {
    serde_json::to_value(value).map_err(|e| Error::Invalid(e.to_string()))
}

/// `body` with the to-do on `line` (from 0) ticked or unticked, changing that
/// one check box and, for a to-do that repeats, writing or taking back the
/// next one under it (repeat.rs); none when it is so already. Refused when
/// the line is not a to-do.
pub(super) fn tick_in_body(
    body: &str,
    line: u32,
    done: bool,
    today: &str,
) -> Result<Option<Ticked>> {
    let tasks = crate::extract::extract(body).tasks;
    let at = line as usize;
    let Some(task) = tasks.iter().find(|t| t.line == at) else {
        let lines: Vec<String> = tasks.iter().map(|t| t.line.to_string()).collect();
        return Err(Error::Invalid(if lines.is_empty() {
            format!("Line {line} is not a to-do; this note has none")
        } else {
            format!(
                "Line {line} is not a to-do; its to-dos are on lines {}",
                lines.join(", ")
            )
        }));
    };
    if task.done == done {
        return Ok(None);
    }
    match tick(body, at, done, today) {
        Some(ticked) => Ok(Some(ticked)),
        None => Err(Error::Invalid(format!(
            "Line {line} has no check box to change"
        ))),
    }
}

/// A note after one of its to-dos was ticked or unticked.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskSet {
    pub note: NoteFile,
    /// The next one of a to-do that repeats, when ticking wrote it.
    pub next: Option<NextTask>,
    /// Whether unticking took the next one back.
    pub taken_back: bool,
}

/// A note as its file is now, with its to-dos in the words the lists show.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteTasks {
    pub note: NoteFile,
    pub tasks: Vec<TaskRow>,
}

impl Kasten {
    /// A note and its to-dos read from its file, not from the index: a list
    /// finds the to-do somebody means there, also when its line has moved.
    pub fn note_tasks(&self, path: &str) -> Result<NoteTasks> {
        let note = self.read(path)?;
        let tasks = crate::extract::extract(split(&note.text).body)
            .tasks
            .into_iter()
            .map(|t| TaskRow {
                path: note.meta.path.clone(),
                title: note.meta.title.clone(),
                icon: note.meta.icon.clone(),
                line: t.line as u32,
                done: t.done,
                text: t.text,
                due: t.due,
                at: t.at,
            })
            .collect();
        Ok(NoteTasks { note, tasks })
    }

    /// Ticks or unticks a to-do of a note, if the note is still as `base`
    /// says. A to-do that repeats gets its next one in the same change, or
    /// loses it again.
    pub fn set_task(
        &self,
        actor: &Actor,
        path: &str,
        line: u32,
        done: bool,
        base: &str,
        now: Instant,
    ) -> Result<TaskSet> {
        self.apply(actor, "set_task", false, now.millis, |vault| {
            let current = vault.read(path)?;
            if current.hash != base {
                return Err(Error::Invalid(format!(
                    "“{}” changed since you read it. Read its to-dos again and tick the one you mean once more",
                    current.meta.title
                )));
            }
            let ticked = tick_in_body(split(&current.text).body, line, done, &now.day())?;
            let Some(ticked) = ticked else {
                return Ok(Change {
                    value: TaskSet {
                        note: current,
                        next: None,
                        taken_back: false,
                    },
                    paths: Vec::new(),
                    message: String::new(),
                });
            };
            let note = crate::ops::save_body(vault, path, &ticked.body, &current.hash, now)?
                .note()
                .clone();
            Ok(Change {
                message: format!("task: {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: TaskSet {
                    note,
                    next: ticked.next,
                    taken_back: ticked.taken_back,
                },
            })
        })
    }

    /// Which parity ops wait for review whoever is trusted: a reference added
    /// to the bibliography, and another session's changes taken back.
    pub(super) fn parity_review_reason(&self, session: &Session, op: &AgentOp) -> Result<OpClass> {
        Ok(match op {
            AgentOp::AddReference { .. } => OpClass::Always(
                "A reference added to the bibliography always waits for review".to_owned(),
            ),
            AgentOp::UndoSession { session: target } if *target != session.id => OpClass::Always(
                "Taking back another session's changes always waits for review".to_owned(),
            ),
            _ => OpClass::Ordinary,
        })
    }

    /// The trailers that say an undo was an agent's, and in what mode: the
    /// revert itself is committed as the person's.
    fn undone_by(&self, actor: &Actor) -> Vec<(&'static str, String)> {
        match actor {
            Actor::Human => Vec::new(),
            Actor::Agent { client, session } => {
                self.mode_trailers(actor, &[("Kasten-Agent", format!("{client} {session}"))])
            }
            Actor::Approved {
                client,
                session,
                by,
            } => vec![
                ("Kasten-Agent", format!("{client} {session}")),
                ("Approved-by", by.clone()),
            ],
        }
    }

    /// The projects a parity op touches beyond those its own path is in, for
    /// the mode that holds: a page restored goes back where it was, a diagram
    /// moved goes into a project, an undone session changed what it changed.
    pub(super) fn parity_projects(&self, op: &AgentOp) -> Result<Vec<Option<String>>> {
        Ok(match op {
            AgentOp::RestoreNote { path } => vec![project_of(original_of(path))],
            AgentOp::MoveDiagram { project, .. } | AgentOp::MoveBoard { project, .. } => {
                vec![project.clone()]
            }
            AgentOp::UndoSession { session } => {
                let mut out = Vec::new();
                for commit in self.session_commits_left(session)? {
                    for changed in self.commit_changes(&commit)? {
                        out.push(project_of(original_of(&changed.path)));
                    }
                }
                out
            }
            _ => Vec::new(),
        })
    }

    /// The paths a parity op changes that exist now, and how many new files it
    /// makes, for the limit on notes changed in ten minutes.
    pub(super) fn parity_touches(&self, op: &AgentOp) -> Result<(Vec<String>, usize)> {
        Ok(match op {
            AgentOp::JournalDay { date, project } => {
                let path = journal_path_in(&self.vault, project.as_deref(), date)?;
                if self.vault.exists(&path) {
                    (vec![], 0)
                } else {
                    (vec![], 1)
                }
            }
            // The sub-pages that come back with it are new files too, and so is
            // all of a project.
            AgentOp::RestoreNote { path } => (vec![], self.restored_with(path)?),
            _ => (vec![], 1),
        })
    }

    pub(super) fn parity_execute(
        &self,
        actor: &Actor,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Value> {
        Ok(match op {
            AgentOp::DuplicateNote { path } => note_ref(&self.duplicate(actor, path, now)?),
            AgentOp::RestoreNote { path } => note_ref(&self.restore_trashed(actor, path)?),
            AgentOp::SetNoteMeta { path, key, value } => {
                note_ref(&self.set_meta(actor, path, key, value.as_deref(), now)?)
            }
            AgentOp::ApplyTemplate {
                path,
                template,
                date,
            } => {
                let day = date.clone().unwrap_or_else(|| day_of(now));
                note_ref(&self.apply_template(actor, path, template, &day, now)?)
            }
            AgentOp::JournalDay { date, project } => {
                note_ref(&self.journal(actor, project.as_deref(), date, now)?)
            }
            AgentOp::SetTask {
                path,
                line,
                done,
                base,
            } => {
                let set = self.set_task(actor, path, *line, *done, base, now)?;
                let mut told = json!({
                    "path": set.note.meta.path,
                    "title": set.note.meta.title,
                    "line": line,
                    "done": done,
                    "hash": set.note.hash,
                });
                if let Some(next) = set.next {
                    told["next"] = to_json(next)?;
                }
                if set.taken_back {
                    told["next_taken_back"] = json!(true);
                }
                told
            }
            AgentOp::AddComment {
                path,
                text,
                reply_to: Some(to),
                ..
            } => to_json(self.reply_comment(actor, path, to, text, now)?)?,
            AgentOp::AddComment {
                path, anchor, text, ..
            } => to_json(self.add_comment(
                actor,
                path,
                &NewComment {
                    anchor: anchor.clone(),
                    text: text.clone(),
                },
                now,
            )?)?,
            AgentOp::ResolveComment { path, id, resolved } => {
                to_json(self.resolve_comment(actor, path, id, *resolved, now)?)?
            }
            AgentOp::CreateCollection { name, edits } => {
                to_json(self.create_collection_as(actor, name, edits, now)?)?
            }
            AgentOp::UpdateCollection { path, edits, base } => {
                to_json(self.update_collection_as(actor, path, edits, base, now)?)?
            }
            AgentOp::AddReference {
                kind,
                key,
                fields,
                allow_duplicate,
            } => {
                let reference = NewReference {
                    kind: kind.clone(),
                    key: key.clone(),
                    fields: fields.clone(),
                    allow_duplicate: *allow_duplicate,
                };
                let base = self.bibliography()?.managed.hash;
                to_json(self.add_reference_as(actor, &reference, &base, now)?)?
            }
            AgentOp::RenameBoard { path, title } => {
                let moved = self.rename_board(actor, path, title, now)?;
                json!({ "path": moved.path, "relinked": moved.relinked })
            }
            AgentOp::MoveBoard { path, project } => {
                let moved = self.move_board(actor, path, project.as_deref(), now)?;
                json!({ "path": moved.path, "relinked": moved.relinked })
            }
            AgentOp::DuplicateBoard { path } => {
                json!({ "path": self.duplicate_board(actor, path, now)? })
            }
            AgentOp::RenameDiagram { path, title } => {
                let moved = self.rename_diagram(actor, path, title, now)?;
                json!({ "path": moved.path, "relinked": moved.relinked })
            }
            AgentOp::MoveDiagram { path, project } => {
                let moved = self.move_diagram(actor, path, project.as_deref(), now)?;
                json!({ "path": moved.path, "relinked": moved.relinked })
            }
            AgentOp::DuplicateDiagram { path } => {
                json!({ "path": self.duplicate_diagram(actor, path, now)? })
            }
            AgentOp::UndoSession { session } => {
                let by = self.undone_by(actor);
                to_json(self.undo_session_with(session, now, &by)?)?
            }
            other => {
                return Err(Error::Invalid(format!(
                    "{} is not one of these ops",
                    other.name()
                )));
            }
        })
    }
}
