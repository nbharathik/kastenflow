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

/// Takes `path` out of `index` where git2 reads its backslash as a slash and
/// finds nothing to remove: the list is made anew without it.
fn remove_named(index: &mut Index, path: &str) -> Result<()> {
    let entries: Vec<IndexEntry> = index.iter().collect();
    if entries.iter().all(|entry| entry.path != path.as_bytes()) {
        return Ok(());
    }
    index.clear()?;
    for entry in entries.iter().filter(|e| e.path != path.as_bytes()) {
        index.add(entry)?;
    }
    Ok(())
}

impl History {
    /// The id of the file `tree` holds at `path`, or None when it holds no
    /// file there (a folder or another repository counts as none).
    pub(crate) fn blob_id_at(&self, tree: &str, path: &str) -> Result<Option<String>> {
        let repo = self.repo();
        let mut tree = repo.find_tree(Oid::from_str(tree)?)?;
        // Name by name: asked for as a path, git2 turns a backslash into a
        // slash on Windows, and a name with one would not be found.
        let mut parts = path.split('/').peekable();
        while let Some(part) = parts.next() {
            let Some((kind, id)) = tree.get_name(part).map(|e| (e.kind(), e.id())) else {
                return Ok(None);
            };
            match (kind, parts.peek()) {
                (Some(ObjectType::Blob), None) => return Ok(Some(id.to_string())),
                (Some(ObjectType::Tree), Some(_)) => tree = repo.find_tree(id)?,
                _ => return Ok(None),
            }
        }
        Ok(None)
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
            if !*kept && cfg!(windows) && path.contains('\\') {
                remove_named(&mut index, path)?;
                continue;
            }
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
