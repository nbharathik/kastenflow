//! Making the part of a plan for a project that the person ticked, as one
//! change (crate::plan). Under one hold of the write lock the plan is judged
//! again (plan_check.rs), what cannot be made is left out with its reason,
//! and the rest runs through the engine's own ops as a batch does
//! (batch_apply.rs): all made or none, one commit, one undo.

use std::cell::Cell;
use std::collections::{BTreeSet, HashMap};

use super::Kasten;
use super::plan_check::{Judged, View};
use super::plan_rules::{layout_op, split_op, tag_op};
use super::plan_text::{Now, Texts};
use crate::agent::AgentOp;
use crate::error::{Error, Result};
use crate::history::{Actor, History};
use crate::moving::subtree;
use crate::plan::together::{Together, Why};
use crate::plan::{Applied, Left, NEW, Plan, PlanChange, Trashed, What};
use crate::time::Instant;

const UNTICKED: &str = "Not ticked";

/// The ticked changes that can be made, in the order they are made.
struct Chosen {
    order: Vec<usize>,
    left: Vec<Left>,
}

/// A run of a plan's changes: where its pages are by now, and how many
/// writes it made.
struct Run<'a> {
    actor: &'a Actor,
    plan: &'a Plan,
    now: Instant,
    /// Every page the plan names.
    names: BTreeSet<&'a str>,
    at: Now,
    steps: Cell<usize>,
}

impl Run<'_> {
    /// Where the page the plan calls `page` is.
    fn path(&self, page: &str) -> Result<String> {
        match self.at.get(page) {
            Some(path) => Ok(path.clone()),
            None if page.starts_with(NEW) => Err(Error::NotFound(page.to_owned())),
            None => Ok(page.to_owned()),
        }
    }

    fn paths(&self, pages: &[String]) -> Result<Vec<String>> {
        pages.iter().map(|page| self.path(page)).collect()
    }

    /// The files in `moves` went from the first path to the second.
    fn follow(&mut self, moves: &[(String, String)]) {
        let moves: HashMap<&str, &str> = moves
            .iter()
            .map(|(from, to)| (from.as_str(), to.as_str()))
            .collect();
        let found: Vec<(String, String)> = self
            .names
            .iter()
            .map(|name| (*name).to_owned())
            .chain(self.at.keys().cloned())
            .filter_map(|name| {
                let at = self.at.get(&name).unwrap_or(&name);
                let to = (*moves.get(at.as_str())?).to_owned();
                Some((name, to))
            })
            .collect();
        self.at.extend(found);
    }
}

impl Kasten {
    /// Makes the changes of `plan` whose ids are in `ticked`, as one commit
    /// that one undo takes back: all that can be made, or none if a step
    /// fails. `plan` is one `check_plan` gave. Only a person applies one, or
    /// accepts an agent's.
    pub fn apply_plan(
        &self,
        actor: &Actor,
        plan: &Plan,
        ticked: &[String],
        now: Instant,
    ) -> Result<Applied> {
        if matches!(actor, Actor::Agent { .. }) {
            return Err(Error::Invalid(
                "Only a person applies a plan: they tick what they want of it".to_owned(),
            ));
        }
        // An accepted agent's commit says its op already; a person's does not.
        let trailers = match actor {
            Actor::Human => vec![("Kasten-Op", "batch".to_owned())],
            _ => vec![],
        };
        let unsaved = Cell::new(BTreeSet::new());
        let (mut applied, commit) = self.run_as_one(
            (actor, ticked.len(), &trailers),
            now,
            |files| {
                unsaved.set(files.clone());
                Ok(())
            },
            || {
                let unsaved = unsaved.take();
                let view = self.plan_view()?;
                let judged = self.judge(&view, plan)?;
                let chosen = self.choose(&view, &judged, ticked, &unsaved)?;
                self.make(actor, &view, &judged.plan, chosen, now)
            },
        )?;
        applied.commit = commit;
        Ok(applied)
    }

