//! Joining two lines of history, as Get latest does when both computers
//! changed the vault. What git joins cleanly stays as it joined it; every
//! clash is settled so that nothing either side wrote is lost:
//!
//! - text is merged line by line, a note's frontmatter key by key
//!   (`merge_note`);
//! - a phone's capture both computers took in stands once (`twice`);
//! - an edit wins over a delete;
//! - a file whose name is a folder on the other computer stands beside it
//!   under a free name (`collide`);
//! - when both changed the same lines, or a file can't be merged, this
//!   computer's version stays and the other's is kept beside it as a copy,
//!   a note's with a title and id of its own;
//! - settings and tag schemas that clash stay as they are here, and the
//!   other computer's go under `.kasten/conflicts/`.

mod collide;

use std::collections::BTreeSet;
use std::path::Path;

use git2::{DiffOptions, IndexEntry, IndexTime, ObjectType, Oid, Repository, Tree};

use super::{Actor, History, full_message, in_git_folder, locks::Writing, signature};
use crate::error::{Error, Result};
use crate::frontmatter::{Front, join, set_key, split, yaml_ok};
use crate::merge_note::{breaks, marks::is_marks, merge_text};
use crate::ops::eol_of;
use collide::{beside, folders_of};

/// How one clashing path is settled.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Settled {
    /// These bytes at the path, or nothing there.
    Keep(Option<Vec<u8>>),
    /// Ours at the path, and theirs beside it at `copy`.
    Copy {
        ours: Vec<u8>,
        copy: String,
        theirs: Vec<u8>,
    },
    /// Ours at the path, and theirs set aside at `aside`.
    Aside {
        ours: Vec<u8>,
        aside: String,
        theirs: Vec<u8>,
    },
}

/// What joining two lines of history made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Joined {
    pub tree: String,
    /// Copies of the other computer's versions kept beside this one's.
    pub copies: Vec<String>,
    /// The other computer's settings and schemas set aside.
    pub set_aside: Vec<String>,
}

/// Files kept as they are here when they clash, with the other version
/// set aside: the vault's settings, and tag schemas.
fn set_aside(path: &str) -> bool {
    path.starts_with(".kasten/") || (path.starts_with("tags/") && path.ends_with(".yaml"))
}

/// `path` with ` (<label>)` before its extension, numbered past any taken.
fn copy_path(path: &str, label: &str, taken: &dyn Fn(&str) -> bool) -> String {
    let name_at = path.rfind('/').map_or(0, |i| i + 1);
    let (stem, ext) = match path[name_at..].rfind('.') {
        Some(dot) if dot > 0 => path.split_at(name_at + dot),
        _ => (path, ""),
    };
    let stem = crate::save::fitting(stem, label.len() + ext.len());
    let mut copy = format!("{stem} ({label}){ext}");
    let mut n = 2;
    while taken(&copy) {
        copy = format!("{stem} ({label} {n}){ext}");
        n += 1;
    }
    copy
}

/// A note from the other computer, as a copy with a title and id of its own.
fn relabel_note(text: &[u8], label: &str, id: &str) -> Vec<u8> {
    let Ok(text) = std::str::from_utf8(text) else {
        return text.to_vec();
    };
    let parts = split(text);
    if parts.prefix.is_empty() || !yaml_ok(parts.prefix) {
        return text.as_bytes().to_vec();
    }
    let eol = eol_of(text);
    let front = Front::read(parts.prefix);
    let mut prefix = parts.prefix.to_owned();
    if let Some(title) = Front::text(&front.title) {
        prefix = set_key(&prefix, "title", Some(&format!("{title} ({label})")), eol);
    }
    if front.id.is_some() {
        prefix = set_key(&prefix, "id", Some(id), eol);
    }
    join(&prefix, parts.body, eol).into_bytes()
}

/// Settles one path both sides changed.
pub(crate) fn settle(
    path: &str,
    base: Option<&[u8]>,
    ours: Option<&[u8]>,
    theirs: Option<&[u8]>,
    label: &str,
    taken: &dyn Fn(&str) -> bool,
    new_id: &mut dyn FnMut() -> String,
) -> Settled {
    let (ours, theirs) = match (ours, theirs) {
        (None, None) => return Settled::Keep(None),
        // An edit wins over a delete.
        (Some(one), None) | (None, Some(one)) => return Settled::Keep(Some(one.to_vec())),
        (Some(o), Some(t)) if o == t => return Settled::Keep(Some(o.to_vec())),
        (Some(o), Some(t)) => (o, t),
    };
    if let Some(merged) = merge_text(path, base, ours, theirs) {
        return Settled::Keep(Some(merged));
    }
    if set_aside(path) {
        let stamp: String = label.chars().filter(char::is_ascii_digit).collect();
        return Settled::Aside {
            ours: ours.to_vec(),
            aside: format!(".kasten/conflicts/{stamp}/{path}"),
            theirs: theirs.to_vec(),
        };
    }
    let theirs = if crate::note_name::is_note(path) {
        relabel_note(theirs, label, &new_id())
    } else {
        theirs.to_vec()
    };
    Settled::Copy {
        ours: ours.to_vec(),
        copy: copy_path(path, label, taken),
        theirs,
    }
}

