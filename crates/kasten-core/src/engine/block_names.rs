//! Giving a block of a page a name (`^name`), so that a link can go to it, and
//! the check that the names links go to are still there.

use std::collections::HashMap;

use serde::Serialize;

use super::{Change, Kasten, Problem};
use crate::error::{Error, Result};
use crate::extract::{fence_after, without_code_spans};
use crate::frontmatter::split;
use crate::history::Actor;
use crate::links::{Directory, Place, Resolution, parts};
use crate::note::NoteFile;
use crate::ops;
use crate::pages::{has_name, named};
use crate::time::Instant;

/// A block's name, and the page as it is now.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedBlock {
    pub name: String,
    pub note: NoteFile,
}

/// The links to a named block in `body`, as written: outside code.
fn block_links(body: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut fence = None;
    for line in body.lines() {
        let (after, marker) = fence_after(fence, line);
        fence = after;
        if marker || fence.is_some() || !line.contains("#^") {
            continue;
        }
        let line = without_code_spans(line);
        for piece in line.split("[[").skip(1) {
            let Some((inner, _)) = piece.split_once("]]") else {
                continue;
            };
            let named = parts(inner).heading.is_some_and(|h| h.starts_with('^'));
            if named && !out.iter().any(|seen| seen == inner) {
                out.push(inner.to_owned());
            }
        }
    }
    out
}

impl Kasten {
    /// Names the block that `line` (from 0, of the page's body) is in, unless
    /// it has a name, and answers the name. Refused, with nothing written, when
    /// the page is not as it was at `base`, or is locked.
    pub fn name_block(
        &self,
        actor: &Actor,
        path: &str,
        base: &str,
        line: usize,
        now: Instant,
    ) -> Result<NamedBlock> {
        let done = self.apply(actor, "name_block", false, now.millis, |vault| {
            super::base_hash::require(vault, path, Some(base))?;
            let current = vault.read(path)?;
            let (body, name) = named(split(&current.text).body, line, crate::id::random_80)?;
            if body == split(&current.text).body {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: NamedBlock {
                        name,
                        note: current,
                    },
                });
            }
            if current.meta.locked {
                return Err(Error::Invalid(format!(
                    "“{}” is locked. Unlock it to link to one of its blocks",
                    current.meta.title
                )));
            }
            let note = ops::save_body(vault, path, &body, &current.hash, now)?
                .note()
                .clone();
            Ok(Change {
                message: format!("name a block: {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: NamedBlock { name, note },
            })
        })?;
        self.remember(&done.note.hash, &done.note.text);
        Ok(done)
    }

    /// The links to a block (`[[Page#^name]]`) whose page is there and has no
    /// block of that name, for `verify`. A page that is missing is told by the
    /// check of links to pages.
    pub fn block_link_problems(&self) -> Result<Vec<Problem>> {
        let notes = self.index().notes()?;
        let directory = Directory::new(&notes);
        let mut bodies: HashMap<String, String> = HashMap::new();
        let mut out = Vec::new();
        for from in &notes {
            if crate::vault::in_templates(&from.path) {
                continue;
            }
            let Ok(text) = crate::note_text::read(&self.vault.root().join(&from.path)) else {
                continue;
            };
            if !text.contains("#^") {
                continue;
            }
            for link in block_links(split(&text).body) {
                let link_parts = parts(&link);
                let to = if link_parts.target.is_empty() {
                    from
                } else if let Resolution::Note(note) =
                    directory.resolve(link_parts.target, Place::of(from))
                {
                    note
                } else {
                    continue;
                };
                let body = bodies.entry(to.path.clone()).or_insert_with(|| {
                    crate::note_text::read(&self.vault.root().join(&to.path))
                        .map(|text| split(&text).body.to_owned())
                        .unwrap_or_default()
                });
                if !has_name(body, link_parts.heading.unwrap_or_default()) {
                    out.push(Problem {
                        kind: "unresolved-link".to_owned(),
                        path: Some(from.path.clone()),
                        detail: format!("[[{link}]] points to no block of “{}”", to.title),
                    });
                }
            }
        }
        Ok(out)
    }
}
