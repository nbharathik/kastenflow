//! What agents may do with merging and splitting pages: what is refused in
//! every mode, what the limits count, what the agent is told and what a
//! reviewer reads. The ops themselves are in reshape.rs.

use std::collections::HashSet;

use serde_json::{Value, json};

use super::Kasten;
use super::boards::project_of;
use super::execute::note_ref;
use super::merge_along::highlights_left;
use super::move_blocks::{MoveTo, MoveWhat};
use super::reshape::is_smart;
use crate::agent::AgentOp;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::moving::subtree;
use crate::note::{NoteFile, NoteMeta};
use crate::pages::BlockRef;
use crate::time::Instant;

fn bad(message: String) -> Error {
    Error::Invalid(message)
}

/// Refuses a note whose text is not a page's own: a project's overview, a
/// journal day, a chat, a template, a page that runs code.
pub(super) fn plain_page(note: &NoteFile, doing: &str) -> Result<()> {
    let title = &note.meta.title;
    if !matches!(note.meta.kind.as_str(), "page" | "card" | "highlight") {
        return Err(bad(format!(
            "“{title}” is a {} note, and only pages and cards can be {doing}",
            note.meta.kind
        )));
    }
    if is_smart(note) {
        return Err(bad(format!(
            "“{title}” is a smart page, which cannot be {doing}"
        )));
    }
    Ok(())
}

/// Refuses to merge what is more than its text: a project's overview, a
/// journal day, a smart page, a page that holds others.
pub(super) fn merge_kinds(
    notes: &[NoteMeta],
    target: &NoteFile,
    sources: &[NoteFile],
) -> Result<()> {
    if is_smart(target) {
        return Err(Error::Invalid(format!(
            "“{}” is a smart page, which cannot be merged",
            target.meta.title
        )));
    }
    for source in sources {
        plain_page(source, "merged")?;
        if subtree(notes, &source.meta).len() > 1 {
            return Err(Error::Invalid(format!(
                "“{}” has sub-pages. Move them out of it first, then merge it",
                source.meta.title
            )));
        }
    }
    Ok(())
}

/// Refuses a merge of nothing, of a page into itself, or of too many pages.
pub(super) fn merge_shape(into: &str, from: &[String]) -> Result<()> {
    const MOST: usize = 20;
    let bad = |message: String| Err(Error::Invalid(message));
    if from.is_empty() {
        return bad("Name at least one page to merge into this one".to_owned());
    }
    if from.len() > MOST {
        return bad(format!("One merge takes at most {MOST} pages"));
    }
    if from.iter().any(|path| path == into) {
        return bad("A page cannot be merged into itself".to_owned());
    }
    let mut seen = HashSet::new();
    match from.iter().find(|path| !seen.insert(path.as_str())) {
        Some(twice) => bad(format!("{twice} is named twice")),
        None => Ok(()),
    }
}

/// The move of a split that names blocks: the page, the blocks and where they
/// go. None for a split at headings.
fn move_of(op: &AgentOp) -> Result<Option<(&str, &[BlockRef], MoveTo)>> {
    let AgentOp::SplitPage {
        path,
        headings,
        level,
        blocks,
        title,
        into,
    } = op
    else {
        return Ok(None);
    };
    if blocks.is_empty() {
        if title.is_some() || into.is_some() {
            return Err(bad(
                "title and into say where blocks go: name the blocks too".to_owned(),
            ));
        }
        return Ok(None);
    }
    if !headings.is_empty() || level.is_some() {
        return Err(bad(
            "Split a page at its headings or move blocks out of it, not both".to_owned(),
        ));
    }
    let to = match (title, into) {
        (Some(title), None) if !title.trim().is_empty() => MoveTo::New {
            title: title.clone(),
        },
        (None, Some(path)) => MoveTo::Page { path: path.clone() },
        _ => {
            return Err(bad(
                "Say where the blocks go: the title of a new page, or into, a page there is"
                    .to_owned(),
            ));
        }
    };
    Ok(Some((path, blocks, to)))
}

