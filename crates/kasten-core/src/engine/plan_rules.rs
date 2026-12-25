//! Whether one change of a plan could be made if it were the only one: its
//! pages are there, in the project, not locked and not kept from AI, and what
//! it does to them is allowed. Reads only.

use super::Kasten;
use super::plan_check::{Refusal, View};
use super::reshape_agent::merge_shape;
use super::reshape_agent::plain_page;
use crate::agent::AgentOp;
use crate::error::Result;
use crate::moving::subtree;
use crate::note::{NoteFile, NoteMeta};
use crate::plan::{NEW, Plan, PlanChange, What};
use crate::structure::check_nesting;

const HIDDEN: &str = "A page of this change is kept from AI";

/// A title a page can have, on one line and without what ends a link.
fn a_title(title: &str) -> Refusal<()> {
    let title = title.trim();
    if title.is_empty() || title.contains(['[', ']', '|']) || title.chars().any(char::is_control) {
        return Err("A title needs some text on one line, and no [ ] or | characters".to_owned());
    }
    Ok(())
}

fn said<T>(result: Result<T>) -> Refusal<T> {
    result.map_err(|err| err.to_string())
}

impl Kasten {
    /// A page any change may name.
    fn there<'v>(&self, view: &'v View, page: &str) -> Refusal<&'v NoteMeta> {
        if self.kept_from_ai(page) {
            return Err(HIDDEN.to_owned());
        }
        view.note(page)
            .filter(|_| !crate::vault::in_templates(page))
            .ok_or_else(|| format!("There is no page at {page}"))
    }

    /// A page of the project that a change may write.
    fn own<'v>(&self, view: &'v View, plan: &Plan, page: &str) -> Refusal<&'v NoteMeta> {
        let note = self.there(view, page)?;
        if !page.starts_with(&format!("projects/{}/", plan.project)) {
            return Err(format!("“{}” is not in this project", note.title));
        }
        if self.locked(view, page) {
            return Err(format!("“{}” is locked", note.title));
        }
        Ok(note)
    }

    /// `own`, for a change to the page as a whole: not the project's own page,
    /// a journal day or a chat, which live where they are.
    fn movable<'v>(&self, view: &'v View, plan: &Plan, page: &str) -> Refusal<&'v NoteMeta> {
        if page.starts_with(NEW) {
            return Err("Only a page that is there already can be changed so".to_owned());
        }
        let note = self.own(view, plan, page)?;
        match note.kind.as_str() {
            "page" | "card" | "highlight" => Ok(note),
            "project" => Err(format!(
                "“{}” is the project's own page, which stays as it is",
                note.title
            )),
            other => Err(format!(
                "“{}” is a {other} note, which a plan leaves as it is",
                note.title
            )),
        }
    }

    /// Refuses when a locked page links to one of `notes` or to a title in
    /// `titles`: the change could rewrite that link.
    fn no_locked_page_links(
        &self,
        view: &View,
        notes: &[&NoteMeta],
        titles: &[&str],
    ) -> Refusal<()> {
        let own: Vec<&str> = notes.iter().map(|note| note.path.as_str()).collect();
        for path in said(self.linking_any(notes, titles))? {
            if !own.contains(&path.as_str()) && self.locked(view, &path) {
                let what = notes.first().map_or(titles[0], |note| note.title.as_str());
                return Err(format!(
                    "A locked page links to “{what}”, and that link might have to change"
                ));
            }
        }
        Ok(())
    }

    /// Refuses to move `note` when a page that would go along may not be
    /// written, or a locked page links to one of them.
    fn may_move(&self, view: &View, note: &NoteMeta) -> Refusal<()> {
        let along = subtree(&view.notes, note);
        for page in &along {
            if self.kept_from_ai(&page.path) {
                return Err(HIDDEN.to_owned());
            }
            if self.locked(view, &page.path) {
                return Err(format!("“{}”, which would go along, is locked", page.title));
            }
        }
        self.no_locked_page_links(view, &along.iter().collect::<Vec<_>>(), &[])
    }

    /// Whether the change could be made if it were the only one.
    pub(super) fn alone(&self, view: &View, plan: &Plan, change: &PlanChange) -> Refusal<()> {
        let holder = |parent: &str| -> Refusal<()> {
            if parent.starts_with(NEW) {
                return Ok(());
            }
            match self.own(view, plan, parent)? {
                page if page.kind == "page" => Ok(()),
                _ => Err("Only a page holds pages".to_owned()),
            }
        };
        match &change.what {
            What::NewPage { title, parent, .. } => {
                a_title(title)?;
                parent.as_deref().map_or(Ok(()), holder)?;
                if said(self.index().by_title(title.trim()))?.is_empty() {
                    return Ok(());
                }
                self.no_locked_page_links(view, &[], &[title.trim()])
            }
            What::Move { path, project } => {
                let note = self.movable(view, plan, path)?;
                match project {
                    Some(to) if to == &plan.project => {
                        return Err(format!("“{}” is in that project already", note.title));
                    }
                    Some(to)
                        if to.contains(['/', '\\'])
                            || !self.vault.exists(&format!("projects/{to}/_project.md")) =>
                    {
                        return Err(format!("There is no project with the folder “{to}”"));
                    }
                    _ => {}
                }
                self.may_move(view, note)
            }
            What::Rename { path, title } => {
                a_title(title)?;
                let note = self.movable(view, plan, path)?;
                if note.title == title.trim() {
                    return Err(format!("“{}” has that title already", note.title));
                }
                self.no_locked_page_links(view, &[note], &[title.trim()])
            }
            What::Nest { path, parent } => {
                let note = self.movable(view, plan, path)?;
                let Some(parent) = parent else {
                    return match note.parent {
                        Some(_) => said(check_nesting(&[], note, None)),
                        None => Err(format!("“{}” is not inside another page", note.title)),
                    };
                };
                holder(parent)?;
                if view.tree.parent(path) == Some(parent.as_str()) {
                    return Err(format!("“{}” is inside that page already", note.title));
                }
                said(check_nesting(&[], note, view.note(parent)))?;
                self.may_move(view, note)
            }
            What::Tag { path, add, remove } => {
                if add.iter().chain(remove).all(|tag| tag.trim().is_empty()) {
                    return Err("Name a tag to add or to remove".to_owned());
                }
                if path.starts_with(NEW) {
                    return Ok(());
                }
                self.own(view, plan, path)?;
                self.op_stands(&tag_op(path, add, remove))
            }
            What::Merge { into, from } => {
                said(merge_shape(into, from))?;
                for page in std::iter::once(into).chain(from) {
                    let note = self.movable(view, plan, page)?;
                    if let Some(file) = self.viewed(view, page) {
                        said(plain_page(&file, "merged"))?;
                    }
                    if page != into {
                        self.no_locked_page_links(view, &[note], &[])?;
                    }
                }
                Ok(())
            }
            What::Split {
                path,
                headings,
                level,
            } => {
                let note = self.movable(view, plan, path)?;
                self.op_stands(&split_op(path, headings, *level))?;
                let cuts = said(self.split_sections(path, headings, *level))?;
                let titles: Vec<&str> = cuts.iter().map(|cut| cut.title.as_str()).collect();
                self.no_locked_page_links(view, &[note], &titles)
            }
            What::Trash { path } => self.movable(view, plan, path).map(|_| ()),
            What::Link { path, to, words } => {
                self.own(view, plan, path)?;
                if path == to {
                    return Err("A page cannot link to itself".to_owned());
                }
                if !to.starts_with(NEW) {
                    self.there(view, to)?;
                }
                match words.as_deref().map(str::trim) {
                    Some(w) if w.is_empty() || w.contains(['[', ']', '|', '\n', '\r']) => Err(
                        "The words of a link are some text on one line, without [ ] or |"
                            .to_owned(),
                    ),
                    _ => Ok(()),
                }
            }
            What::FixLink { path, target, to } => {
                self.own(view, plan, path)?;
                if target.trim().is_empty() {
                    return Err("Say which link is broken".to_owned());
                }
                if to.starts_with(NEW) {
                    return Ok(());
                }
                self.there(view, to).map(|_| ())
            }
            What::LiftTasks { path, into, .. } => {
                self.own(view, plan, path)?;
                if path == into {
                    return Err("The tasks are on that page already".to_owned());
                }
                if into.starts_with(NEW) {
                    return Ok(());
                }
                self.own(view, plan, into).map(|_| ())
            }
            What::Layout { path, layout } => {
                if !path.starts_with(NEW) {
                    self.own(view, plan, path)?;
                    if let Some(file) = self.viewed(view, path) {
                        said(plain_layout(&file))?;
                    }
                    self.op_stands(&layout_op(path, layout.as_deref()))?;
                }
                let value = layout.as_deref();
                if value == Some(crate::smart::SMART_LAYOUT) {
                    return Err("A plan does not make a smart page".to_owned());
                }
                said(crate::ops::check_meta_value("layout", value))
            }
        }
    }

    /// Whether the guardrails for agents let `op` through as things are.
    pub(super) fn op_stands(&self, op: &AgentOp) -> Refusal<()> {
        said(self.refusals(op))
    }
}

/// A smart page runs code: its layout is not a plan's to change.
fn plain_layout(note: &NoteFile) -> Result<()> {
    match note.meta.kind.as_str() {
        "page" | "card" | "highlight" => plain_page(note, "laid out by a plan"),
        _ => Ok(()),
    }
}

pub(super) fn tag_op(path: &str, add: &[String], remove: &[String]) -> AgentOp {
    AgentOp::Tags {
        path: path.to_owned(),
        add: add.to_vec(),
        remove: remove.to_vec(),
    }
}

pub(super) fn split_op(path: &str, headings: &[String], level: Option<u8>) -> AgentOp {
    AgentOp::SplitPage {
        path: path.to_owned(),
        headings: headings.to_vec(),
        level,
        blocks: Vec::new(),
        title: None,
        into: None,
    }
}

pub(super) fn layout_op(path: &str, layout: Option<&str>) -> AgentOp {
    AgentOp::SetNoteMeta {
        path: path.to_owned(),
        key: "layout".to_owned(),
        value: layout.map(str::to_owned),
    }
}