    /// Which of the ticked changes can be made, and why the others cannot.
    fn choose(
        &self,
        view: &View,
        judged: &Judged,
        ticked: &[String],
        unsaved: &BTreeSet<String>,
    ) -> Result<Chosen> {
        let changes = &judged.plan.changes;
        let titles = view.titles(self, changes);
        let is_ticked = |change: &PlanChange| ticked.contains(&change.id);
        let mut why: Vec<Why> = Vec::with_capacity(changes.len());
        for (i, change) in changes.iter().enumerate() {
            let quoted = |pages: &[String]| {
                let names: Vec<String> = pages.iter().map(|p| format!("“{}”", titles(p))).collect();
                names.join(", ")
            };
            why.push(if !is_ticked(change) {
                Some(UNTICKED.to_owned())
            } else if judged.why[i].is_some() {
                judged.why[i].clone()
            } else if !judged.changed[i].is_empty() {
                Some(format!(
                    "{} changed since the plan was made",
                    quoted(&judged.changed[i])
                ))
            } else if !judged.unseen[i].is_empty() {
                Some(format!(
                    "The plan does not say how {} was when it was made. Check the plan again",
                    quoted(&judged.unseen[i])
                ))
            } else {
                self.unheld(view, change, unsaved)?.map(|page| {
                    format!(
                        "{} is not in History as it is now, so an undo could not bring it back",
                        quoted(&[page])
                    )
                })
            });
        }
        // Judged once more with only what is ticked: what a change needs may
        // not be, and without the others two that stood may not fit.
        let together = Together {
            changes,
            tree: &view.tree,
            title: &titles,
            said: &judged.needs,
        };
        let texts = Texts::new(self, &judged.plan.project, &view.notes, None);
        together.settle(&mut why, &|why| texts.of(changes, why).err());
        let mut left: Vec<Left> = changes
            .iter()
            .zip(&why)
            .filter(|(change, _)| is_ticked(change))
            .filter_map(|(change, why)| {
                Some(Left {
                    id: change.id.clone(),
                    why: why.clone()?,
                })
            })
            .collect();
        left.extend(
            ticked
                .iter()
                .filter(|id| !changes.iter().any(|change| change.id == **id))
                .map(|id| Left {
                    id: id.clone(),
                    why: "The plan has no such change".to_owned(),
                }),
        );
        Ok(Chosen {
            order: together.order(&why),
            left,
        })
    }

