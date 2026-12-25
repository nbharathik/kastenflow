//! A project one computer moved to the trash while the other worked in it. An
//! edit wins over a delete, and the edited page alone would be out of sight:
//! the app shows what is in a project by its page. So all that went to the
//! trash with the project comes back with the edit.

use std::collections::{BTreeSet, HashMap};
use std::path::Path;

use git2::{Index, IndexEntry, Oid, Tree};

use super::merging::trashed_from;
use crate::error::Result;
use crate::studio::page_of_folder;

/// The folder name of the project that `path` is in.
fn project_of(path: &str) -> Option<&str> {
    path.strip_prefix("projects/")?
        .split_once('/')
        .map(|(name, _)| name)
}

/// Brings back the projects that `base` has and `index`, the two sides
/// joined, has only in the trash, where either side changed or added a file
/// in the project's folder since.
pub(super) fn untrash_projects(index: &mut Index, base: &Tree<'_>) -> Result<()> {
    let files: HashMap<String, Oid> = index
        .iter()
        .map(|e| (String::from_utf8_lossy(&e.path).into_owned(), e.id))
        .collect();
    let edited: BTreeSet<&str> = files
        .iter()
        .filter_map(|(path, id)| Some((project_of(path)?, path, id)))
        .filter(|(name, ..)| !files.contains_key(&page_of_folder(name)))
        .filter(|(_, path, id)| {
            base.get_path(Path::new(path))
                .map_or(true, |was| was.id() != **id)
        })
        .map(|(name, ..)| name)
        .collect();
    for name in edited {
        let page = page_of_folder(name);
        if base.get_path(Path::new(&page)).is_err() {
            continue;
        }
        // The latest trashing of it: all in that trash folder went together.
        let Some(folder) = files
            .keys()
            .filter(|path| trashed_from(path) == Some(page.as_str()))
            .max()
            .map(|path| &path[..path.len() - page.len()])
        else {
            continue;
        };
        for from in files.keys().filter(|path| path.starts_with(folder)) {
            let to = &from[folder.len()..];
            let Some(entry) = index
                .get_path(Path::new(from), 0)
                .filter(|_| !files.contains_key(to))
            else {
                continue;
            };
            index.remove_path(Path::new(from))?;
            index.add(&IndexEntry {
                flags: u16::try_from(to.len().min(0xfff)).unwrap_or(0xfff),
                path: to.as_bytes().to_vec(),
                ..entry
            })?;
        }
    }
    Ok(())
}
