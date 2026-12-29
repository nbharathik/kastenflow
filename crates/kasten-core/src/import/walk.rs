//! The folder being imported (or one export file): checked against the
//! vault, listed without its hidden files (Obsidian's `.obsidian/` and
//! `.trash/`, `.git/`, and any other, which is named), and told apart: a Heptabase backup, a Notion, Roam or
//! Evernote export, a Logseq graph, an Obsidian vault or plain Markdown.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use super::ImportKind;
use super::compose::composed;
use crate::error::{Error, Result};

/// One file in the folder.
#[derive(Debug, Clone, Default)]
pub(crate) struct SourceFile {
    /// Its path in the folder, with forward slashes.
    pub rel: String,
    pub abs: PathBuf,
    pub size: u64,
    /// Last changed, in milliseconds since the Unix epoch.
    pub modified: Option<u64>,
}

impl SourceFile {
    /// The name without its folder or extension.
    pub fn stem(&self) -> &str {
        stem_of(&self.rel)
    }

    /// The extension, lowercase; empty without one.
    pub fn ext(&self) -> String {
        let name = self.rel.rsplit('/').next().unwrap_or(&self.rel);
        name.rsplit_once('.')
            .map(|(_, ext)| ext.to_lowercase())
            .unwrap_or_default()
    }

    /// The folder it is in, `""` at the top.
    pub fn folder(&self) -> &str {
        self.rel.rsplit_once('/').map_or("", |(dir, _)| dir)
    }
}

/// A path's last name, without its extension.
pub(crate) fn stem_of(rel: &str) -> &str {
    let name = rel.rsplit('/').next().unwrap_or(rel);
    name.rsplit_once('.').map_or(name, |(stem, _)| stem)
}

/// What the person named, checked.
#[derive(Debug)]
pub(crate) struct Source {
    /// The folder the files are in.
    pub root: PathBuf,
    /// The one file to import, when a file was named.
    pub file: Option<PathBuf>,
    /// The path as it was given.
    pub named: PathBuf,
}

impl Source {
    /// Every file to import, sorted by path.
    pub fn files(&self) -> Result<Found> {
        let Some(file) = &self.file else {
            return walk(&self.root);
        };
        let name = file
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        Ok(Found {
            files: vec![source_file(name, file.clone(), &fs::metadata(file)?)],
            skipped: Vec::new(),
        })
    }

    /// The folder's name, or the file's without its extension.
    pub fn name(&self) -> String {
        match &self.file {
            Some(file) => file.file_stem(),
            None => self.root.file_name(),
        }
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
    }
}

/// The folder or export file to import; a folder is refused when it is this
/// vault, in it or holds it.
pub(crate) fn check_source(vault: &Path, source: &Path) -> Result<Source> {
    let missing = || Error::Invalid(format!("No folder at {}", source.display()));
    let found = fs::canonicalize(source).map_err(|_| missing())?;
    let vault = fs::canonicalize(vault)?;
    let named = source.to_owned();
    if found.is_file() {
        let ext = found
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase());
        return match ext.as_deref() {
            Some("enex" | "json" | "md" | "markdown" | "html" | "htm" | "txt")
                if !found.starts_with(&vault) =>
            {
                Ok(Source {
                    root: found.parent().unwrap_or(Path::new("/")).to_owned(),
                    file: Some(found),
                    named,
                })
            }
            Some("zip" | "bear2bk") => Err(Error::Invalid(format!(
                "{} is a zip file; unzip it first and import the folder",
                source.display()
            ))),
            _ => Err(Error::Invalid(format!(
                "{} is not a folder or an export KastenFlow can read",
                source.display()
            ))),
        };
    }
    if !found.is_dir() {
        return Err(missing());
    }
    let root = found;
    if root == vault {
        return Err(Error::Invalid(
            "That folder is this vault; pick a folder of notes outside it".to_owned(),
        ));
    }
    if root.starts_with(&vault) {
        return Err(Error::Invalid(
            "That folder is inside this vault; pick a folder of notes outside it".to_owned(),
        ));
    }
    if vault.starts_with(&root) {
        return Err(Error::Invalid(
            "That folder holds this vault; pick the folder of the notes themselves".to_owned(),
        ));
    }
    Ok(Source {
        root,
        file: None,
        named,
    })
}

fn source_file(rel: String, abs: PathBuf, meta: &fs::Metadata) -> SourceFile {
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64);
    SourceFile {
        rel: composed(&rel).into_owned(),
        abs,
        size: meta.len(),
        modified,
    }
}

