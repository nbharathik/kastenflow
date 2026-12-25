//! One project as it was on an earlier day, with the rest of the vault left
//! alone: what that would change, and the change itself, which undo takes
//! back whole. A page that has moved since stays where it is now, so nothing
//! is there twice and no page of another project goes to the trash.

use std::collections::{HashMap, HashSet};

use serde::Serialize;

use super::Kasten;
use super::restore::{PutBack, VaultRestore, when};
use crate::error::{Error, Result};
use crate::frontmatter::{Front, split};
use crate::history::{Actor, History};
use crate::time::Instant;

/// What taking a project back to an earlier day would do.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBack {
    /// The entry of history that holds how it was, and when that was made.
    pub rev: String,
    pub at: u64,
    /// Files that are there now with another text.
    pub changed: Vec<String>,
    /// Files that come back: deleted, renamed or moved since.
    pub returning: Vec<String>,
    /// Files made since, which go to the trash.
    pub away: Vec<String>,
    /// Pages that moved between this project and another place since, and
    /// stay where they are.
    pub staying: Vec<String>,
}

/// The id a page's own header gives it.
fn id_in(history: &History, rev: &str, path: &str) -> Option<String> {
    let bytes = history.blob_at(rev, path).ok()??;
    let text = crate::note_text::decode(bytes)?;
    Front::text(&Front::read(split(&text.0).prefix).id).filter(|id| !id.is_empty())
}

/// Whether `path` is the page `page`, one of its companion files or in its
/// folder: what goes where the page goes.
fn goes_with(path: &str, page: &str) -> bool {
    let stem = page.strip_suffix(".md").unwrap_or(page);
    path == page
        || path
            .strip_prefix(stem)
            .is_some_and(|rest| rest.starts_with('.') && !crate::note_name::is_note(path))
}

/// The pages among `paths` by their id at `rev`.
fn pages<'a>(
    history: &History,
    rev: &str,
    paths: impl Iterator<Item = &'a String>,
) -> HashMap<String, String> {
    paths
        .filter(|path| crate::note_name::is_note(path))
        .filter_map(|path| Some((id_in(history, rev, path)?, path.clone())))
        .collect()
}

impl Kasten {
    /// What taking the project in `projects/<project>/` back to how it was at
    /// `until` would change. Reads only.
    pub fn project_back(&self, project: &str, until: u64) -> Result<ProjectBack> {
        let history = self.history_or_err()?;
        // What was typed a moment ago is part of how it is now.
        self.commit_edits()?;
        self.commit_external()?;
        let (rev, at) = history.as_of(until)?.ok_or_else(|| {
            Error::Invalid("The history does not go back that far. Choose a later day".into())
        })?;
        let folder = format!("projects/{project}/");
        let mine = |path: &&String| path.starts_with(&folder);
        let then_all = history.ids_at(&rev)?;
        let now_all = history.ids_at("HEAD")?;
        let then: HashSet<&String> = then_all.keys().filter(mine).collect();
        if then.is_empty() {
            return Err(Error::Invalid(format!(
                "“{project}” was not there yet on that day, or had another name"
            )));
        }
        let now: HashSet<&String> = now_all.keys().filter(mine).collect();

        // Pages that went elsewhere: they are gone here, and their id is at a
        // path that was not there then. The same the other way round.
        let gone = then.difference(&now).copied();
        let came = now.difference(&then).copied();
        let new_elsewhere = now_all
            .keys()
            .filter(|p| !mine(p) && !p.starts_with(".trash/") && !then_all.contains_key(*p));
        let gone_elsewhere = then_all
            .keys()
            .filter(|p| !mine(p) && !p.starts_with(".trash/") && !now_all.contains_key(*p));
        let (gone_ids, came_ids) = (pages(history, &rev, gone), pages(history, "HEAD", came));
        let moved_out = if gone_ids.is_empty() {
            HashMap::new()
        } else {
            pages(history, "HEAD", new_elsewhere)
        };
        let moved_in = if came_ids.is_empty() {
            HashMap::new()
        } else {
            pages(history, &rev, gone_elsewhere)
        };
        // Where each was here then, and where it is now.
        let out: Vec<(&String, &String)> = gone_ids
            .iter()
            .filter_map(|(id, was)| Some((was, moved_out.get(id)?)))
            .collect();
        let brought: Vec<&String> = came_ids
            .iter()
            .filter(|(id, _)| moved_in.contains_key(*id))
            .map(|(_, path)| path)
            .collect();

        let mut plan = ProjectBack {
            rev,
            at,
            ..ProjectBack::default()
        };
        for path in &then {
            if !now.contains(path) {
                if !out.iter().any(|(was, _)| goes_with(path, was)) {
                    plan.returning.push((*path).clone());
                }
            } else if then_all[*path] != now_all[*path] {
                plan.changed.push((*path).clone());
            }
        }
        for path in now.difference(&then) {
            if !brought.iter().any(|page| goes_with(path, page)) {
                plan.away.push((*path).clone());
            }
        }
        plan.staying = out
            .iter()
            .map(|(_, is)| *is)
            .chain(brought)
            .cloned()
            .collect();
        let ProjectBack {
            changed,
            returning,
            away,
            staying,
            ..
        } = &mut plan;
        for list in [changed, returning, away, staying] {
            list.sort();
        }
        Ok(plan)
    }

    /// Takes the project back to how it was at `until`, as one commit that
    /// undo takes back whole. Files made since go to the trash.
    pub fn restore_project_to(
        &self,
        actor: &Actor,
        project: &str,
        until: u64,
        now: Instant,
    ) -> Result<VaultRestore> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Only a person takes a project back to an earlier day".into(),
            ));
        }
        let back = self.project_back(project, until)?;
        let message = format!(
            "restore: {project} to {}",
            when(self.history_or_err()?, &back.rev)
        );
        let plan = PutBack {
            back: back.changed.into_iter().chain(back.returning).collect(),
            away: back.away,
        };
        self.write_back(actor, "restore_project", message, &back.rev, &plan, now)
    }
}