/// `tree` without the files of a `.git` folder below the vault's own, which
/// another program can have sent and git takes into no list of files. Folder
/// by folder, as reading such a tree into a list is refused as well.
pub(super) fn without_git_folders<'r>(repo: &'r Repository, tree: Tree<'r>) -> Result<Tree<'r>> {
    let mut changed = None;
    for entry in &tree {
        let instead = if in_git_folder(&String::from_utf8_lossy(entry.name_bytes())) {
            None
        } else if entry.kind() == Some(ObjectType::Tree) {
            let below = without_git_folders(repo, repo.find_tree(entry.id())?)?;
            if below.id() == entry.id() {
                continue;
            }
            // Git keeps no empty folder.
            (!below.is_empty()).then(|| below.id())
        } else {
            continue;
        };
        let builder = match &mut changed {
            Some(builder) => builder,
            None => changed.insert(repo.treebuilder(Some(&tree))?),
        };
        match instead {
            Some(id) => {
                builder.insert(entry.name_bytes(), id, entry.filemode())?;
            }
            None => builder.remove(entry.name_bytes())?,
        }
    }
    match changed {
        Some(builder) => Ok(repo.find_tree(builder.write()?)?),
        None => Ok(tree),
    }
}

/// Adds `bytes` to `index` at `path` as a file with `mode`.
pub(super) fn add_blob(
    repo: &Repository,
    index: &mut git2::Index,
    path: &str,
    bytes: &[u8],
    mode: u32,
) -> Result<()> {
    let id = repo.blob(bytes)?;
    index.add(&IndexEntry {
        ctime: IndexTime::new(0, 0),
        mtime: IndexTime::new(0, 0),
        dev: 0,
        ino: 0,
        mode,
        uid: 0,
        gid: 0,
        file_size: u32::try_from(bytes.len()).unwrap_or(u32::MAX),
        id,
        flags: u16::try_from(path.len().min(0xfff)).unwrap_or(0xfff),
        flags_extended: 0,
        path: path.as_bytes().to_vec(),
    })?;
    Ok(())
}

/// The path a file in the trash came from: `.trash/<when>/<path>`.
pub(super) fn trashed_from(path: &str) -> Option<&str> {
    let (when, from) = path.strip_prefix(".trash/")?.split_once('/')?;
    (!when.is_empty() && !from.is_empty()).then_some(from)
}

/// Lists of marks both changed are joined mark by mark. Notes git joined
/// cleanly into frontmatter that no longer reads, as when
/// each side added the same key at another place, are merged by their keys
/// instead. What even that can't join stays as git joined it: every line of
/// both is there.
fn mend_keys(
    repo: &Repository,
    index: &mut git2::Index,
    (base, ours, theirs): (&git2::Tree<'_>, &git2::Tree<'_>, &git2::Tree<'_>),
) -> Result<()> {
    let changed = |side: &git2::Tree<'_>| -> Result<BTreeSet<String>> {
        let diff = repo.diff_tree_to_tree(Some(base), Some(side), None)?;
        Ok(diff
            .deltas()
            .filter(|d| d.status() == git2::Delta::Modified)
            .filter_map(|d| d.new_file().path())
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .filter(|p| crate::note_name::is_note(p) || is_marks(p))
            .collect())
    };
    let bytes = |tree: &git2::Tree<'_>, path: &str| -> Result<Vec<u8>> {
        let id = tree.get_path(Path::new(path))?.id();
        Ok(repo.find_blob(id)?.content().to_vec())
    };
    for path in changed(ours)?.intersection(&changed(theirs)?) {
        let Some(entry) = index.get_path(Path::new(path), 0) else {
            continue;
        };
        let (o, t) = (bytes(ours, path)?, bytes(theirs, path)?);
        let joined = repo.find_blob(entry.id)?.content().to_vec();
        // Lines joined well can still leave a list of marks that does not
        // read, or half a passage.
        if !is_marks(path) && (breaks(&o) || breaks(&t) || !breaks(&joined)) {
            continue;
        }
        if let Some(merged) = merge_text(path, Some(&bytes(base, path)?), &o, &t) {
            add_blob(repo, index, path, &merged, entry.mode)?;
        }
    }
    Ok(())
}

