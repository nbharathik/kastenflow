//! An import the app or the computer stopped in. Before its first file an
//! import notes all it is about to write (`.kasten/cache/import.json`, never
//! committed), and takes the note away when it is done. A note that is still
//! there when the vault opens, or when the next import starts, is of one that
//! was cut short: what it wrote is taken back, but only what is still as it
//! was written, and the person is told.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
use slides_assets::sha256_hex;

use super::plan::plural;
use crate::atomic::{sweep_now, write_atomic};
use crate::error::Result;
use crate::history::History;
use crate::in_use::Patience;
use crate::vault::Vault;

const NOTE: &str = ".kasten/cache/import.json";

/// What tells a file as it was written from one somebody changed since.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Mark {
    Hash(String),
    /// For a copied file, whose bytes are not read beforehand.
    Size(u64),
}

impl Mark {
    pub fn of(bytes: &[u8]) -> Mark {
        Mark::Hash(sha256_hex(bytes))
    }

    fn fits(&self, file: &Path) -> bool {
        match self {
            Mark::Hash(hash) => fs::read(file).is_ok_and(|bytes| sha256_hex(&bytes) == *hash),
            Mark::Size(size) => fs::metadata(file).is_ok_and(|meta| meta.len() == *size),
        }
    }
}

/// One file the import writes, in order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct Coming {
    pub path: String,
    pub mark: Mark,
    /// What it holds before, when it is there already.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct Note {
    format: u32,
    /// The project's title.
    project: String,
    files: Vec<Coming>,
    /// The folders it makes for them.
    folders: Vec<String>,
}

/// Notes what an import into `project` is about to write.
pub(crate) fn begin(vault: &Vault, project: &str, files: Vec<Coming>) -> Result<()> {
    let mut folders = BTreeSet::new();
    for file in &files {
        let mut at = file.path.as_str();
        while let Some((folder, _)) = at.rsplit_once('/') {
            if folders.contains(folder) || vault.root().join(folder).exists() {
                break;
            }
            folders.insert(folder.to_owned());
            at = folder;
        }
    }
    let note = Note {
        format: 1,
        project: project.to_owned(),
        files,
        folders: folders.into_iter().collect(),
    };
    let text = serde_json::to_vec(&note).unwrap_or_default();
    Ok(write_atomic(&vault.root().join(NOTE), &text)?)
}

/// The import is done, or was taken back.
pub(crate) fn end(vault: &Vault) {
    let _ = Patience::for_one().remove_file(&vault.root().join(NOTE));
}

pub(crate) fn is_noted(vault: &Vault) -> bool {
    vault.root().join(NOTE).is_file()
}

/// Whether the import got to its end: its last file is in history, or in
/// place where there is no history.
fn finished(vault: &Vault, history: Option<&History>, note: &Note) -> bool {
    let Some(last) = note.files.last() else {
        return true;
    };
    match history {
        Some(history) => history
            .blob_at("HEAD", &last.path)
            .ok()
            .flatten()
            .is_some_and(|bytes| Mark::of(&bytes) == last.mark),
        None => vault
            .named_file(&last.path)
            .is_some_and(|file| last.mark.fits(&file)),
    }
}

/// What was taken back: the paths, and what to tell the person.
#[derive(Debug, Default)]
pub(crate) struct TakenBack {
    pub paths: Vec<String>,
    pub told: Option<String>,
}

/// Takes back an import that was cut short, if there is a note of one. The
/// caller holds the vault's write lock.
pub(crate) fn take_back(vault: &Vault, history: Option<&History>) -> TakenBack {
    let read = fs::read(vault.root().join(NOTE)).ok();
    let note = read.and_then(|bytes| serde_json::from_slice::<Note>(&bytes).ok());
    let mut out = TakenBack::default();
    if let Some(note) = note.filter(|n| n.format == 1 && !finished(vault, history, n)) {
        let mut patience = Patience::for_many();
        let mut kept = 0;
        for coming in note.files.iter().rev() {
            // The note is only a file: nothing outside the vault is touched, whatever it says.
            let Ok(file) = vault.tracked_file(&coming.path) else {
                continue;
            };
            if !file.is_file() {
                continue;
            }
            let back = coming.mark.fits(&file)
                && match &coming.before {
                    Some(before) => write_atomic(&file, before.as_bytes()).is_ok(),
                    None => patience.remove_file(&file).is_ok(),
                };
            if back {
                out.paths.push(coming.path.clone());
            } else if coming.before.as_ref().map(|b| Mark::of(b.as_bytes()))
                != fs::read(&file).ok().map(|now| Mark::of(&now))
            {
                kept += 1;
            }
        }
        // The innermost first; one that holds something stays.
        for folder in note.folders.iter().rev() {
            if let Ok(dir) = vault.tracked_file(folder) {
                sweep_now(&dir);
                let _ = patience.remove_dir(&dir);
            }
        }
        out.told = (!out.paths.is_empty()).then(|| words(&note.project, kept));
    }
    end(vault);
    out
}

fn words(project: &str, kept: usize) -> String {
    let kept = match kept {
        0 => String::new(),
        n => format!(
            " {} changed since and stayed.",
            plural(n, "file was", "files were")
        ),
    };
    format!(
        "The import of “{project}” was cut short, so what it had written was taken back.{kept} Import it again to bring everything in."
    )
}
