//! Whether each change of a plan can be made as the vault is now, and why
//! not. Reads only. First every change alone (plan_rules.rs), then all of them side by side
//! (crate::plan::together) and the texts they change (plan_text.rs).

use std::cell::RefCell;
use std::collections::{BTreeSet, HashMap, HashSet};

use super::Kasten;
use super::agent_refusals::locked_for_agents;
use super::plan_text::Texts;
use crate::error::{Error, Result};
use crate::note::{NoteFile, NoteMeta};
use crate::plan::together::{Together, Tree, Why};
use crate::plan::{Checked, MAX_CHANGES, NEW, Plan, PlanChange, Stand, What};

/// Why a change cannot be made, in a sentence.
pub(super) type Refusal<T> = std::result::Result<T, String>;

/// The vault's notes as a plan is judged against them, each file read once.
pub(super) struct View {
    pub notes: Vec<NoteMeta>,
    at: HashMap<String, usize>,
    pub tree: Tree,
    files: RefCell<HashMap<String, Option<NoteFile>>>,
}

impl View {
    pub(super) fn note(&self, path: &str) -> Option<&NoteMeta> {
        self.at.get(path).map(|at| &self.notes[*at])
    }

    /// The titles of the pages of `changes`. One kept from AI has none here.
    pub(super) fn titles<'a>(
        &'a self,
        kasten: &'a Kasten,
        changes: &'a [PlanChange],
    ) -> impl Fn(&str) -> String + 'a {
        move |page| {
            if let Some(id) = page.strip_prefix(NEW) {
                let made = changes.iter().find(|c| c.id == id).map(|c| &c.what);
                return match made {
                    Some(What::NewPage { title, .. }) => title.trim().to_owned(),
                    _ => id.to_owned(),
                };
            }
            if kasten.kept_from_ai(page) {
                return "a page kept from AI".to_owned();
            }
            self.note(page)
                .map_or_else(|| page.to_owned(), |note| note.title.clone())
        }
    }
}

/// A plan as it was judged.
pub(super) struct Judged {
    /// The plan with an id for every change and the hash of every page.
    pub plan: Plan,
    pub why: Vec<Why>,
    pub needs: Vec<BTreeSet<usize>>,
    /// The pages of each change that changed since the plan was made.
    pub changed: Vec<Vec<String>>,
    /// The pages of each change the plan did not have the hash of.
    pub unseen: Vec<Vec<String>>,
}

/// `plan` with an id of its own for every change.
fn with_ids(plan: &Plan) -> Plan {
    let mut plan = plan.clone();
    let mut taken: HashSet<String> = plan
        .changes
        .iter()
        .map(|change| change.id.trim().to_owned())
        .collect();
    let mut seen = HashSet::new();
    let mut next = 0;
    for change in &mut plan.changes {
        let id = change.id.trim().to_owned();
        change.id = if !id.is_empty() && seen.insert(id.clone()) {
            id
        } else {
            loop {
                next += 1;
                let fresh = format!("c{next}");
                if taken.insert(fresh.clone()) {
                    break fresh;
                }
            }
        };
    }
    plan
}

impl Kasten {
    /// Whether the page at `path` is kept from agents: they are not told of
    /// it, and no plan touches it. The one place that says so for plans.
    pub(super) fn kept_from_ai(&self, path: &str) -> bool {
        path.split('/')
            .any(|part| part.starts_with('.') && !matches!(part, "." | ".."))
            || self.veil().hides(path)
    }

    pub(super) fn plan_view(&self) -> Result<View> {
        let notes = self.index().notes()?;
        let by_id: HashMap<&str, &str> = notes
            .iter()
            .filter_map(|note| Some((note.id.as_deref()?, note.path.as_str())))
            .collect();
        let tree = Tree::new(notes.iter().filter_map(|note| {
            let parent = by_id.get(note.parent.as_deref()?)?;
            Some((note.path.clone(), (*parent).to_owned()))
        }));
        let at = notes
            .iter()
            .enumerate()
            .map(|(at, note)| (note.path.clone(), at))
            .collect();
        Ok(View {
            at,
            tree,
            files: RefCell::default(),
            notes,
        })
    }

    /// The note's file, read once.
    pub(super) fn viewed(&self, view: &View, path: &str) -> Option<NoteFile> {
        view.files
            .borrow_mut()
            .entry(path.to_owned())
            .or_insert_with(|| self.vault.read(path).ok())
            .clone()
    }

    pub(super) fn locked(&self, view: &View, path: &str) -> bool {
        self.viewed(view, path)
            .is_some_and(|note| locked_for_agents(&note))
    }

