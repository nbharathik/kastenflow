//! A Notion export read into its pages and databases. Notion names each
//! `Title <32 hex digits>` and keeps a page's sub-pages in a folder of the
//! same name beside it.

use std::collections::{HashMap, HashSet};

use super::csv;
use super::folder::attachment;
use super::load::Loaded;
use super::markdown::{Link, percent_decode, rewrite_links};
use super::notion_db::{self, Column};
use super::notion_links::Titles;
use super::notion_rows::rows_as_pages;
use super::plan::{Attachment, clean_title, last_part};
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
    /// The tag as it was before its title was read whole.
    pub short_tag: String,
    /// What the view it was exported from showed (`X.csv` beside
    /// `X_all.csv`): the names of its columns, then the titles of its rows.
    pub view: Option<Vec<Vec<String>>>,
}

#[derive(Debug, Default)]
pub(crate) struct Export {
    pub pages: Vec<Page>,
    pub databases: Vec<Database>,
    pub files: Vec<Attachment>,
    /// The names of each database's rows.
    pub titles: Vec<Titles>,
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
    let mut views: HashMap<String, Vec<Vec<String>>> = HashMap::new();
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
            let hash = content_hash(&text);
            let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
            let wanted = heading(&text).unwrap_or_else(|| bare(stem).to_owned());
            out.pages.push(Page {
                notion,
                folder,
                children: dir,
                wanted: clean_title(&wanted),
                hash,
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
            let mut rows = csv::rows(&text);
            for row in rows.iter_mut().skip(1) {
                row.truncate(1);
            }
            views.insert(dir, rows);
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
            tag: String::new(),
            short_tag: slugify(&title),
            columns: Vec::new(),
            view: None,
            title,
            headers,
            rows,
            dir,
        });
    }
    whole_titles(&mut out);
    tags(&mut out);
    rows_as_pages(&mut out.pages, &mut out.databases);
    let name = |row: &Vec<String>| row.first().cloned().unwrap_or_default();
    out.titles = out
        .databases
        .iter()
        .map(|db| {
            let names: Vec<String> = db.rows.iter().map(name).collect();
            Titles::of(names.iter().map(String::as_str))
        })
        .collect();
    for db in &mut out.databases {
        db.columns = notion_db::columns(&db.headers, &db.rows, &out.titles);
        db.view = views.remove(&db.dir);
    }
    Ok(out)
}

/// A database is named by its file, where Notion cuts a long title and leaves
/// out some marks. A page that links to it has the title whole.
fn whole_titles(export: &mut Export) {
    let letters = |text: &str| -> String {
        let letters = text.chars().filter(|c| c.is_alphanumeric());
        letters.flat_map(char::to_lowercase).collect()
    };
    let mut linked: HashMap<String, String> = HashMap::new();
    for page in export.pages.iter().filter(|p| p.text.contains(".csv)")) {
        rewrite_links(&page.text, |link| {
            if let Link::Markdown {
                text, destination, ..
            } = link
                && let Some(stem) = last_part(&percent_decode(destination)).strip_suffix(".csv")
                && let Some(id) = notion_id(stem)
            {
                linked.insert(id.to_lowercase(), clean_title(text));
            }
            None
        });
    }
    for page in &mut export.pages {
        if let (Role::Database(d), Some(id)) = (page.role, &page.notion)
            && let Some(title) = linked.remove(id)
            && letters(&title).starts_with(&letters(&page.wanted))
            && !letters(&page.wanted).is_empty()
        {
            page.wanted.clone_from(&title);
            export.databases[d].title = title;
        }
    }
}

/// Tags the app gives a meaning of its own.
const TAKEN: [&str; 3] = ["task", "skill", "capture"];

/// Each database its own tag: those with one title are told apart by the page
/// they are on, then by a number.
fn tags(export: &mut Export) {
    let mut taken: HashSet<String> = TAKEN.iter().map(|&t| t.to_owned()).collect();
    // One nearer the top has the plain name.
    let mut order: Vec<&mut Database> = export.databases.iter_mut().collect();
    order.sort_by_key(|db| db.dir.matches('/').count());
    for db in order {
        let folder = last_part(super::plan::parent_folder(&db.dir));
        let base = slugify(&db.title);
        let with_page = slugify(&format!("{} {}", db.title, bare(folder)));
        let numbered = (2..).map(|n| format!("{base}-{n}"));
        db.tag = [base.clone(), with_page]
            .into_iter()
            .chain(numbered)
            .find(|tag| taken.insert(tag.clone()))
            .unwrap_or_default();
    }
}
