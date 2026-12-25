//! The texts a plan's changes leave: worked out once to see whether they can
//! be made, and again, against the pages as they are by then, when they are.

use std::collections::{BTreeMap, HashMap};

use super::Kasten;
use crate::frontmatter::split;
use crate::links::redirect::{Sides, redirect};
use crate::links::{Directory, Place, Resolution, parts};
use crate::note::NoteMeta;
use crate::ops::eol_of;
use crate::pages::cuts;
use crate::plan::together::{Refused, Why};
use crate::plan::{
    NEW, PlanChange, Target, What, at_end, fix_links, lift_tasks, link_at_end, link_words,
};

/// A page's text before the changes and after them.
pub(super) struct Edited {
    pub was: String,
    pub is: String,
    eol: &'static str,
}

/// Where each page of the plan is now, by the name the plan has for it.
pub(super) type Now = HashMap<String, String>;

pub(super) struct Texts<'a> {
    kasten: &'a Kasten,
    project: &'a str,
    directory: Directory<'a>,
    /// None while the plan is only checked: every page is where it says, and
    /// the pages it makes are not there yet.
    now: Option<&'a Now>,
}

impl<'a> Texts<'a> {
    pub(super) fn new(
        kasten: &'a Kasten,
        project: &'a str,
        notes: &'a [NoteMeta],
        now: Option<&'a Now>,
    ) -> Texts<'a> {
        Texts {
            kasten,
            project,
            directory: Directory::new(notes),
            now,
        }
    }

    /// The page's path in the vault; none for one that is not made yet.
    fn path<'b>(&'b self, page: &'b str) -> Option<&'b str> {
        match self.now.and_then(|now| now.get(page)) {
            Some(path) => Some(path),
            None => (!page.starts_with(NEW)).then_some(page),
        }
    }

    fn place<'b>(&'b self, page: &'b str) -> Place<'b> {
        let path = self.path(page).unwrap_or_default();
        self.directory.note(path).map_or(
            Place {
                path,
                project: Some(self.project),
            },
            Place::of,
        )
    }

    /// How a link on `from` names `page`.
    fn target(&self, changes: &[PlanChange], page: &str, from: Place) -> Option<Target> {
        if let Some(path) = self.path(page) {
            let note = self.directory.note(path)?;
            return Some(self.directory.target_for(note, from));
        }
        let id = page.strip_prefix(NEW)?;
        changes.iter().find_map(|change| match &change.what {
            What::NewPage { title, .. } if change.id == id => Some((title.trim().to_owned(), None)),
            _ => None,
        })
    }

    fn read(&self, changes: &[PlanChange], page: &str) -> Result<Edited, String> {
        let (body, eol) = match self.path(page) {
            Some(path) => {
                let note = self
                    .kasten
                    .vault
                    .read(path)
                    .map_err(|err| err.to_string())?;
                (split(&note.text).body.to_owned(), eol_of(&note.text))
            }
            None => {
                let id = page.trim_start_matches(NEW);
                let body = changes.iter().find_map(|change| match &change.what {
                    What::NewPage { body, .. } if change.id == id => Some(body.clone()),
                    _ => None,
                });
                (body.unwrap_or_default(), "\n")
            }
        };
        Ok(Edited {
            was: body.clone(),
            is: body,
            eol,
        })
    }

    /// The text of every page that the changes that stand edit, by the name
    /// the plan has for the page; or the first change that cannot be made.
    pub(super) fn of(
        &self,
        changes: &[PlanChange],
        why: &[Why],
    ) -> Result<BTreeMap<String, Edited>, Refused> {
        let mut pages: BTreeMap<String, Edited> = BTreeMap::new();
        let standing = || {
            changes
                .iter()
                .enumerate()
                .filter(|(i, _)| why[*i].is_none())
        };
        for (index, change) in standing() {
            let edits = matches!(
                change.what,
                What::Link { .. } | What::FixLink { .. } | What::LiftTasks { .. }
            );
            if edits {
                self.edit(changes, change, &mut pages)
                    .map_err(|err| (index, err))?;
            }
        }
        // The headings a page is split at have to be there after that.
        for (index, change) in standing() {
            if let What::Split {
                path,
                headings,
                level,
            } = &change.what
                && let Some(page) = pages.get(path)
            {
                cuts(&page.is, headings, *level).map_err(|err| (index, err.to_string()))?;
            }
        }
        Ok(pages)
    }

    fn edit(
        &self,
        changes: &[PlanChange],
        change: &PlanChange,
        pages: &mut BTreeMap<String, Edited>,
    ) -> Result<(), String> {
        for page in change.what.touched() {
            if !pages.contains_key(page) {
                pages.insert(page.to_owned(), self.read(changes, page)?);
            }
        }
        let target = |page: &str, from: &str| {
            self.target(changes, page, self.place(from))
                .ok_or_else(|| "The page to link to is not there".to_owned())
        };
        let page = |path: &str| &pages[path];
        match &change.what {
            What::Link { path, to, words } => {
                let target = target(to, path)?;
                let on = page(path);
                let is = match words.as_deref().map(str::trim) {
                    Some(words) => link_words(&on.is, words, &target).ok_or_else(|| {
                        format!(
                            "The words “{words}” do not stand in its text, or are in a link already"
                        )
                    })?,
                    None => link_at_end(&on.is, &target, on.eol).map_err(|err| err.to_string())?,
                };
                self.put(pages, path, is);
            }
            What::FixLink {
                path,
                target: old,
                to,
            } => {
                let old = parts(old.trim().trim_start_matches("[[").trim_end_matches("]]")).target;
                // Asked when the plan is checked: a page it makes since may
                // have the title.
                if self.now.is_none()
                    && self.directory.resolve(old, self.place(path)) != Resolution::Missing
                {
                    return Err(format!("A link to “{old}” leads to a page already"));
                }
                let is = fix_links(&page(path).is, old, &target(to, path)?)
                    .ok_or_else(|| format!("There is no link to “{old}” in its text"))?;
                self.put(pages, path, is);
            }
            What::LiftTasks { path, tasks, into } => {
                let (left, lifted) = lift_tasks(&page(path).is, tasks, &target(into, path)?)
                    .map_err(|err| err.to_string())?;
                // Links in the tasks keep going where they went.
                let sides = Sides {
                    before: &self.directory,
                    after: &self.directory,
                };
                let (was, now) = (self.place(path), self.place(into));
                let lifted = redirect(&lifted, &sides, was, now, &|_, _| None).unwrap_or(lifted);
                let to = page(into);
                let joined = at_end(&to.is, &lifted, to.eol).map_err(|err| err.to_string())?;
                self.put(pages, path, left);
                self.put(pages, into, joined);
            }
            _ => {}
        }
        Ok(())
    }

    fn put(&self, pages: &mut BTreeMap<String, Edited>, page: &str, is: String) {
        if let Some(edited) = pages.get_mut(page) {
            edited.is = is;
        }
    }
}
