//! A notes page for a PDF: an ordinary page with every passage marked in it,
//! in reading order under the PDF's own chapters, each with its comment and a
//! link back to its spot. Asked again, it adds only what is new.
//!
//! The page is known by two keys in its frontmatter: `highlights_of` is the
//! PDF, and `highlights_taken` the ids of the highlights put on the page so
//! far, so that one whose quotation the person deleted does not come back.
//! Everything else on the page is the person's and stays as it is.

mod body;

pub(super) use body::plain;

use std::collections::HashSet;
use std::fs::File;
use std::io::Read;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::create::make_noted;
use super::sources::{check_source, read_sidecar, stem, unreadable};
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::frontmatter::{
    join, read_map, set_key, set_key_raw, split, still_readable, yaml_flow_scalar, yaml_list,
};
use crate::history::Actor;
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{Kind, NewNote, eol_of};
use crate::rollback::Rollback;
use crate::sources::{Passage, one_line, passages};
use crate::time::Instant;
use crate::vault::Vault;

/// The key that names the PDF a page gathers the highlights of.
pub(crate) const HIGHLIGHTS_OF: &str = "highlights_of";
/// The key with the ids of the highlights the page was given.
const HIGHLIGHTS_TAKEN: &str = "highlights_taken";

/// How much of a page is read to look for its key: more than frontmatter holds
/// but for the longest list of ids, which stands after the key.
const HEAD: u64 = 64 * 1024;

/// A heading of the PDF's outline, in the outline's order: what is marked
/// from its page on goes under it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceChapter {
    pub title: String,
    /// From 1.
    pub page: u32,
    /// How deep it is in the outline; the chapters of a chapter are deeper.
    pub depth: u32,
}

/// The notes page of a PDF and what this asking did to it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceNotes {
    pub note: NoteFile,
    /// How many highlights it gained.
    pub added: usize,
    /// Whether the page was made just now.
    pub created: bool,
    /// The change, for Undo; None when there was nothing new.
    pub commit: Option<String>,
}

/// Whether the page at `path` names `source` as the PDF it gathers. Only the
/// first part of the file is read, unless its frontmatter goes on after that.
fn gathers(vault: &Vault, path: &str, source: &str) -> bool {
    let Ok(file) = vault.path_of(path) else {
        return false;
    };
    let mut head = Vec::new();
    let read = File::open(file).and_then(|file| file.take(HEAD).read_to_end(&mut head));
    if read.is_err() {
        return false;
    }
    let mut text = String::from_utf8_lossy(&head).into_owned();
    if !text.contains(HIGHLIGHTS_OF) {
        return false;
    }
    if head.len() as u64 == HEAD {
        match vault.read(path) {
            Ok(page) => text = page.text,
            Err(_) => return false,
        }
    }
    gathered_pdf(split(&text).prefix).as_deref() == Some(source)
}

/// The PDF a page's frontmatter names, read from its line alone when the rest
/// cannot be read, so that a slip in it does not lead to a second page.
fn gathered_pdf(prefix: &str) -> Option<String> {
    match read_map(prefix) {
        Ok(keys) => Some(keys.get(HIGHLIGHTS_OF)?.as_str()?.trim().to_owned()),
        Err(_) => prefix.lines().find_map(|line| {
            let value = line.strip_prefix(HIGHLIGHTS_OF)?.trim_start();
            let value = value.strip_prefix(':')?.trim();
            Some(value.trim_matches(['"', '\'']).to_owned())
        }),
    }
}

/// The ids of the highlights a page was given, as its frontmatter lists them.
fn taken(prefix: &str) -> Result<Vec<String>> {
    let keys = read_map(prefix).map_err(|why| {
        Error::Invalid(format!(
            "The notes page's frontmatter cannot be read, so nothing was added: {why}"
        ))
    })?;
    let text = |value: &Value| match value {
        Value::String(id) => Some(id.clone()),
        Value::Number(id) => Some(id.to_string()),
        _ => None,
    };
    Ok(match keys.get(HIGHLIGHTS_TAKEN) {
        Some(Value::Array(ids)) => ids.iter().filter_map(text).collect(),
        Some(one) => text(one).into_iter().collect(),
        None => Vec::new(),
    })
}

/// A page's title for the notes on `title`, without what would break a link to it.
fn title_for(title: &str) -> String {
    let plain = one_line(&title.replace(['[', ']', '|', '#'], " "));
    format!("Notes on {plain}")
}

/// What is gathered: a PDF's passages in reading order, and its chapters.
struct Gathering<'a> {
    source: &'a str,
    passages: Vec<Passage>,
    chapters: &'a [SourceChapter],
    now: Instant,
}

