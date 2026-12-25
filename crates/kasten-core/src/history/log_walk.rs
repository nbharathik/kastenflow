//! Which entries are about a page, and the walk that finds them all.

use git2::{Oid, Repository, Sort};

use super::log::{CommitInfo, entry_id, info, names_version_of};
use super::moved::Follow;
use super::walk::entries;
use crate::error::Result;

/// Whether `path` is not the same in `tree` and `before`. A folder the two
/// share is the same all the way down, so most commits are told apart by the
/// first folder on the way.
fn differs(
    repo: &Repository,
    tree: &git2::Tree,
    before: Option<&git2::Tree>,
    path: &str,
) -> Result<bool> {
    let Some(before) = before else {
        return Ok(entry_id(tree, path).is_some());
    };
    if tree.id() == before.id() {
        return Ok(false);
    }
    let (mut now, mut was) = (tree.clone(), before.clone());
    let mut rest = path.trim_end_matches('/');
    while let Some((folder, below)) = rest.split_once('/') {
        let id_in = |tree: &git2::Tree| tree.get_name(folder).map(|entry| entry.id());
        let (Some(a), Some(b)) = (id_in(&now), id_in(&was)) else {
            break;
        };
        if a == b {
            return Ok(false);
        }
        let (Ok(next), Ok(earlier)) = (repo.find_tree(a), repo.find_tree(b)) else {
            break;
        };
        (now, was, rest) = (next, earlier, below);
    }
    Ok(entry_id(&now, rest) != entry_id(&was, rest))
}

/// Whether a commit is listed for `path`: it changed the file or folder, or
/// only names a version of it. Every commit is listed for the vault.
pub(super) fn is_about(
    repo: &Repository,
    commit: &git2::Commit,
    path: Option<&str>,
) -> Result<bool> {
    let Some(path) = path else {
        return Ok(true);
    };
    let before = commit.parent(0).ok().map(|parent| parent.tree());
    Ok(
        differs(repo, &commit.tree()?, before.transpose()?.as_ref(), path)?
            || names_version_of(commit, path),
    )
}

/// Whether a commit is listed for the file followed, which is then where it
/// was before the commit: a moved deck goes on at its earlier place.
fn is_next(repo: &Repository, commit: &git2::Commit, file: &mut Option<Follow>) -> Result<bool> {
    let listed = is_about(repo, commit, file.as_ref().map(|file| file.path.as_str()))?;
    if let Some(file) = file.as_mut().filter(|_| listed) {
        file.step(commit)?;
    }
    Ok(listed)
}

/// `log`, walked from `head`. A line of commits with one parent each is
/// followed as it is; from the first one with two on, git sorts what is left,
/// for which it has to read every commit there is.
pub(super) fn walk_log(
    repo: &Repository,
    head: Oid,
    path: Option<&str>,
    limit: usize,
) -> Result<Vec<CommitInfo>> {
    let mut out = Vec::new();
    let mut file = path.map(Follow::new);
    let mut commit = repo.find_commit(head)?;
    while out.len() < limit && commit.parent_count() < 2 {
        if is_next(repo, &commit, &mut file)? {
            out.push(info(&commit));
        }
        if commit.parent_count() == 0 {
            return Ok(out);
        }
        commit = commit.parent(0)?;
    }
    if out.len() >= limit {
        return Ok(out);
    }
    let mut walk = repo.revwalk()?;
    walk.push(commit.id())?;
    // Commits in the same second keep their order: parents after children.
    walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)?;
    for id in walk {
        if out.len() >= limit {
            break;
        }
        let commit = repo.find_commit(id?)?;
        if is_next(repo, &commit, &mut file)? {
            out.push(info(&commit));
        }
    }
    Ok(out)
}

/// `log` of a history with a part lost: every entry that can still be
/// reached. For a page, one whose lists of files cannot be read is left out.
pub(super) fn walk_around(
    repo: &Repository,
    path: Option<&str>,
    limit: usize,
) -> Result<Vec<CommitInfo>> {
    let most = if path.is_some() { usize::MAX } else { limit };
    let mut out = Vec::new();
    let mut file = path.map(Follow::new);
    for id in entries(repo, Sort::TOPOLOGICAL | Sort::TIME, most)? {
        if out.len() >= limit {
            break;
        }
        let commit = repo.find_commit(id)?;
        let here = file.as_ref().map(|file| file.path.as_str());
        if !is_about(repo, &commit, here).unwrap_or(false) {
            continue;
        }
        if let Some(file) = &mut file {
            // Where a list is lost, the file is looked for where it was last known.
            let _ = file.step(&commit);
        }
        out.push(info(&commit));
    }
    Ok(out)
}