    /// What of `plan` can be made as the vault is now. Reads only. The plan
    /// comes back with an id for every change and the hash of every page it
    /// names that it did not have yet.
    pub fn check_plan(&self, plan: &Plan) -> Result<Checked> {
        let view = self.plan_view()?;
        let judged = self.judge(&view, plan)?;
        let inside = format!("projects/{}/", judged.plan.project);
        let (mut locked, mut hidden) = (0, 0);
        for note in view.notes.iter().filter(|n| n.path.starts_with(&inside)) {
            if self.kept_from_ai(&note.path) {
                hidden += 1;
            } else if self.locked(&view, &note.path) {
                locked += 1;
            }
        }
        let id = |index: &usize| judged.plan.changes[*index].id.clone();
        let stands = (0..judged.why.len())
            .map(|i| Stand {
                id: id(&i),
                refused: judged.why[i].clone(),
                needs: judged.needs[i].iter().map(id).collect(),
                changed: judged.changed[i].clone(),
            })
            .collect();
        Ok(Checked {
            stands,
            locked,
            hidden,
            plan: judged.plan,
        })
    }

    pub(super) fn judge(&self, view: &View, plan: &Plan) -> Result<Judged> {
        let project = &plan.project;
        let page = format!("projects/{project}/_project.md");
        if project.is_empty() || project.contains(['/', '\\']) || !self.vault.exists(&page) {
            return Err(Error::Invalid(format!(
                "There is no project with the folder “{project}”"
            )));
        }
        if plan.changes.len() > MAX_CHANGES {
            return Err(Error::Invalid(format!(
                "A plan holds at most {MAX_CHANGES} changes; this one has {}",
                plan.changes.len()
            )));
        }
        let mut plan = with_ids(plan);
        let mut why: Vec<Why> = Vec::with_capacity(plan.changes.len());
        let mut needs = Vec::with_capacity(plan.changes.len());
        for (index, change) in plan.changes.iter().enumerate() {
            let known = said_needs(&plan.changes, index);
            let alone = known
                .as_ref()
                .map_err(Clone::clone)
                .and_then(|_| self.alone(view, &plan, change));
            why.push(alone.err());
            needs.push(known.unwrap_or_default());
        }
        let titles = view.titles(self, &plan.changes);
        let together = Together {
            changes: &plan.changes,
            tree: &view.tree,
            title: &titles,
            said: &needs,
        };
        let texts = Texts::new(self, project, &view.notes, None);
        together.settle(&mut why, &|why| texts.of(&plan.changes, why).err());
        let needs = together.needs(&why);
        let (changed, unseen) = self.since(view, &plan);
        drop(titles);
        self.see(view, &mut plan);
        Ok(Judged {
            plan,
            why,
            needs,
            changed,
            unseen,
        })
    }

    /// The pages each change touches that are not as the plan saw them, and
    /// those it never saw.
    fn since(&self, view: &View, plan: &Plan) -> (Vec<Vec<String>>, Vec<Vec<String>>) {
        let pages = |change: &PlanChange, picks: &dyn Fn(&str, &NoteFile) -> bool| {
            let mut out: Vec<String> = Vec::new();
            for page in change.what.touched() {
                if view.note(page).is_some()
                    && !out.iter().any(|p| p == page)
                    && self.viewed(view, page).is_some_and(|n| picks(page, &n))
                {
                    out.push(page.to_owned());
                }
            }
            out
        };
        plan.changes
            .iter()
            .map(|change| {
                let changed = pages(change, &|page, note| {
                    plan.seen.get(page).is_some_and(|hash| *hash != note.hash)
                });
                let unseen = pages(change, &|page, _| !plan.seen.contains_key(page));
                (changed, unseen)
            })
            .unzip()
    }

    /// Notes the hash of every page the plan names and has not seen yet.
    fn see(&self, view: &View, plan: &mut Plan) {
        for change in &plan.changes {
            for page in change.what.pages() {
                if !plan.seen.contains_key(page)
                    && view.note(page).is_some()
                    && !self.kept_from_ai(page)
                    && let Some(note) = self.viewed(view, page)
                {
                    plan.seen.insert(page.to_owned(), note.hash);
                }
            }
        }
    }
}

/// What the change at `index` says it needs, and the changes that make the
/// pages it names; or the name that is no change's.
fn said_needs(changes: &[PlanChange], index: usize) -> Refusal<BTreeSet<usize>> {
    let change = &changes[index];
    let place = |id: &str| changes.iter().position(|c| c.id == id.trim());
    let mut out = BTreeSet::new();
    for id in &change.needs {
        out.insert(place(id).ok_or_else(|| {
            format!("It needs a change that is not in the plan: “{}”", id.trim())
        })?);
    }
    for id in change.what.makers() {
        let at = place(id).filter(|at| matches!(changes[*at].what, What::NewPage { .. }));
        out.insert(at.ok_or_else(|| format!("No change of the plan makes a page “{id}”"))?);
    }
    out.remove(&index);
    Ok(out)
}
