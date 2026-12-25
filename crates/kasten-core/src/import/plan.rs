//! What an import will write, worked out before anything is: the project
//! page, notes, journal days, boards, tag schemas and files, with warnings
//! about what did not come across as it was.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use serde_json::{Map, Value};

use super::again::{Again, Entry};
use super::base64;
pub(crate) use super::names::{
    Names, asset_path, clean_title, last_part, loses_marks, parent_folder, slug_path, unique_titles,
};
use super::warnings::Warnings;
use super::watch::Watch;
use super::{ImportKind, ImportSummary, ImportedBefore};
use crate::error::Result;
use crate::extract::extract;
use crate::frontmatter::split;
use crate::note::content_hash;
use crate::time::Instant;
use crate::vault::Vault;

/// What every importer needs.
pub(crate) struct Context<'a> {
    pub vault: &'a Vault,
    pub kind: ImportKind,
    /// The name of the folder being imported.
    pub name: String,
    /// The project's title, and its folder: `projects/<slug>`.
    pub project: String,
    pub folder: String,
    pub now: Instant,
    /// Whether a note id is in the vault already.
    pub id_taken: &'a dyn Fn(&str) -> bool,
    /// The earlier import of the same folder.
    pub before: Option<Again>,
    pub watch: &'a Watch<'a>,
}

impl Context<'_> {
    /// Where the project's files go: `assets/<slug>`.
    pub fn assets(&self) -> String {
        format!("assets/{}", last_part(&self.folder))
    }
}

/// A note as read from the folder, already in Markdown.
#[derive(Debug, Clone, Default)]
pub(crate) struct Note {
    /// What it is in the source, the same in every import of it.
    pub key: String,
    /// Its place in the page tree with its name last: `Travel/Summer trip`.
    pub place: String,
    /// The folder its links are read from.
    pub folder: String,
    /// The text, frontmatter included.
    pub text: String,
    /// The day it is, for a journal day.
    pub day: Option<String>,
    /// Tags, other names and property values found outside the frontmatter.
    pub tags: Vec<String>,
    pub aliases: Vec<String>,
    pub props: Map<String, Value>,
    /// Milliseconds since the Unix epoch, where the source says.
    pub created: Option<u64>,
    pub updated: Option<u64>,
    /// What tells one state of it from another.
    pub hash: String,
}

impl Note {
    /// The last part of its place.
    pub fn name(&self) -> &str {
        last_part(&self.place)
    }
}

/// Where a file's bytes are.
#[derive(Debug, Clone)]
pub(crate) enum Bytes {
    File(PathBuf),
    /// Base64 between two places of a text file, as Evernote keeps pictures.
    Base64 {
        file: PathBuf,
        start: usize,
        end: usize,
    },
}

impl Bytes {
    pub fn size(&self) -> Result<u64> {
        match self {
            Bytes::File(file) => Ok(fs::metadata(file)?.len()),
            Bytes::Base64 { .. } => Ok(self.read()?.len() as u64),
        }
    }

    pub fn read(&self) -> Result<Vec<u8>> {
        match self {
            Bytes::File(file) => Ok(fs::read(file)?),
            Bytes::Base64 { file, start, end } => {
                let text = base64::between(file, *start, *end)?;
                Ok(base64::decode(&text))
            }
        }
    }
}

/// A file that comes along with the notes.
#[derive(Debug, Clone)]
pub(crate) struct Attachment {
    /// Its path in the source, by which notes link it.
    pub rel: String,
    pub from: Bytes,
}

/// A canvas's text, at its path in the source.
#[derive(Debug, Clone)]
pub(crate) struct Board {
    pub rel: String,
    pub text: String,
}

/// Everything read from a folder of pages.
#[derive(Debug, Default)]
pub(crate) struct Gathered {
    pub notes: Vec<Note>,
    pub boards: Vec<Board>,
    pub files: Vec<Attachment>,
}

impl Gathered {
    /// What is in the folder, each with a hash of what it holds.
    pub fn seen(&self) -> Vec<(String, String)> {
        let notes = self.notes.iter().map(|n| (n.key.clone(), n.hash.clone()));
        let boards = self
            .boards
            .iter()
            .map(|b| (b.rel.clone(), content_hash(&b.text)));
        let files = self.files.iter().map(|f| (f.rel.clone(), String::new()));
        notes.chain(boards).chain(files).collect()
    }
}

/// A text file the import makes, or writes anew.
#[derive(Debug, Clone, Default)]
pub(crate) struct Written {
    pub path: String,
    pub text: String,
    /// What it is in the source, to know it by next time; empty for what
    /// the import adds by itself.
    pub key: String,
    pub hash: String,
    pub id: String,
    pub title: String,
    /// Set when an earlier import wrote it and nobody touched it since: the
    /// hash of what is there now.
    pub over: Option<String>,
}

/// A journal day: made, or added to the day already there.
#[derive(Debug, Clone, Default)]
pub(crate) struct Day {
    pub date: String,
    /// The whole note for a new day; for a day already here, only its body.
    pub text: String,
    pub tags: Vec<String>,
    pub exists: bool,
    /// The notes it is made of, each with its hash.
    pub sources: Vec<(String, String)>,
    /// As `Written::over`: the day is written anew.
    pub over: Option<String>,
}

/// A file copied as it is.
#[derive(Debug, Clone)]
pub(crate) struct Copied {
    pub path: String,
    pub from: Bytes,
    pub key: String,
}