    /// A page the change writes, or whose links it may rewrite, that History
    /// does not hold as it is: nothing could bring it back.
    fn unheld(
        &self,
        view: &View,
        change: &PlanChange,
        unsaved: &BTreeSet<String>,
    ) -> Result<Option<String>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        let mut notes = Vec::new();
        for page in change.what.touched() {
            match (view.note(page), &change.what) {
                (Some(note), What::Move { .. } | What::Nest { .. }) => {
                    notes.extend(subtree(&view.notes, note));
                }
                (Some(note), _) => notes.push(note.clone()),
                (None, _) => {}
            }
        }
        let mut pages: BTreeSet<String> = notes.iter().map(|note| note.path.clone()).collect();
        let relinks = matches!(
            change.what,
            What::Move { .. }
                | What::Nest { .. }
                | What::Rename { .. }
                | What::Merge { .. }
                | What::Split { .. }
        );
        if relinks {
            pages.extend(self.linking_any(&notes.iter().collect::<Vec<_>>(), &[])?);
        }
        // The page others go inside may be given an id.
        pages.extend(
            change
                .what
                .goal()
                .filter(|page| view.note(page).is_some())
                .filter(|_| matches!(change.what, What::Nest { .. } | What::NewPage { .. }))
                .map(str::to_owned),
        );
        let held = |history: &History, page: &str| {
            matches!(history.blob_at("HEAD", page), Ok(Some(_))) && !unsaved.contains(page)
        };
        Ok(pages.into_iter().find(|page| !held(history, page)))
    }

    /// Makes the chosen changes, one after the other.
    fn make(
        &self,
        actor: &Actor,
        view: &View,
        plan: &Plan,
        chosen: Chosen,
        now: Instant,
    ) -> Result<(Applied, String)> {
        let changes = &plan.changes;
        let titles = view.titles(self, changes);
        let mut run = Run {
            actor,
            plan,
            now,
            names: changes.iter().flat_map(|c| c.what.pages()).collect(),
            at: Now::new(),
            steps: Cell::new(0),
        };
        let edits = |i: &usize| {
            matches!(
                changes[*i].what,
                What::Link { .. } | What::FixLink { .. } | What::LiftTasks { .. }
            )
        };
        let mut written = false;
        for i in &chosen.order {
            // Every change of a text is made with the first: a page is
            // written once, however many of them it has.
            if edits(i) {
                if !std::mem::replace(&mut written, true) {
                    self.make_texts(&run, &chosen.order)
                        .map_err(|err| stopped("The texts of the pages", &err))?;
                }
                continue;
            }
            self.make_one(&mut run, &changes[*i])
                .map_err(|err| stopped(&changes[*i].words(&titles), &err))?;
        }
        let mut made = chosen.order;
        made.sort_unstable();
        let trashed = made
            .iter()
            .flat_map(|i| changes[*i].what.gone())
            .map(|path| Trashed {
                title: titles(path),
                path: path.clone(),
            })
            .collect();
        let count = match made.len() {
            1 => "1 change".to_owned(),
            n => format!("{n} changes"),
        };
        let message = format!(
            "organise: {} ({count})",
            self.project_title(Some(&plan.project))
        );
        Ok((
            Applied {
                made: made.iter().map(|i| changes[*i].id.clone()).collect(),
                left: chosen.left,
                trashed,
                commit: None,
            },
            message,
        ))
    }

    /// Counts a write of the run, and fails there when a test asked for it.
    fn step(&self, run: &Run) -> Result<()> {
        let step = run.steps.get();
        run.steps.set(step + 1);
        self.may_fail_batch(step)
    }

    /// Runs `op` as it stands by now, once the guardrails let it through.
    fn run_op(&self, run: &Run, op: &AgentOp) -> Result<serde_json::Value> {
        self.step(run)?;
        self.refusals(op)?;
        self.execute(run.actor, op, run.now)
    }

    /// Writes the pages whose text the changes in `order` edit.
    fn make_texts(&self, run: &Run, order: &[usize]) -> Result<()> {
        let changes = &run.plan.changes;
        let why: Vec<Why> = (0..changes.len())
            .map(|i| (!order.contains(&i)).then(String::new))
            .collect();
        let notes = self.index().notes()?;
        let texts = Texts::new(self, &run.plan.project, &notes, Some(&run.at));
        let pages = texts
            .of(changes, &why)
            .map_err(|(_, err)| Error::Invalid(err))?;
        for (page, text) in pages {
            if text.is == text.was {
                continue;
            }
            self.step(run)?;
            let path = run.path(&page)?;
            self.writable(&path)?;
            let op = AgentOp::Edit {
                path,
                body: text.is,
                base: text.was,
                reason: None,
            };
            self.execute(run.actor, &op, run.now)?;
        }
        Ok(())
    }

    fn make_one(&self, run: &mut Run, change: &PlanChange) -> Result<()> {
        let (actor, now) = (run.actor, run.now);
        match &change.what {
            What::NewPage {
                title,
                parent,
                body,
            } => {
                let op = AgentOp::CreateNote {
                    note_type: "page".to_owned(),
                    title: title.trim().to_owned(),
                    body: body.clone(),
                    project: Some(run.plan.project.clone()),
                    tags: vec![],
                    props: serde_json::Map::new(),
                    parent: parent.as_deref().map(|p| run.path(p)).transpose()?,
                    template: None,
                };
                let made = self.run_op(run, &op)?;
                let path = made
                    .get("path")
                    .and_then(|path| path.as_str())
                    .ok_or_else(|| Error::Invalid("The new page has no path".to_owned()))?;
                run.at
                    .insert(format!("{NEW}{}", change.id), path.to_owned());
            }
            What::Tag { path, add, remove } => {
                self.run_op(run, &tag_op(&run.path(path)?, add, remove))?;
            }
            What::Layout { path, layout } => {
                self.run_op(run, &layout_op(&run.path(path)?, layout.as_deref()))?;
            }
            What::Split {
                path,
                headings,
                level,
            } => {
                self.run_op(run, &split_op(&run.path(path)?, headings, *level))?;
            }
            What::Merge { into, from } => {
                let op = AgentOp::MergeNotes {
                    into: run.path(into)?,
                    from: run.paths(from)?,
                };
                self.run_op(run, &op)?;
            }
            What::Rename { path, title } => {
                let path = run.path(path)?;
                self.step(run)?;
                self.writable(&path)?;
                let renamed = self.rename(actor, &path, title.trim(), now)?;
                run.follow(&[(path, renamed.note.meta.path)]);
            }
            What::Move { path, project } => {
                let path = run.path(path)?;
                self.step(run)?;
                self.writable(&path)?;
                let placed = self.move_placed(actor, &path, project.as_deref())?;
                run.follow(&placed.moves);
            }
            What::Nest { path, parent } => {
                let path = run.path(path)?;
                let parent = parent.as_deref().map(|p| run.path(p)).transpose()?;
                self.step(run)?;
                self.set_parent_refusals(&path, parent.as_deref(), &|_| false)?;
                let placed = self.nest_placed(actor, &path, parent.as_deref(), now)?;
                run.follow(&placed.moves);
            }
            What::Trash { path } => {
                let path = run.path(path)?;
                self.step(run)?;
                self.writable(&path)?;
                // Only what the plan names goes: a page that is still inside
                // this one would go along unseen.
                if self.going_with(&path)?.files.len() != 1 {
                    return Err(Error::Invalid("It still has sub-pages".to_owned()));
                }
                self.trash(actor, &path, now)?;
            }
            // Made together, before (`make_texts`).
            What::Link { .. } | What::FixLink { .. } | What::LiftTasks { .. } => {}
        }
        Ok(())
    }
}

/// A step that failed, which takes the whole plan back.
fn stopped(what: &str, err: &Error) -> Error {
    Error::Invalid(format!("{what}: {err}. Nothing of the plan was made."))
}
