//! Walking over the entries of a history, also when one of them is damaged:
//! git then answers with nothing but an error, though every entry that can
//! still be reached can be shown.

use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashSet};

use git2::{ObjectType, Oid, Repository, Sort};

use crate::error::Result;

/// The entries the newest one comes from and itself, at most `most` of them,
/// in the order `sorting` says. None of a history without one.
pub(super) fn entries(repo: &Repository, sorting: Sort, most: usize) -> Result<Vec<Oid>> {
    let mut walk = repo.revwalk()?;
    if walk.push_head().is_err() {
        return Ok(Vec::new());
    }
    walk.set_sorting(sorting)?;
    let found: std::result::Result<Vec<Oid>, _> = walk.take(most).collect();
    if let Ok(found) = found {
        return Ok(found);
    }
    let mut found = reachable(repo);
    if sorting.contains(Sort::REVERSE) {
        found.reverse();
    }
    found.truncate(most);
    Ok(found)
}

/// The entries that can be reached without those that cannot be read, the
/// newest first and each before the ones it comes from.
fn reachable(repo: &Repository) -> Vec<Oid> {
    let mut found = Vec::new();
    let mut seen = HashSet::new();
    // Of the same second, the one met first.
    let mut waiting = BinaryHeap::new();
    let mut met = 0_usize;
    let mut meet = |id: Oid, waiting: &mut BinaryHeap<_>| {
        if seen.insert(id)
            && let Ok(commit) = repo.find_commit(id)
        {
            met += 1;
            waiting.push((commit.time().seconds(), Reverse(met), id));
        }
    };
    if let Some(newest) = repo.head().ok().and_then(|head| head.target()) {
        meet(newest, &mut waiting);
    }
    while let Some((_, _, id)) = waiting.pop() {
        found.push(id);
        if let Ok(commit) = repo.find_commit(id) {
            commit.parent_ids().for_each(|id| meet(id, &mut waiting));
        }
    }
    found
}

/// What the entries name and is not there, a sentence for each.
pub(super) fn missing(repo: &Repository) -> Result<Vec<String>> {
    let odb = repo.odb()?;
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for id in reachable(repo) {
        let commit = repo.find_commit(id)?;
        for parent in commit.parent_ids().filter(|id| !odb.exists(*id)) {
            if seen.insert(parent) {
                out.push(format!(
                    "The entry {parent} is missing, with the ones before it that no other leads to"
                ));
            }
        }
        let mut folders = vec![(String::new(), commit.tree_id())];
        while let Some((path, folder)) = folders.pop() {
            if !seen.insert(folder) {
                continue;
            }
            let Ok(tree) = repo.find_tree(folder) else {
                if !odb.exists(folder) {
                    out.push(format!("A list of files is missing: /{path} in {id}"));
                }
                continue;
            };
            for entry in &tree {
                let name = String::from_utf8_lossy(entry.name_bytes());
                let path = format!("{path}{name}");
                match entry.kind() {
                    Some(ObjectType::Tree) => folders.push((format!("{path}/"), entry.id())),
                    Some(ObjectType::Blob)
                        if seen.insert(entry.id()) && !odb.exists(entry.id()) =>
                    {
                        out.push(format!("A version is missing: {path} in {id}"));
                    }
                    _ => {}
                }
            }
        }
    }
    Ok(out)
}
