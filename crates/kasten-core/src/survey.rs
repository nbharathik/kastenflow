//! What a folder holds, read before anyone opens it (the app's vault
//! chooser): a Kasten vault, with its name and format; another app's vault
//! (Obsidian keeps `.obsidian/`, Logseq `logseq/config.edn`); or Markdown notes in folders. It reads
//! names and the config only, and writes nothing.

use std::fs;
use std::path::Path;

use serde::Serialize;

use crate::config::{CONFIG_PATH, Config, FORMAT};
use crate::error::{Error, Result};
use crate::note_name::is_note;
use crate::vault::private;

/// Notes counted before the count stops (`more` says there were more).
const MAX_NOTES: usize = 20_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Survey {
    /// Kasten's own vault: its name and format.
    pub kasten: Option<SurveyedVault>,
    /// An Obsidian vault.
    pub obsidian: bool,
    /// A Logseq graph.
    pub logseq: bool,
    /// Markdown files, up to `MAX_NOTES`, hidden folders aside.
    pub notes: usize,
    pub more: bool,
    /// The top-level folders that hold notes, by name.
    pub folders: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SurveyedVault {
    pub name: String,
    pub format: u32,
    /// This Kasten reads the format (it is not from a newer one).
    pub readable: bool,
}

/// Surveys `root`; an error when it is not a folder.
pub fn survey(root: impl AsRef<Path>) -> Result<Survey> {
    let root = root.as_ref();
    if !root.is_dir() {
        return Err(Error::Invalid(format!("No folder at {}", root.display())));
    }
    let kasten = root.join(CONFIG_PATH).is_file().then(|| {
        // One that does not read still names its format, as opening it finds.
        let config = Config::load(root).unwrap_or_else(|_| Config {
            name: root
                .file_name()
                .map_or_else(String::new, |name| name.to_string_lossy().into_owned()),
            format: Config::named_format(root).unwrap_or(FORMAT),
            ..Config::default()
        });
        SurveyedVault {
            name: config.name,
            readable: config.format <= FORMAT,
            format: config.format,
        }
    });
    let mut found = Survey {
        kasten,
        obsidian: root.join(".obsidian").is_dir(),
        logseq: is_logseq(root),
        notes: 0,
        more: false,
        folders: Vec::new(),
    };
    let mut entries: Vec<_> = fs::read_dir(root)?.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let name = entry.file_name().to_string_lossy().into_owned();
        if private(&name) {
            continue;
        }
        match entry.file_type() {
            Ok(kind) if kind.is_dir() => {
                let before = found.notes;
                count(&entry.path(), &mut found);
                if found.notes > before {
                    found.folders.push(name);
                }
            }
            Ok(kind)
                if kind.is_file() && is_note(&name) && !crate::guard::files::is_guide(&name) =>
            {
                add(&mut found);
            }
            _ => {}
        }
    }
    Ok(found)
}

/// Whether `dir` is a Logseq graph: it keeps its settings in `logseq/`.
pub fn is_logseq(dir: &Path) -> bool {
    dir.join("logseq/config.edn").is_file()
}

fn add(found: &mut Survey) {
    if found.notes < MAX_NOTES {
        found.notes += 1;
    } else {
        found.more = true;
    }
}

/// Counts the notes under `dir`, as the vault would list them: links and the
/// folders it never looks into aside.
fn count(dir: &Path, found: &mut Survey) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if found.more {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if private(&name) {
            continue;
        }
        match entry.file_type() {
            Ok(kind) if kind.is_dir() => count(&entry.path(), found),
            Ok(kind) if kind.is_file() && is_note(&name) => add(found),
            _ => {}
        }
    }
}