impl History {
    /// Whether the two commits share any history at all.
    pub(crate) fn related(&self, a: &str, b: &str) -> Result<bool> {
        let repo = self.repo();
        match repo.merge_base(Oid::from_str(a)?, Oid::from_str(b)?) {
            Ok(_) => Ok(true),
            Err(err) if err.code() == git2::ErrorCode::NotFound => Ok(false),
            Err(err) => Err(err.into()),
        }
    }

    /// The tree a commit has.
    pub(crate) fn tree_of(&self, commit: &str) -> Result<String> {
        let repo = self.repo();
        Ok(repo
            .find_commit(Oid::from_str(commit)?)?
            .tree_id()
            .to_string())
    }

    /// Whether `commit` holds files of a `.git` folder below the vault's own.
    /// It is joined, which leaves them out, and never the vault's newest entry.
    pub(crate) fn holds_git_folders(&self, commit: &str) -> Result<bool> {
        let repo = self.repo();
        let tree = repo.find_commit(Oid::from_str(commit)?)?.tree()?;
        let id = tree.id();
        Ok(without_git_folders(&repo, tree)?.id() != id)
    }

    /// Joins `theirs` into `ours` in memory, settling every clash: the
    /// tree the joining commit will have. `label` names copies, such as
    /// "from other computer 2026-09-28 10-20".
    pub(crate) fn join(
        &self,
        ours: &str,
        theirs: &str,
        label: &str,
        new_id: &mut dyn FnMut() -> String,
    ) -> Result<Joined> {
        let repo = self.repo();
        let (o, t) = (Oid::from_str(ours)?, Oid::from_str(theirs)?);
        let base = repo.merge_base(o, t)?;
        let tree = |id: Oid| without_git_folders(&repo, repo.find_commit(id)?.tree()?);
        let base_tree = tree(base)?;
        let (our_tree, their_tree) =
            super::twice::apart(&repo, (o, t), (&base_tree, tree(o)?, tree(t)?))?;
        let mut index = repo.merge_trees(&base_tree, &our_tree, &their_tree, None)?;
        let conflicts: Vec<git2::IndexConflict> =
            index.conflicts()?.collect::<std::result::Result<_, _>>()?;
        let entry_path = |e: &Option<IndexEntry>| {
            e.as_ref()
                .map(|e| String::from_utf8_lossy(&e.path).into_owned())
        };
        let mut taken: BTreeSet<String> = index
            .iter()
            .map(|e| String::from_utf8_lossy(&e.path).into_owned())
            .collect();
        // The folders of every file either side has, which a file of the same
        // name would lose its place to.
        let folders = {
            let either: Vec<String> = index
                .iter()
                .filter(|e| (e.flags >> 12) & 3 != 1)
                .map(|e| String::from_utf8_lossy(&e.path).into_owned())
                .collect();
            folders_of(either.iter().map(String::as_str))
        };
        let blob = |e: &Option<IndexEntry>| -> Result<Option<Vec<u8>>> {
            match e {
                Some(e) => Ok(Some(repo.find_blob(e.id)?.content().to_vec())),
                None => Ok(None),
            }
        };
        let mut joined = Joined {
            tree: String::new(),
            copies: Vec::new(),
            set_aside: Vec::new(),
        };
        for conflict in &conflicts {
            let Some(path) = entry_path(&conflict.our)
                .or_else(|| entry_path(&conflict.their))
                .or_else(|| entry_path(&conflict.ancestor))
            else {
                continue;
            };
            let mode = conflict
                .our
                .as_ref()
                .or(conflict.their.as_ref())
                .map_or(0o100644, |e| e.mode);
            let settled = settle(
                &path,
                blob(&conflict.ancestor)?.as_deref(),
                blob(&conflict.our)?.as_deref(),
                blob(&conflict.their)?.as_deref(),
                label,
                &|p| taken.contains(p),
                new_id,
            );
            index.conflict_remove(Path::new(&path))?;
            match settled {
                Settled::Keep(None) => {}
                Settled::Keep(Some(bytes)) if folders.contains(&path) => {
                    let free = beside(&path, &|p| taken.contains(p) || folders.contains(p));
                    add_blob(&repo, &mut index, &free, &bytes, mode)?;
                    taken.insert(free);
                }
                Settled::Keep(Some(bytes)) => add_blob(&repo, &mut index, &path, &bytes, mode)?,
                Settled::Copy { ours, copy, theirs } => {
                    add_blob(&repo, &mut index, &path, &ours, mode)?;
                    add_blob(&repo, &mut index, &copy, &theirs, mode)?;
                    taken.insert(copy.clone());
                    joined.copies.push(copy);
                }
                Settled::Aside {
                    ours,
                    aside,
                    theirs,
                } => {
                    add_blob(&repo, &mut index, &path, &ours, mode)?;
                    add_blob(&repo, &mut index, &aside, &theirs, 0o100644)?;
                    joined.set_aside.push(aside);
                }
            }
        }
        mend_keys(&repo, &mut index, (&base_tree, &our_tree, &their_tree))?;
        super::untrash::untrash_edited(&repo, &mut index, (&base_tree, &our_tree, &their_tree))?;
        super::untrash::untrash_projects(&mut index, &base_tree)?;
        joined.tree = index.write_tree_to(&repo)?.to_string();
        Ok(joined)
    }

