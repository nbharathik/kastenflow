//! What one computer moved to the trash while the other worked in it: a note,
//! or a whole project. An edit wins over a delete, and the edited page alone
//! would be out of sight: the app shows what is in a project by its page. So
//! all that went to the trash with the project comes back with the edit.

use std::collections::{BTreeSet, HashMap};
use std::path::Path;

use git2::{Index, IndexEntry, Oid, Repository, Tree};

use super::merging::trashed_from;
use crate::error::Result;
use crate::studio::page_of_folder;

/// A note one computer put in the trash while the other edited it: git
/// follows the move into `.trash/` with the edit, and here the note comes back
/// out, edit and all, since an edit wins over a delete. It is the same
/// whichever of the two joins them.
pub(super) fn untrash_edited(
    repo: &Repository,
    index: &mut Index,
    (base, ours, theirs): (&Tree<'_>, &Tree<'_>, &Tree<'_>),
) -> Result<()> {
    out_with_the_edits(repo, index, base, theirs, ours)?;
    out_with_the_edits(repo, index, base, ours, theirs)
}

/// Brings out what `editor` edited since `base` and `trasher` has no more.
fn out_with_the_edits(
    repo: &Repository,
    index: &mut Index,
    base: &Tree<'_>,
    editor: &Tree<'_>,
    trasher: &Tree<'_>,
) -> Result<()> {
    let diff = repo.diff_tree_to_tree(Some(base), Some(editor), None)?;
    let edited: Vec<String> = diff
        .deltas()
        .filter(|d| d.status() == git2::Delta::Modified)
        .filter_map(|d| d.new_file().path())
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .filter(|p| !p.starts_with(".trash/"))
        .collect();
    for path in edited {
        if index.get_path(Path::new(&path), 0).is_some()
            || trasher.get_path(Path::new(&path)).is_ok()
        {
            continue;
        }
        // The latest trashing of this very path: `.trash/<when>/<path>`.
        let trashed = index
            .iter()
            .map(|e| (String::from_utf8_lossy(&e.path).into_owned(), e))
            .filter(|(p, _)| trashed_from(p) == Some(path.as_str()))
            .last();
        if let Some((from, entry)) = trashed {
            index.remove_path(Path::new(&from))?;
            index.add(&IndexEntry {
                flags: u16::try_from(path.len().min(0xfff)).unwrap_or(0xfff),
                path: path.into_bytes(),
                ..entry
            })?;
        }
    }
    Ok(())
}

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
