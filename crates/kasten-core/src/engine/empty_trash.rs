//! Emptying the trash, which only a person can do, in a vault that keeps
//! history. Everything waiting is committed first; then each file in the
//! trash whose bytes are exactly what history holds leaves the folder, in
//! one commit that `undo_commit` takes back. A file history does not hold
//! as it is stays, so does one another program has open, and a link is never
//! followed. The page that a file which stays belongs to stays with it: the
//! trash lists pages, so without it nobody would see the file or could put it
//! back where it was.

use std::collections::HashSet;
use std::fs;
use std::path::Path;

use serde::Serialize;

use super::{Change, Kasten};
use crate::companions;
use crate::deck::SCRIPTS_SUFFIX;
use crate::error::{Error, Result};
use crate::history::{Actor, History};
use crate::in_use::Patience;
use crate::time::Instant;

/// What emptying the trash did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Emptied {
    /// How many files left the trash.
    pub removed: usize,
    /// Files left in the trash: history does not hold them as they are, so
    /// removing them would lose them, or another program has them open. The
    /// pages that stay with them are not named.
    pub kept: Vec<String>,
    /// The commit, which undo takes back.
    pub commit: Option<String>,
}

/// Every file under `dir`, vault-relative, without following links; the
/// links themselves go to `skipped`.
fn files(dir: &Path, rel: &str, found: &mut Vec<String>, skipped: &mut Vec<String>) -> Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = format!("{rel}/{}", entry.file_name().to_string_lossy());
        let kind = fs::symlink_metadata(entry.path())?.file_type();
        if kind.is_symlink() {
            skipped.push(path);
        } else if kind.is_dir() {
            files(&entry.path(), &path, found, skipped)?;
        } else if kind.is_file() {
            found.push(path);
        }
    }
    Ok(())
}

/// What a system leaves in a folder by itself: nobody misses it, so it keeps no
/// page in the trash.
const LEFT_BY_SYSTEMS: [&str; 3] = [".DS_Store", "Thumbs.db", "desktop.ini"];

/// The pages that the file at `path`, `.trash/<time>/<path>`, belongs to: the
/// one whose comments, code or scripts it is, and that of its project.
fn owners(path: &str) -> Vec<String> {
    let mut out = Vec::new();
    out.extend(companions::note_of(path));
    out.extend(companions::page_of_member(path));
    if let Some((deck, _)) = path.split_once(&format!("{SCRIPTS_SUFFIX}/")) {
        out.push(format!("{deck}.deck"));
    }
    let mut parts = path.splitn(5, '/');
    if let (Some(trash), Some(when), Some("projects"), Some(name), Some(_)) = (
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
    ) {
        out.push(format!("{trash}/{when}/projects/{name}/_project.md"));
    }
    out.retain(|owner| owner != path);
    out
}

/// `found` with the pages other files belong to at the end, the projects' own
/// last: whether they go depends on what became of those files.
fn owners_last(found: Vec<String>) -> Vec<String> {
    let owning: HashSet<String> = found.iter().flat_map(|path| owners(path)).collect();
    let mut out = found;
    out.sort_by_key(|path| match owning.contains(path) {
        false => 0,
        true if !path.ends_with("/_project.md") => 1,
        true => 2,
    });
    out
}

/// Removes the folders under `dir` left empty, deepest first; `dir` stays.
fn prune(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if fs::symlink_metadata(&path).is_ok_and(|m| m.is_dir()) {
            prune(&path);
            // remove_dir removes only an empty folder.
            let _ = fs::remove_dir(&path);
        }
    }
}

impl Kasten {
    /// Empties the trash. Only a person can, and only where history keeps
    /// what goes, so undo brings it all back.
    pub fn empty_trash(&self, actor: &Actor, now: Instant) -> Result<Emptied> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Only you can empty the trash; an agent can't".into(),
            ));
        }
        let history: &History = self.history.get().ok_or_else(|| {
            Error::Invalid(
                "This vault keeps no history, so emptying the trash would lose its files for good. Start history first".into(),
            )
        })?;
        // Everything waiting goes into history first, the trash included.
        self.commit_edits()?;
        self.commit_external()?;
        let (mut emptied, commit) =
            self.apply_committing(actor, "empty_trash", false, now.millis, &[], |vault| {
                let trash = vault.root().join(".trash");
                let (mut found, mut kept) = (Vec::new(), Vec::new());
                if trash.is_dir() {
                    files(&trash, ".trash", &mut found, &mut kept)?;
                }
                let mut removed = Vec::new();
                let mut patience = Patience::for_many();
                // The pages that stay for the sake of a file that does.
                let mut needed = HashSet::new();
                for path in owners_last(found) {
                    if needed.contains(&path) {
                        continue;
                    }
                    let file = vault.root().join(&path);
                    // History holds these very bytes; undo writes them back.
                    let held = history.blob_at("HEAD", &path)?;
                    if held.is_some()
                        && held == fs::read(&file).ok()
                        && patience.remove_file(&file).is_ok()
                    {
                        removed.push(path);
                    } else {
                        if !LEFT_BY_SYSTEMS.iter().any(|name| path.ends_with(name)) {
                            needed.extend(owners(&path));
                        }
                        kept.push(path);
                    }
                }
                prune(&trash);
                Ok(Change {
                    message: format!("trash: emptied {}", removed.len()),
                    value: Emptied {
                        removed: removed.len(),
                        kept,
                        commit: None,
                    },
                    paths: removed,
                })
            })?;
        emptied.commit = commit;
        Ok(emptied)
    }
}
