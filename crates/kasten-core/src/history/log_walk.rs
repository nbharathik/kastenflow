//! Which entries are about a page, and the walk that finds them all.

use git2::{Commit, Oid, Repository, Sort, Tree};

use super::log::{CommitInfo, info, names_version_of};
use super::moved::Follow;
use super::walk::entries;
use crate::error::Result;

/// Where a path leads in one version of the vault: the folders on the way,
/// and the file or folder it names, if it is there.
struct Place {
    folders: Vec<Oid>,
    id: Option<Oid>,
}

/// Follows `path` in `tree`. `next` is the same path in the version after it: a
/// folder the two share is the same all the way down, so it is not read. In a
/// large vault that reading is most of what a look at an entry costs.
fn place(repo: &Repository, tree: &Tree, path: &str, next: Option<&Place>) -> Place {
    let mut folders = Vec::new();
    let mut tree = tree.clone();
    let mut rest = path.trim_end_matches('/');
    while let Some((folder, below)) = rest.split_once('/') {
        let Some(id) = tree.get_name(folder).map(|entry| entry.id()) else {
            return Place { folders, id: None };
        };
        if let Some(next) = next
            && next.folders.get(folders.len()) == Some(&id)
        {
            folders.extend_from_slice(&next.folders[folders.len()..]);
            return Place {
                folders,
                id: next.id,
            };
        }
        folders.push(id);
        let Ok(inner) = repo.find_tree(id) else {
            return Place { folders, id: None };
        };
        (tree, rest) = (inner, below);
    }
    let id = tree.get_name(rest).map(|entry| entry.id());
    Place { folders, id }
}

/// Whether a commit is listed for `path`: it changed the file or folder, or
/// only names a version of it. Every commit is listed for the vault.
pub(super) fn is_about(repo: &Repository, commit: &Commit, path: Option<&str>) -> Result<bool> {
    let Some(path) = path else {
        return Ok(true);
    };
    let now = place(repo, &commit.tree()?, path, None);
    let was = match commit.parent(0) {
        Ok(parent) => place(repo, &parent.tree()?, path, Some(&now)).id,
        Err(_) => None,
    };
    Ok(now.id != was || names_version_of(commit, path))
}

/// Whether a commit is listed for the file followed, which is then where it
/// was before the commit: a moved deck or a renamed page goes on at its earlier place.
fn is_next(repo: &Repository, commit: &git2::Commit, file: &mut Option<Follow>) -> Result<bool> {
    let listed = is_about(repo, commit, file.as_ref().map(|file| file.path.as_str()))?;
    if let Some(file) = file.as_mut().filter(|_| listed) {
        file.step(repo, commit)?;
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
    let mut here = match path {
        Some(path) => Some(place(repo, &commit.tree()?, path, None)),
        None => None,
    };
    let id = |place: &Option<Place>| place.as_ref().and_then(|place| place.id);
    while out.len() < limit && commit.parent_count() < 2 {
        let parent = commit.parent(0).ok();
        let at = file.as_ref().map(|file| file.path.clone());
        let mut before = match (&at, &parent) {
            (Some(path), Some(parent)) => Some(place(repo, &parent.tree()?, path, here.as_ref())),
            _ => None,
        };
        if at
            .as_ref()
            .is_none_or(|path| id(&here) != id(&before) || names_version_of(&commit, path))
        {
            out.push(info(&commit));
            if let (Some(file), Some(parent)) = (&mut file, &parent) {
                file.step(repo, &commit)?;
                // Moved by this entry: it goes on at its earlier place.
                if at.as_ref() != Some(&file.path) {
                    before = Some(place(repo, &parent.tree()?, &file.path, None));
                }
            }
        }
        let Some(parent) = parent else {
            return Ok(out);
        };
        (commit, here) = (parent, before);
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
            let _ = file.step(repo, &commit);
        }
        out.push(info(&commit));
    }
    Ok(out)
}
