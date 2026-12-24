//! A Notion export read into its pages and databases. Notion names each
//! `Title <32 hex digits>` and keeps a page's sub-pages in a folder of the
//! same name beside it.

use std::collections::{HashMap, HashSet, VecDeque};

use super::csv;
use super::folder::attachment;
use super::load::Loaded;
use super::notion_db::{self, Column};
use super::plan::{Attachment, clean_title};
use super::walk::{SourceFile, notion_id};
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::note::content_hash;
use crate::slug::slugify;

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Role {
    Page,
    Database(usize),
    /// A database's row: the database, and the row in its CSV.
    Row(usize, usize),
}

/// A page as the export has it, or one for a database or a row without one.
#[derive(Debug)]
pub(crate) struct Page {
    pub file: Option<SourceFile>,
    pub text: String,
    pub notion: Option<String>,
    /// The folder the page is in, and the one its sub-pages are in.
    pub folder: String,
    pub children: String,
    pub wanted: String,
    pub role: Role,
    /// What it is in the export, the same each time, and a hash of what it holds.
    pub key: String,
    pub hash: String,
}

#[derive(Debug)]
pub(crate) struct Database {
    pub title: String,
    pub tag: String,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub columns: Vec<Column>,
    /// Where its row pages are.
    pub dir: String,
}

#[derive(Debug, Default)]
pub(crate) struct Export {
    pub pages: Vec<Page>,
    pub databases: Vec<Database>,
    pub files: Vec<Attachment>,
}

impl Export {
    /// What is in the export, each with a hash of what it holds.
    pub fn seen(&self) -> Vec<(String, String)> {
        let pages = self.pages.iter().map(|p| (p.key.clone(), p.hash.clone()));
        let files = self.files.iter().map(|f| (f.rel.clone(), String::new()));
        pages.chain(files).collect()
    }

    /// A page's title as the export writes it.
    pub fn title_of(&self, page: &Page) -> Option<String> {
        match page.role {
            Role::Database(_) => None,
            Role::Row(d, r) => self.databases[d].rows[r].first().cloned(),
            Role::Page => {
                let stem = page.file.as_ref().map(SourceFile::stem)?;
                Some(heading(&page.text).unwrap_or_else(|| bare(stem).to_owned()))
            }
        }
    }
}

/// A file's name without Notion's id: `Trip abroad <id>` → `Trip abroad`.
fn bare(stem: &str) -> &str {
    let stem = stem.strip_suffix("_all").unwrap_or(stem);
    match notion_id(stem) {
        Some(_) => stem.rsplit_once(' ').map_or(stem, |(name, _)| name),
        None => stem,
    }
}

/// The first `# heading`, which Notion writes as the page's title.
fn heading(text: &str) -> Option<String> {
    let first = split(text).body.lines().find(|l| !l.trim().is_empty())?;
    first.strip_prefix("# ").map(|t| t.trim().to_owned())
}

fn join(folder: &str, name: &str) -> String {
    if folder.is_empty() {
        name.to_owned()
    } else {
        format!("{folder}/{name}")
    }
}

pub(crate) fn read(loaded: Vec<Loaded>) -> Result<Export> {
    let mut out = Export::default();
    if loaded.iter().all(|l| l.text.is_none()) && loaded.iter().any(|l| l.file.ext() == "html") {
        return Err(Error::Invalid(
            "This is Notion's HTML export. In Notion, export again with “Markdown & CSV”, and import that"
                .to_owned(),
        ));
    }
    let alls: HashSet<String> = loaded
        .iter()
        .filter(|l| l.file.stem().ends_with("_all"))
        .map(|l| l.file.rel.clone())
        .collect();
    let folders: HashSet<String> = loaded
        .iter()
        .filter(|l| l.file.ext() == "md")
        .map(|l| l.file.folder().to_owned())
        .collect();
    for Loaded { file, text } in loaded {
        let Some(text) = text else {
            out.files.push(attachment(&file));
            continue;
        };
        let stem = file.stem().strip_suffix("_all").unwrap_or(file.stem());
        let notion = notion_id(stem).map(str::to_lowercase);
        let key = notion.clone().unwrap_or_else(|| file.rel.clone());
        let folder = file.folder().to_owned();
        let dir = join(&folder, stem);
        if file.ext() != "csv" {
            let wanted = heading(&text).unwrap_or_else(|| bare(stem).to_owned());
            out.pages.push(Page {
                notion,
                folder,
                children: dir,
                wanted: clean_title(&wanted),
                hash: content_hash(&text),
                key,
                file: Some(file),
                text,
                role: Role::Page,
            });
            continue;
        }
        // A table somebody attached to a page is a file like any other.
        if notion.is_none() && !folders.contains(&dir) {
            out.files.push(attachment(&file));
            continue;
        }
        // `X_all.csv` holds every row; `X.csv` only the view's.
        let all = format!("{}_all.csv", file.rel.trim_end_matches(".csv"));
        if !file.stem().ends_with("_all") && alls.contains(&all) {
            continue;
        }
        let mut rows = csv::rows(&text);
        if rows.is_empty() {
            continue;
        }
        let headers = rows.remove(0);
        let title = clean_title(bare(stem));
        out.pages.push(Page {
            file: None,
            text: String::new(),
            notion,
            folder,
            children: dir.clone(),
            wanted: title.clone(),
            role: Role::Database(out.databases.len()),
            key,
            // Its page lists the rows by name; what they hold is on their own.
            hash: content_hash(
                &rows
                    .iter()
                    .filter_map(|r| r.first().map(String::as_str))
                    .collect::<Vec<_>>()
                    .join("\n"),
            ),
        });
        out.databases.push(Database {
            tag: slugify(&title),
            columns: notion_db::columns(&headers, &rows),
            title,
            headers,
            rows,
            dir,
        });
    }
    rows_as_pages(&mut out);
    Ok(out)
}

/// Each database row a page: its Markdown if the export has one (matched
/// by title, in order), else a page of its own.
fn rows_as_pages(export: &mut Export) {
    let mut named: HashMap<(String, String), VecDeque<usize>> = HashMap::new();
    for (i, page) in export.pages.iter().enumerate() {
        if page.role == Role::Page {
            named
                .entry((page.folder.clone(), page.wanted.to_lowercase()))
                .or_default()
                .push_back(i);
        }
    }
    for (d, db) in export.databases.iter().enumerate() {
        let mut keys: HashSet<String> = HashSet::new();
        for (r, row) in db.rows.iter().enumerate() {
            let name = clean_title(row.first().map_or("", |n| n.trim()));
            let values = row.join("\u{1f}");
            let found = named
                .get_mut(&(db.dir.clone(), name.to_lowercase()))
                .and_then(VecDeque::pop_front);
            if let Some(i) = found {
                let page = &mut export.pages[i];
                page.role = Role::Row(d, r);
                page.hash = content_hash(&format!("{}{values}", page.text));
                continue;
            }
            let key = (1..)
                .map(|n| match n {
                    1 => format!("{}: {name}", db.dir),
                    n => format!("{}: {name} ({n})", db.dir),
                })
                .find(|key| keys.insert(key.clone()))
                .unwrap_or_default();
            export.pages.push(Page {
                file: None,
                text: String::new(),
                notion: None,
                folder: db.dir.clone(),
                children: String::new(),
                wanted: name,
                role: Role::Row(d, r),
                key,
                hash: content_hash(&values),
            });
        }
    }
}
