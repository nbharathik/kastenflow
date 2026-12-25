//! What an import is asked, and what it answers: the kinds of folder it
//! reads, and what it would write, or wrote, as counts and sentences.

use serde::{Deserialize, Serialize};

/// Where the notes come from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportKind {
    Obsidian,
    Markdown,
    Notion,
    Logseq,
    Roam,
    Evernote,
    Heptabase,
    /// A KastenFlow project bundle.
    Bundle,
}

impl ImportKind {
    /// "Obsidian vault", for messages.
    pub fn label(self) -> &'static str {
        match self {
            ImportKind::Obsidian => "Obsidian vault",
            ImportKind::Markdown => "Markdown folder",
            ImportKind::Notion => "Notion export",
            ImportKind::Logseq => "Logseq graph",
            ImportKind::Roam => "Roam export",
            ImportKind::Evernote => "Evernote export",
            ImportKind::Heptabase => "Heptabase backup",
            ImportKind::Bundle => "KastenFlow bundle",
        }
    }

    /// The project's title when the folder's name will not do.
    pub(super) fn default_project(self) -> &'static str {
        match self {
            ImportKind::Obsidian => "Obsidian",
            ImportKind::Markdown => "Imported notes",
            ImportKind::Notion => "Notion",
            ImportKind::Logseq => "Logseq",
            ImportKind::Roam => "Roam",
            ImportKind::Evernote => "Evernote",
            ImportKind::Heptabase => "Heptabase",
            ImportKind::Bundle => "Bundle",
        }
    }

    /// "an Obsidian vault", in a sentence.
    pub fn with_article(self) -> String {
        let label = self.label();
        let article = if label.starts_with(['A', 'E', 'I', 'O', 'U']) {
            "an"
        } else {
            "a"
        };
        format!("{article} {label}")
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportOptions {
    /// What the folder is; found from its files when not given.
    #[serde(default)]
    pub kind: Option<ImportKind>,
    /// The new project's title; the folder's name when not given.
    #[serde(default)]
    pub project: Option<String>,
    /// What unpacking a zip left out, as it led to another place: named with
    /// what the folder itself leaves out.
    #[serde(skip)]
    pub left_out: Vec<String>,
}

/// What a bundle's import settled because the vault has the same thing already.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportConflictKind {
    /// The project's folder name was taken.
    Project,
    /// Notes whose ids the vault has were given new ones.
    Id,
    /// A picture or file with the same name and other bytes came in under a new name.
    Asset,
    /// A PDF with the same name and other bytes came in under a new name.
    Source,
    /// A tag schema the vault has was kept.
    Tag,
    /// A work whose key the vault has for another work came in under a new key.
    Key,
}

/// One thing a bundle's import settled, in words.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportConflict {
    pub kind: ImportConflictKind,
    /// The thing: a folder, a file, a tag, a key, "3 notes".
    pub what: String,
    /// What the import does about it, in a sentence.
    pub resolution: String,
}

/// The same folder came in before: only what is new comes in now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedBefore {
    /// The day it last came in, `2026-12-24`.
    pub day: String,
    /// Notes, days, boards and files already here, left as they are.
    pub same: usize,
    /// Of the notes, days and boards counted, those written anew: they
    /// changed in the folder, and nobody touched them here.
    pub updated: usize,
}

/// What an import writes, as counts, before or after.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub kind: ImportKind,
    /// The project's title and page: a new one, or the one an earlier
    /// import of the same folder made.
    pub project: String,
    pub project_path: String,
    /// Pages and cards.
    pub notes: usize,
    /// Journal days made, and days already here that get the imported ones added.
    pub days: usize,
    pub days_appended: usize,
    pub boards: usize,
    /// Attachments and PDFs.
    pub files: usize,
    /// How many of the files are pictures.
    #[serde(default)]
    pub pictures: usize,
    /// To-dos in the notes and days.
    #[serde(default)]
    pub todos: usize,
    /// Tag schemas, from Notion databases.
    pub tags: usize,
    /// What reads differently here, though nothing of it is lost, in sentences.
    #[serde(default)]
    pub changes: Vec<String>,
    /// What did not come across as it was, in sentences.
    pub warnings: Vec<String>,
    /// What a bundle's import settled because the vault had the same thing already.
    #[serde(default)]
    pub conflicts: Vec<ImportConflict>,
    /// Set when this folder came in before.
    #[serde(default)]
    pub before: Option<ImportedBefore>,
    /// The page that lists all changes and warnings in full, if there are any.
    #[serde(default)]
    pub report_path: Option<String>,
}

impl ImportSummary {
    /// A summary that counts nothing yet.
    pub(crate) fn of(kind: ImportKind, project: String, project_path: String) -> ImportSummary {
        ImportSummary {
            kind,
            project,
            project_path,
            notes: 0,
            days: 0,
            days_appended: 0,
            boards: 0,
            files: 0,
            pictures: 0,
            todos: 0,
            tags: 0,
            changes: Vec::new(),
            warnings: Vec::new(),
            conflicts: Vec::new(),
            before: None,
            report_path: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    pub summary: ImportSummary,
    /// The import's commit, for undoing it; none in a vault without history,
    /// or when there was nothing new to bring in.
    pub commit: Option<String>,
}
