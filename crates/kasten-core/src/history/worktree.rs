//! What Get latest needs from history to write the vault's folder itself:
//! which blob a tree holds at a path, the id a file's bytes would have,
//! whether the folder's file system ignores case, and git's index brought
//! in step with the files written.

use std::collections::HashSet;
use std::path::Path;

use git2::{Delta, Index, IndexEntry, IndexTime, ObjectType, Oid, Repository};

use super::{History, local_only, locks::Writing};
use crate::error::Result;

/// The blob id git gives `bytes`.
pub(crate) fn blob_id(bytes: &[u8]) -> Result<String> {
    Ok(Oid::hash_object(ObjectType::Blob, bytes)?.to_string())
}

impl History {
    /// The id of the file `tree` holds at `path`, or None when it holds no
    /// file there (a folder or another repository counts as none).
    pub(crate) fn blob_id_at(&self, tree: &str, path: &str) -> Result<Option<String>> {
        let repo = self.repo();
        let tree = repo.find_tree(Oid::from_str(tree)?)?;
        let Ok(entry) = tree.get_path(Path::new(path)) else {
            return Ok(None);
        };
        Ok((entry.kind() == Some(ObjectType::Blob)).then(|| entry.id().to_string()))
    }

    /// Whether the vault's file system takes `a.md` and `A.md` for one
    /// file, as git found when the repository was made.
    pub(crate) fn ignores_case(&self) -> bool {
        let repo = self.repo();
        repo.config()
            .ok()
            .and_then(|config| config.get_bool("core.ignorecase").ok())
            .unwrap_or(cfg!(any(windows, target_os = "macos")))
    }

    /// Brings git's index in step with files Get latest wrote or removed:
    /// each path with `true` is taken as it is on disk, and each with
    /// `false` leaves the index, whatever a file of another case holds. What
    /// `tree` holds that the folder cannot (a name this system does not have,
    /// a repository of its own) is kept as the tree has it, or the next
    /// commit would remove it for the other computers.
    pub(crate) fn index_paths(&self, tree: &str, paths: &[(String, bool)]) -> Result<()> {
        self.clear_stale_locks();
        let _writing = Writing::start(&self.root);
        let repo = self.repo();
        let mut index = Self::fresh_index(&repo)?;
        for (path, kept) in paths.iter().filter(|(p, _)| !local_only(p)) {
            let rel = Path::new(path);
            if *kept {
                index.add_path(rel)?;
            } else if index.get_path(rel, 0).is_some() {
                index.remove_path(rel)?;
            }
        }
        for entry in Self::only_in(&repo, tree, &index, paths)? {
            index.add(&entry)?;
        }
        index.write()?;
        Ok(())
    }

    /// The entries of `tree` that `index` lacks or has otherwise, but for `paths`.
    fn only_in(
        repo: &Repository,
        tree: &str,
        index: &Index,
        paths: &[(String, bool)],
    ) -> Result<Vec<IndexEntry>> {
        let tree = repo.find_tree(Oid::from_str(tree)?)?;
        let written: HashSet<&[u8]> = paths.iter().map(|(path, _)| path.as_bytes()).collect();
        Ok(repo
            .diff_tree_to_index(Some(&tree), Some(index), None)?
            .deltas()
            .filter(|delta| matches!(delta.status(), Delta::Deleted | Delta::Modified))
            .filter_map(|delta| {
                let file = delta.old_file();
                let path = file.path_bytes()?.to_vec();
                let kept =
                    !written.contains(&path[..]) && !local_only(&String::from_utf8_lossy(&path));
                kept.then(|| IndexEntry {
                    ctime: IndexTime::new(0, 0),
                    mtime: IndexTime::new(0, 0),
                    dev: 0,
                    ino: 0,
                    mode: file.mode().into(),
                    uid: 0,
                    gid: 0,
                    file_size: 0,
                    id: file.id(),
                    flags: u16::try_from(path.len().min(0xfff)).unwrap_or(0xfff),
                    flags_extended: 0,
                    path,
                })
            })
            .collect())
    }
}