impl Gathering<'_> {
    /// The text of `note` with the passages `new` put in, and frontmatter
    /// that knows them beside those `known` before.
    fn text(&self, note: &NoteFile, new: &[&Passage], mut known: Vec<String>) -> Result<String> {
        let parts = split(&note.text);
        let eol = eol_of(&note.text);
        let path = &note.meta.path;
        let body = body::with_passages(parts.body, new, self.chapters, self.source, path, eol);
        known.extend(new.iter().map(|p| p.highlight.id.clone()));
        let pdf = yaml_flow_scalar(self.source);
        let mut prefix = set_key_raw(parts.prefix, HIGHLIGHTS_OF, Some(&pdf), eol);
        let ids = yaml_list(&known);
        prefix = set_key_raw(&prefix, HIGHLIGHTS_TAKEN, Some(&ids), eol);
        prefix = set_key(&prefix, "updated", Some(&self.now.stamp()), eol);
        still_readable(parts.prefix, &prefix)?;
        Ok(join(&prefix, &body, eol))
    }

    /// Adds the passages that the page at `path` does not know yet.
    fn add_new(
        &self,
        vault: &Vault,
        path: &str,
        done: &mut Rollback,
    ) -> Result<Change<SourceNotes>> {
        let page = vault.read(path)?;
        let parts = split(&page.text);
        let mut known = taken(parts.prefix)?;
        let linked: HashSet<&str> = body::linked(parts.body).into_iter().collect();
        // One the person put on the page by hand counts as given from now on.
        for passage in &self.passages {
            let on_page = passage.ids.iter().any(|id| linked.contains(id.as_str()));
            if on_page && !passage.ids.iter().any(|id| known.contains(id)) {
                known.push(passage.highlight.id.clone());
            }
        }
        let given: HashSet<&str> = known.iter().map(String::as_str).collect();
        let new: Vec<&Passage> = self
            .passages
            .iter()
            .filter(|passage| !passage.ids.iter().any(|id| given.contains(id.as_str())))
            .collect();
        let (note, message, paths) = if new.is_empty() {
            (page, String::new(), Vec::new())
        } else {
            let text = self.text(&page, &new, known.clone())?;
            let before = Some(page.text.into_bytes());
            done.write(&vault.path_of(path)?, text.as_bytes(), before)?;
            let note = vault.read(path)?;
            let what = if new.len() == 1 {
                "highlight"
            } else {
                "highlights"
            };
            let message = format!("append: {} {what} to {}", new.len(), note.meta.title);
            (note, message, vec![path.to_owned()])
        };
        Ok(Change {
            message,
            paths,
            value: SourceNotes {
                note,
                added: new.len(),
                created: false,
                commit: None,
            },
        })
    }
}

impl Kasten {
    /// The page that gathers the highlights of `source`, if there is one: of
    /// several (a copy of it was made) the first one made.
    fn notes_page(&self, vault: &Vault, source: &str) -> Result<Option<String>> {
        let mut all = self.index().notes()?;
        all.retain(|n| n.kind != "template" && n.kind != crate::note::AI_ACTION);
        all.sort_by(|a, b| {
            let at = |n: &NoteMeta| (n.created.clone(), n.path.len(), n.path.clone());
            at(a).cmp(&at(b))
        });
        Ok(all
            .into_iter()
            .map(|n| n.path)
            .find(|path| gathers(vault, path, source)))
    }

    /// Gathers the highlights of the PDF at `source` on its notes page, made
    /// on first asking: each passage as a quotation in reading order, under
    /// those `chapters` that hold one, with its comment and a link back.
    /// Asked again, only highlights that the page was never given and does
    /// not link to are added, under their chapter's heading where that is
    /// still there. One commit; none when there was nothing new. `date` is
    /// the person's day, YYYY-MM-DD.
    pub fn source_notes(
        &self,
        actor: &Actor,
        source: &str,
        chapters: &[SourceChapter],
        date: &str,
        now: Instant,
    ) -> Result<SourceNotes> {
        let run = |vault: &Vault| {
            check_source(vault, source)?;
            let sidecar = read_sidecar(vault, source)
                .map_err(|err| Error::Invalid(unreadable(source, &err)))?;
            let title = sidecar
                .as_ref()
                .and_then(|car| car.title())
                .unwrap_or_else(|| stem(source))
                .to_owned();
            let gathering = Gathering {
                source,
                passages: sidecar.map_or_else(Vec::new, |car| passages(&car.highlights())),
                chapters,
                now,
            };
            let mut done = Rollback::default();
            let finished = match self.notes_page(vault, source)? {
                Some(path) => {
                    if actor.is_agent() {
                        self.writable(&path)?;
                    }
                    gathering.add_new(vault, &path, &mut done)
                }
                None if gathering.passages.is_empty() => Err(Error::Invalid(format!(
                    "Nothing is highlighted in “{title}” yet"
                ))),
                None => self.make_notes_page(vault, &gathering, &title, date, &mut done),
            };
            if finished.is_err() {
                done.put_back();
            }
            finished
        };
        let (mut made, commit) =
            self.apply_committing(actor, "source_notes", false, now.millis, &[], run)?;
        made.commit = commit;
        self.remember(&made.note.hash, &made.note.text);
        Ok(made)
    }

    fn make_notes_page(
        &self,
        vault: &Vault,
        gathering: &Gathering,
        title: &str,
        date: &str,
        done: &mut Rollback,
    ) -> Result<Change<SourceNotes>> {
        let new = NewNote {
            kind: Kind::Page,
            title: title_for(title),
            date: date.to_owned(),
            project: None,
            parent: None,
            template: None,
            icon: None,
        };
        let blank = make_noted(vault, &new, gathering.now, done)?;
        let all: Vec<&Passage> = gathering.passages.iter().collect();
        let text = gathering.text(&blank, &all, Vec::new())?;
        let path = blank.meta.path;
        let before = Some(blank.text.into_bytes());
        done.write(&vault.path_of(&path)?, text.as_bytes(), before)?;
        let note = vault.read(&path)?;
        let mut paths = vec![path];
        paths.extend(self.keep_for_new_with(vault, &note.meta, done)?);
        Ok(Change {
            message: format!("create: {}", note.meta.title),
            paths,
            value: SourceNotes {
                note,
                added: all.len(),
                created: true,
                commit: None,
            },
        })
    }
}
