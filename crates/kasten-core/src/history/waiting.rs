//! What the next entry has to take in: every file that differs from the
//! newest one, by its own path. Git stops at a folder that is a repository of
//! its own (a project somebody cloned into the vault) and would keep only a
//! pointer to it, so the files in such a folder are looked up here.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use git2::{Index, ObjectType, Oid, Repository, StatusOptions};

use super::adding::{GITLINK, SUBMODULE};
use super::locks::Writing;
use super::{History, cannot_be_here, local_only};
use crate::error::Result;

/// The files below the folder `dir` (empty for the vault's own), as far as
/// the ignore lists let them in, whether or not it is a repository.
fn files_below(repo: &Repository, root: &Path, dir: &str, out: &mut BTreeSet<String>) {
    // One that cannot be read is told by the walks of the vault.
    let Ok(entries) = fs::read_dir(root.join(dir)) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if name.eq_ignore_ascii_case(".git") {
            continue;
        }
        let path = if dir.is_empty() {
            name
        } else {
            format!("{dir}/{name}")
        };
        let folder = entry.file_type().is_ok_and(|kind| kind.is_dir());
        let asked = if folder {
            format!("{path}/")
        } else {
            path.clone()
        };
        if repo.is_path_ignored(&asked).unwrap_or(false) {
            continue;
        }
        if folder {
            files_below(repo, root, &path, out);
        } else {
            out.insert(path);
        }
    }
}

/// The folders git's list has as repositories of their own, by path.
fn repositories_in(index: &Index) -> Vec<String> {
    index
        .iter()
        .filter(|entry| entry.mode == GITLINK)
        .filter_map(|entry| String::from_utf8(entry.path).ok())
        .collect()
}

/// The folders `.gitmodules` names: somebody chose to keep these as
/// repositories of their own, so they stay that way.
fn chosen_ones(repo: &Repository, root: &Path) -> Vec<String> {
    if !root.join(".gitmodules").is_file() {
        return Vec::new();
    }
    repo.submodules().map_or_else(
        |_| Vec::new(),
        |found| {
            found
                .iter()
                .map(|m| m.path().to_string_lossy().replace('\\', "/"))
                .collect()
        },
    )
}

/// What git itself finds changed; a folder's path ends in a slash. With
/// `remember`, git's list takes in the times of the files it had to read and
/// found the same.
fn told_by_git(
    repo: &Repository,
    remember: bool,
) -> std::result::Result<(Vec<String>, Vec<String>), git2::Error> {
    let mut options = StatusOptions::new();
    options
        .include_untracked(true)
        .recurse_untracked_dirs(true)
        .include_ignored(false)
        .update_index(remember);
    let (mut paths, mut unnamed) = (Vec::new(), Vec::new());
    for entry in repo.statuses(Some(&mut options))?.iter() {
        match entry.path() {
            Ok(path) => paths.push(path.to_owned()),
            Err(_) => {
                unnamed.push(String::from_utf8_lossy(entry.path_bytes()).into_owned());
            }
        }
    }
    Ok((paths, unnamed))
}

/// The same without git's help, for when it gives up: it does so for every
/// file when it cannot read one. A file counts as changed when it cannot be
/// read, too, so that it is tried and told.
fn by_hand(repo: &Repository, root: &Path, index: &Index) -> Vec<String> {
    let mut there = BTreeSet::new();
    files_below(repo, root, "", &mut there);
    let mut out = Vec::new();
    for entry in index.iter() {
        let Ok(path) = String::from_utf8(entry.path) else {
            continue;
        };
        if entry.mode == GITLINK {
            continue;
        }
        let same = there.remove(&path)
            && fs::read(root.join(&path)).is_ok_and(|bytes| {
                Oid::hash_object(ObjectType::Blob, &bytes).is_ok_and(|id| id == entry.id)
            });
        if !same {
            out.push(path);
        }
    }
    out.extend(there);
    out
}

impl History {
    /// Paths that differ from the last commit, ignored files aside.
    pub fn dirty(&self) -> Result<Vec<String>> {
        self.differing(false)
    }

    /// `dirty` for the holder of the vault's write lock. In a vault that was
    /// copied or put back from a backup, every file has another time than
    /// git's list says, and git reads the whole vault at each look until that
    /// list is written with the new ones.
    pub(crate) fn dirty_and_remember(&self) -> Result<Vec<String>> {
        self.clear_stale_locks();
        let _writing = Writing::start(&self.root);
        self.differing(true)
    }

    fn differing(&self, remember: bool) -> Result<Vec<String>> {
        let repo = self.repo();
        let index = Self::fresh_index(&repo)?;
        let mut out = BTreeSet::new();
        // Another program can hold the list: then it is only read.
        let told = super::heal::folders_read(&repo).and_then(|()| {
            let told = told_by_git(&repo, remember).or_else(|err| {
                if remember {
                    told_by_git(&repo, false)
                } else {
                    Err(err)
                }
            });
            Ok(told?)
        });
        let (told, unnamed) = match told {
            Ok(told) => told,
            Err(_) => {
                self.note_unread_folders(&repo);
                (by_hand(&repo, &self.root, &index), Vec::new())
            }
        };
        for path in unnamed {
            self.note_left_out(&path, Some("its name is not Unicode text".to_owned()));
        }
        let pointers = repositories_in(&index);
        let chosen = if pointers.is_empty() {
            Vec::new()
        } else {
            chosen_ones(&repo, &self.root)
        };
        for path in told {
            match path.strip_suffix('/') {
                Some(folder) => files_below(&repo, &self.root, folder, &mut out),
                None if chosen.contains(&path) => {}
                None => {
                    out.insert(path);
                }
            }
        }
        for folder in pointers {
            if chosen.contains(&folder) {
                self.note_left_out(&folder, Some(SUBMODULE.to_owned()));
            } else {
                files_below(&repo, &self.root, &folder, &mut out);
            }
        }
        Ok(out
            .into_iter()
            .filter(|p| !local_only(p) && !cannot_be_here(p))
            .collect())
    }
}