impl Kasten {
    /// What a move of blocks is refused for: a page of another kind, a locked
    /// one on either side, blocks that changed since they were read.
    fn move_refusals(&self, path: &str, blocks: &[BlockRef], to: &MoveTo) -> Result<()> {
        let note = self.vault.read(path)?;
        let title = &note.meta.title;
        plain_page(&note, "split")?;
        match to {
            MoveTo::New { title } => self.no_locked_links_to_namesake(title)?,
            MoveTo::Page { path: into } => {
                if into == path {
                    return Err(bad(format!("The blocks are on “{title}” already")));
                }
                self.writable(into)?;
                plain_page(&self.vault.read(into)?, "added to this way")?;
            }
        }
        self.blocks_there(path, blocks)?;
        self.no_locked_links(title, path, "move its blocks")
    }

    /// Refusals no mode or trust lifts. The page an op names (the one merged
    /// into, the one split) has been checked for a lock already.
    pub(super) fn reshape_refusals(&self, op: &AgentOp) -> Result<()> {
        if let Some((path, blocks, to)) = move_of(op)? {
            return self.move_refusals(path, blocks, &to);
        }
        match op {
            AgentOp::MergeNotes { into, from } => {
                merge_shape(into, from)?;
                plain_page(&self.vault.read(into)?, "merged")?;
                let notes = self.index().notes()?;
                for path in from {
                    self.writable(path)?;
                    let note = self.vault.read(path)?;
                    plain_page(&note, "merged")?;
                    let title = &note.meta.title;
                    if subtree(&notes, &note.meta).len() > 1 {
                        return Err(bad(format!(
                            "“{title}” has sub-pages. Move them with set_parent first, then merge it"
                        )));
                    }
                    self.no_locked_links(title, path, "merge it")?;
                    self.no_locked_cards(path, "merge it into another page")?;
                }
                Ok(())
            }
            AgentOp::SplitPage {
                path,
                headings,
                level,
                ..
            } => {
                let note = self.vault.read(path)?;
                plain_page(&note, "split")?;
                if note.meta.kind != "page" {
                    return Err(bad(format!(
                        "“{}” is a {}, and only a page has sub-pages",
                        note.meta.title, note.meta.kind
                    )));
                }
                for cut in self.split_sections(path, headings, *level)? {
                    self.no_locked_links_to_namesake(&cut.title)?;
                }
                self.no_locked_links(&note.meta.title, path, "split it")
            }
            _ => Ok(()),
        }
    }

    /// The projects of the pages that are merged, whose modes hold too.
    pub(super) fn reshape_projects(op: &AgentOp) -> Vec<Option<String>> {
        match op {
            AgentOp::MergeNotes { from, .. } => from.iter().map(|p| project_of(p)).collect(),
            _ => Vec::new(),
        }
    }

    /// The notes these ops change that exist now, and how many they make.
    pub(super) fn reshape_touches(&self, op: &AgentOp) -> Result<(Vec<String>, usize)> {
        if let Some((path, _, to)) = move_of(op)? {
            return Ok(match to {
                MoveTo::New { .. } => (vec![path.to_owned()], 1),
                MoveTo::Page { path: into } => (vec![path.to_owned(), into], 0),
            });
        }
        Ok(match op {
            AgentOp::MergeNotes { into, from } => {
                let mut paths = from.clone();
                paths.push(into.clone());
                (paths, 0)
            }
            AgentOp::SplitPage {
                path,
                headings,
                level,
                ..
            } => (
                vec![path.clone()],
                self.split_sections(path, headings, *level)?.len(),
            ),
            _ => (vec![], 0),
        })
    }

