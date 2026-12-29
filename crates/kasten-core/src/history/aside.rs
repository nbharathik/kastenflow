//! Setting a damaged `.git` aside: moved to another name in the vault, never
//! deleted, so that a new history can start in its place and what the old one
//! still holds can be looked for later.

use std::fs;
use std::path::Path;

use crate::error::{Error, Result};
use crate::time::Instant;

/// How every name of a history set aside starts. It starts with a dot, so
/// nothing that lists the vault looks into it, and the files of this computer
/// (`local_only`) take it in, so it never goes into the new history.
pub(super) const ASIDE: &str = ".git-damaged-";

/// The name of the newest history set aside, if there is one.
pub(super) fn newest(root: &Path) -> Option<String> {
    fs::read_dir(root)
        .ok()?
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.starts_with(ASIDE))
        .max()
}

/// The entries this computer's history had, the newest first: of the one in
/// use, then of the ones set aside. Git notes them in a log.
pub(super) fn entries(root: &Path) -> Vec<String> {
    let mut folders: Vec<String> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.starts_with(ASIDE))
        .collect();
    folders.sort_unstable_by(|a, b| b.cmp(a));
    folders.insert(0, ".git".to_owned());
    folders
        .iter()
        .filter(|name| fs::symlink_metadata(root.join(name)).is_ok_and(|meta| meta.is_dir()))
        .flat_map(|name| {
            let logs = root.join(name).join("logs");
            let mut ids = super::mend::logged_in(&logs.join("HEAD"));
            if ids.is_empty() {
                ids = super::mend::logged_in(&logs.join("refs/heads/main"));
            }
            ids.into_iter().rev().map(|id| id.to_string())
        })
        .collect()
}

/// Moves whatever is at `.git` (a folder, a file or a link) to a free name
/// and returns that name, or None when nothing is there. One step on every
/// system, so it is done or it is not.
pub(super) fn set_aside(root: &Path, now: Instant) -> Result<Option<String>> {
    let git = root.join(".git");
    if fs::symlink_metadata(&git).is_err() {
        return Ok(None);
    }
    let stamp = now.compact();
    for number in 1..100 {
        let name = match number {
            1 => format!("{ASIDE}{stamp}"),
            n => format!("{ASIDE}{stamp}-{n}"),
        };
        let to = root.join(&name);
        if fs::symlink_metadata(&to).is_ok() {
            continue;
        }
        crate::in_use::rename_folder(&git, &to)?;
        return Ok(Some(name));
    }
    Err(Error::Invalid(
        "The damaged history could not be set aside: every name for it is taken".into(),
    ))
}

/// Puts a history that was set aside back, when what was to take its place
/// could not.
pub(super) fn put_back(root: &Path, name: &str) {
    let git = root.join(".git");
    if fs::symlink_metadata(&git).is_err() {
        let _ = crate::in_use::rename_folder(&root.join(name), &git);
    }
}