/// A PDF kept in `sources/` with an empty sidecar; `reuse` when the same
/// bytes are there already.
#[derive(Debug, Clone)]
pub(crate) struct Pdf {
    pub path: String,
    pub from: Bytes,
    pub title: String,
    pub key: String,
    pub reuse: bool,
}

#[derive(Debug, Default)]
pub(crate) struct Plan {
    /// The project page (none when it is there already), then every note.
    pub project_page: Option<Written>,
    pub notes: Vec<Written>,
    pub days: Vec<Day>,
    pub boards: Vec<Written>,
    pub tags: Vec<Written>,
    pub copies: Vec<Copied>,
    pub pdfs: Vec<Pdf>,
    pub warnings: Warnings,
    /// The page that lists what changed and what stayed behind.
    pub report: Option<Written>,
    /// What an earlier import of the folder brought.
    pub known: BTreeMap<String, Entry>,
    /// Filled in at the end (`report::finish`).
    pub head: Option<Head>,
}

/// What a finished plan says of itself.
#[derive(Debug, Clone)]
pub(crate) struct Head {
    pub kind: ImportKind,
    /// The name of the folder that comes in.
    pub name: String,
    pub project: String,
    /// `projects/<slug>`.
    pub folder: String,
    pub project_id: String,
    pub day: String,
    pub before: Option<ImportedBefore>,
    /// Where what the import wrote is remembered.
    pub ledger: String,
    pub ledger_there: bool,
}

pub(crate) fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

fn is_picture(path: &str) -> bool {
    let ext = path.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    matches!(
        ext.as_deref(),
        Some("png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "avif" | "heic" | "tiff")
    )
}

impl Plan {
    /// Whether everything in the folder is here already.
    pub fn nothing_new(&self) -> bool {
        self.project_page.is_none()
            && self.notes.is_empty()
            && self.days.is_empty()
            && self.boards.is_empty()
            && self.tags.is_empty()
            && self.copies.is_empty()
            && self.pdfs.iter().all(|p| p.reuse)
    }

    pub fn summary(&self) -> ImportSummary {
        let (kind, project, folder) = match &self.head {
            Some(head) => (head.kind, head.project.clone(), head.folder.as_str()),
            None => (ImportKind::Markdown, String::new(), ""),
        };
        let todos = |text: &str| extract(split(text).body).tasks.len();
        ImportSummary {
            notes: self.notes.len(),
            days: self.days.iter().filter(|d| !d.exists).count(),
            days_appended: self.days.iter().filter(|d| d.exists).count(),
            boards: self.boards.len(),
            files: self.copies.len() + self.pdfs.len(),
            pictures: self.copies.iter().filter(|c| is_picture(&c.path)).count(),
            todos: self.notes.iter().map(|w| todos(&w.text)).sum::<usize>()
                + self.days.iter().map(|d| todos(&d.text)).sum::<usize>(),
            tags: self.tags.len(),
            changes: self.warnings.sentences(true),
            warnings: self.warnings.sentences(false),
            before: self.head.as_ref().and_then(|h| h.before.clone()),
            report_path: self.report.as_ref().map(|r| r.path.clone()),
            ..ImportSummary::of(kind, project, format!("{folder}/_project.md"))
        }
    }

    /// "8 notes, 2 journal days, 1 board, 3 files", leaving out what is none.
    pub fn counts(&self) -> Vec<String> {
        [
            (self.notes.len(), "note", "notes"),
            (self.days.len(), "journal day", "journal days"),
            (self.boards.len(), "board", "boards"),
            (self.copies.len() + self.pdfs.len(), "file", "files"),
            (self.tags.len(), "tag", "tags"),
        ]
        .into_iter()
        .filter(|(n, _, _)| *n > 0)
        .map(|(n, one, many)| plural(n, one, many))
        .collect()
    }

    /// The commit message.
    pub fn message(&self) -> String {
        let counts = self.counts();
        let counts = if counts.is_empty() {
            "nothing".to_owned()
        } else {
            counts.join(", ")
        };
        let (label, project) = self
            .head
            .as_ref()
            .map_or(("", ""), |h| (h.kind.label(), h.project.as_str()));
        format!("import: {label} “{project}” ({counts})")
    }
}

/// Counts as a sentence says them: "8 notes, 1 board and 3 files".
pub(crate) fn in_words(counts: &[String]) -> String {
    match counts {
        [] => "nothing".to_owned(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

/// The project page's body: where it came from and what came.
pub(crate) fn project_body(kind: ImportKind, day: &str, counts: &[String]) -> String {
    format!(
        "Imported from {} on {day}: {}.\n",
        kind.with_article(),
        in_words(counts)
    )
}

/// Files bigger than this stay out of the vault, whose history keeps
/// every version of every file.
pub(crate) const MAX_FILE_BYTES: u64 = 100 * 1024 * 1024;

/// The hash of the vault file at `path`, if it is there.
pub(crate) fn file_hash(vault: &Vault, path: &str) -> Option<String> {
    vault
        .named_file(path)
        .and_then(|file| fs::read_to_string(file).ok())
        .map(|text| content_hash(&text))
}

/// A file's time as frontmatter writes it, or the time now.
pub(crate) fn stamp(modified: Option<u64>, now: Instant) -> String {
    Instant {
        millis: modified.unwrap_or(now.millis),
    }
    .stamp()
}