    pub(super) fn reshape_execute(
        &self,
        actor: &Actor,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Value> {
        if let Some((path, blocks, to)) = move_of(op)? {
            let what = MoveWhat::Blocks(blocks.to_vec());
            let moved = self.move_blocks(actor, path, None, &what, &to, now)?;
            return Ok(json!({
                "note": note_ref(&moved.note),
                "pages": [{ "path": moved.page.path, "title": moved.page.title }],
                "relinked": moved.relinked,
            }));
        }
        Ok(match op {
            AgentOp::MergeNotes { into, from } => {
                let left = self.properties_left(from)?;
                let highlights = from
                    .iter()
                    .map(|path| highlights_left(&self.vault, path))
                    .sum::<Result<usize>>()?;
                let merged = self.merge_notes(actor, into, from, now)?;
                let mut told = json!({
                    "note": note_ref(&merged.note),
                    "trashed": merged.trashed,
                    "relinked": merged.relinked,
                });
                for (key, count) in [
                    ("comments_moved", merged.comments),
                    // They stay with the merged page, in the trash.
                    ("highlights_not_moved", highlights),
                ] {
                    if count > 0 {
                        told[key] = json!(count);
                    }
                }
                if !merged.warnings.is_empty() {
                    told["warnings"] = json!(merged.warnings);
                }
                if !left.is_empty() {
                    told["properties_not_moved"] = Value::Array(left);
                }
                told
            }
            AgentOp::SplitPage {
                path,
                headings,
                level,
                ..
            } => {
                let done = self.split_page(actor, path, headings, *level, now)?;
                let pages: Vec<Value> = done
                    .pages
                    .iter()
                    .map(|p| json!({ "path": p.path, "title": p.title }))
                    .collect();
                json!({
                    "note": note_ref(&done.note),
                    "pages": pages,
                    "relinked": done.relinked,
                })
            }
            other => return Err(bad(format!("{} is not one of these ops", other.name()))),
        })
    }

    /// The properties of the merged pages, which stay with them in the trash.
    fn properties_left(&self, from: &[String]) -> Result<Vec<Value>> {
        let mut out = Vec::new();
        for path in from {
            let meta = self.vault.read(path)?.meta;
            if meta
                .props
                .as_object()
                .is_some_and(|props| !props.is_empty())
            {
                out.push(json!({ "title": meta.title, "properties": meta.props }));
            }
        }
        Ok(out)
    }

    /// What a reviewer reads; `title` is the title of the page the op names.
    pub(super) fn reshape_words(&self, op: &AgentOp, title: &str) -> String {
        let named = |path: &String| {
            self.vault
                .read(path)
                .map_or_else(|_| path.clone(), |note| format!("“{}”", note.meta.title))
        };
        if let Ok(Some((_, blocks, to))) = move_of(op) {
            let (what, place) = match blocks.len() {
                1 => ("a block".to_owned(), "its"),
                n => (format!("{n} blocks"), "their"),
            };
            return match to {
                MoveTo::New { title: new } => {
                    format!(
                        "Move {what} of “{title}” to a new page “{new}”, with a link in {place} place"
                    )
                }
                MoveTo::Page { path } => format!(
                    "Move {what} of “{title}” to the end of {}, with a link in {place} place",
                    named(&path)
                ),
            };
        }
        match op {
            AgentOp::MergeNotes { from, .. } => format!(
                "Put {} at the end of “{title}”, move the links to it along, and move what was merged to the trash",
                from.iter().map(named).collect::<Vec<_>>().join(", ")
            ),
            AgentOp::SplitPage {
                path,
                headings,
                level,
                ..
            } => {
                let names = self
                    .split_sections(path, headings, *level)
                    .map(|cuts| {
                        cuts.iter()
                            .map(|c| format!("“{}”", c.title))
                            .collect::<Vec<_>>()
                            .join(", ")
                    })
                    .unwrap_or_default();
                format!("Make sub-pages of “{title}” from its sections: {names}")
            }
            _ => String::new(),
        }
    }
}