/// The files of a folder, and what in it is not read.
#[derive(Debug, Default)]
pub(crate) struct Found {
    pub files: Vec<SourceFile>,
    /// Each path that is left out, with whether it is a link to another place.
    pub skipped: Vec<(bool, String)>,
}

/// What programs and computers keep beside notes: nothing to tell about it.
const USUAL: [&str; 22] = [
    ".obsidian",
    ".trash",
    ".git",
    ".gitignore",
    ".gitattributes",
    ".gitkeep",
    ".github",
    ".vscode",
    ".idea",
    ".ds_store",
    ".localized",
    ".logseq",
    ".stfolder",
    ".stversions",
    ".stignore",
    ".smart-env",
    ".unpacked",
    ".spotlight-v100",
    ".fseventsd",
    ".trashes",
    ".temporaryitems",
    ".documentrevisions-v100",
];

fn usual(name: &str) -> bool {
    let name = name.to_lowercase();
    // `._name` holds what a Mac keeps of a file on a drive of another kind.
    USUAL.contains(&name.as_str()) || name.starts_with("._") || name.starts_with(".trash-")
}

/// Every file under `root`, sorted by path. Hidden files and folders, those of
/// `node_modules`, and links to other places are named, not followed.
pub(crate) fn walk(root: &Path) -> Result<Found> {
    let mut out = Found::default();
    walk_dir(root, "", &mut out)?;
    out.files.sort_by(|a, b| a.rel.cmp(&b.rel));
    out.skipped.sort();
    Ok(out)
}

fn walk_dir(dir: &Path, prefix: &str, out: &mut Found) -> Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let kind = entry.file_type()?;
        let rel = if prefix.is_empty() {
            name.clone()
        } else {
            format!("{prefix}/{name}")
        };
        let hidden = name.starts_with('.') || name == "node_modules";
        if hidden || kind.is_symlink() {
            if !usual(&name) {
                out.skipped.push((kind.is_symlink(), rel));
            }
            continue;
        }
        if kind.is_dir() {
            walk_dir(&entry.path(), &rel, out)?;
        } else if kind.is_file() {
            out.files
                .push(source_file(rel, entry.path(), &entry.metadata()?));
        }
    }
    Ok(())
}

/// A Notion export names every page and database `Title <32 hex digits>`.
pub(crate) fn notion_id(stem: &str) -> Option<&str> {
    let (_, id) = stem.rsplit_once(' ')?;
    let id = id.strip_suffix("_all").unwrap_or(id);
    (id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit())).then_some(id)
}

/// What the folder is, from its files.
pub(crate) fn detect(root: &Path, files: &[SourceFile]) -> ImportKind {
    let heptabase = root.join("All-Data.json").is_file()
        || (root.join("card.json").is_file() && root.join("whiteboard.json").is_file());
    if heptabase {
        return ImportKind::Heptabase;
    }
    let notion = files
        .iter()
        .any(|f| matches!(f.ext().as_str(), "md" | "csv") && notion_id(f.stem()).is_some());
    if notion {
        return ImportKind::Notion;
    }
    if root.join(".obsidian").is_dir() {
        return ImportKind::Obsidian;
    }
    let days = files
        .iter()
        .any(|f| f.rel.starts_with("journals/") && f.ext() == "md");
    if root.join("logseq/config.edn").is_file() || (days && root.join("pages").is_dir()) {
        return ImportKind::Logseq;
    }
    if files.iter().any(|f| f.ext() == "enex") {
        return ImportKind::Evernote;
    }
    let notes = files
        .iter()
        .any(|f| matches!(f.ext().as_str(), "md" | "markdown"));
    if !notes
        && files
            .iter()
            .any(|f| f.ext() == "json" && looks_like_roam(&f.abs))
    {
        return ImportKind::Roam;
    }
    ImportKind::Markdown
}

/// Roam's export is a list of pages, each with a title and its blocks.
fn looks_like_roam(file: &Path) -> bool {
    let mut start = Vec::new();
    let read = fs::File::open(file).and_then(|f| f.take(64 * 1024).read_to_end(&mut start));
    let start = String::from_utf8_lossy(&start);
    let start = start.trim_start_matches('\u{feff}').trim_start();
    read.is_ok()
        && start.starts_with('[')
        && start.contains("\"title\"")
        && ["\"children\"", "\"edit-time\"", "\"uid\""]
            .iter()
            .any(|key| start.contains(key))
}