    /// Moves the branch from `from` to `to`, only while it is still at
    /// `from`: a fast-forward, which the caller has proven.
    pub(crate) fn advance_branch(&self, from: &str, to: &str, message: &str) -> Result<()> {
        self.clear_stale_locks();
        let _writing = Writing::start(&self.root);
        let branch = format!("refs/heads/{}", self.branch()?);
        let repo = self.repo();
        repo.reference_matching(
            &branch,
            Oid::from_str(to)?,
            true,
            Oid::from_str(from)?,
            message,
        )?;
        self.guard_follow(&repo, Some(Oid::from_str(from)?), Oid::from_str(to)?);
        Ok(())
    }

    /// Commits `tree` as the join of `ours` and `theirs`, on the branch,
    /// only while the branch is still at `ours`.
    pub(crate) fn commit_join(
        &self,
        tree: &str,
        ours: &str,
        theirs: &str,
        message: &str,
        trailers: &[(&str, String)],
    ) -> Result<String> {
        self.clear_stale_locks();
        let _writing = Writing::start(&self.root);
        let repo = self.repo();
        let tree = repo.find_tree(Oid::from_str(tree)?)?;
        let (o, t) = (
            repo.find_commit(Oid::from_str(ours)?)?,
            repo.find_commit(Oid::from_str(theirs)?)?,
        );
        let signature = signature(&repo, &Actor::Human)?;
        let text = full_message(message, &Actor::Human, "get_latest", trailers);
        let id = repo.commit(
            Some("HEAD"),
            &signature,
            &signature,
            &text,
            &tree,
            &[&o, &t],
        )?;
        self.guard_follow(&repo, Some(o.id()), id);
        Ok(id.to_string())
    }

    /// The files that differ between two trees.
    pub(crate) fn changed_between(&self, old: &str, new: &str) -> Result<Vec<String>> {
        let repo = self.repo();
        let (old, new) = (
            repo.find_tree(Oid::from_str(old)?)?,
            repo.find_tree(Oid::from_str(new)?)?,
        );
        let diff = repo.diff_tree_to_tree(Some(&old), Some(&new), Some(&mut DiffOptions::new()))?;
        let mut out: Vec<String> = diff
            .deltas()
            .flat_map(|d| [d.old_file().path(), d.new_file().path()])
            .flatten()
            .map(|p| p.to_string_lossy().into_owned())
            .collect();
        out.sort();
        out.dedup();
        Ok(out)
    }

    /// A file's bytes in a tree, or None when it is not there.
    pub(crate) fn blob_in_tree(&self, tree: &str, path: &str) -> Result<Option<Vec<u8>>> {
        let repo = self.repo();
        let tree = repo.find_tree(Oid::from_str(tree)?)?;
        let Ok(entry) = tree.get_path(Path::new(path)) else {
            return Ok(None);
        };
        Ok(Some(repo.find_blob(entry.id())?.content().to_vec()))
    }

    /// `tree` with the files in `files` written anew: the new tree.
    pub(crate) fn replace_in_tree(
        &self,
        tree: &str,
        files: &[(String, Vec<u8>)],
    ) -> Result<String> {
        let repo = self.repo();
        let mut index = git2::Index::new()?;
        index.read_tree(&repo.find_tree(Oid::from_str(tree)?)?)?;
        for (path, bytes) in files {
            let mode = index
                .get_path(Path::new(path), 0)
                .map_or(0o100644, |e| e.mode);
            add_blob(&repo, &mut index, path, bytes, mode)?;
        }
        Ok(index.write_tree_to(&repo)?.to_string())
    }
}

/// The error for two histories that share nothing.
pub(crate) fn unrelated() -> Error {
    Error::Invalid(
        "This backup is a different vault: its history shares nothing with this one, so nothing was changed. Restore it into an empty folder instead".into(),
    )
}

#[cfg(test)]
#[path = "merging_tests.rs"]
mod tests;
