//! A phone's capture that two computers each put into the same day before
//! they met. Joined as they are, the day would have it twice, and git may
//! even join that without a clash. So before the join it is taken out of
//! one side again: exactly the block that side's own commit added, never a
//! line the person wrote.
//!
//! The commits say which captures they took in (`captures::TRAILER`), and
//! the file each went to the trash with says its day and its words.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use git2::{Oid, Repository, Tree};

use super::log::trailer_lines;
use super::merging::{add_blob, trashed_from};
use crate::captures::{self, Capture};
use crate::error::Result;
use crate::journal_path::journal_path;

/// The captures that commits of `side` took in and `other` lacks.
fn taken_in(repo: &Repository, side: Oid, other: Oid) -> Result<BTreeSet<String>> {
    let mut walk = repo.revwalk()?;
    walk.push(side)?;
    walk.hide(other)?;
    let mut ids = BTreeSet::new();
    for id in walk {
        let commit = repo.find_commit(id?)?;
        let Ok(message) = commit.message() else {
            continue;
        };
        for line in trailer_lines(message) {
            if let Some(list) = line
                .strip_prefix(captures::TRAILER)
                .and_then(|rest| rest.strip_prefix(':'))
            {
                ids.extend(list.split_whitespace().map(str::to_owned));
            }
        }
    }
    Ok(ids)
}

/// The files of captures in a tree: in the inbox, and in the trash.
struct Files {
    inbox: Vec<String>,
    trash: Vec<(String, Oid)>,
}

fn files_in(repo: &Repository, tree: &Tree<'_>) -> Result<Files> {
    let names = |folder: &str| -> Result<Vec<(String, Oid)>> {
        let Ok(entry) = tree.get_path(Path::new(folder)) else {
            return Ok(Vec::new());
        };
        let Ok(found) = entry.to_object(repo)?.into_tree() else {
            return Ok(Vec::new());
        };
        Ok(found
            .iter()
            .filter_map(|e| Some((format!("{folder}/{}", e.name().ok()?), e.id())))
            .collect())
    };
    let mut trash = Vec::new();
    for (when, _) in names(".trash")? {
        trash.extend(names(&format!("{when}/{}", captures::FOLDER))?);
    }
    let inbox = names(captures::FOLDER)?;
    Ok(Files {
        inbox: inbox.into_iter().map(|(path, _)| path).collect(),
        trash,
    })
}

/// Whether the file at `path` is named for the capture `id`.
fn named(path: &str, id: &str) -> bool {
    path.strip_suffix(".md").is_some_and(|p| p.ends_with(id))
}

/// How often the block that `text` was put in as stands in `page`.
fn times(page: &str, text: &str) -> usize {
    let (mut page, mut n) = (page.to_owned(), 0);
    while let Some(less) = captures::without(&page, text) {
        (page, n) = (less, n + 1);
    }
    n
}

/// The note at `path` in a tree, or nothing.
fn text_in(repo: &Repository, tree: &Tree<'_>, path: &str) -> Result<String> {
    let Ok(entry) = tree.get_path(Path::new(path)) else {
        return Ok(String::new());
    };
    let blob = repo.find_blob(entry.id())?;
    // A page in another encoding is left as it is.
    Ok(String::from_utf8(blob.content().to_vec()).unwrap_or_default())
}

/// What changes in a side before the join.
#[derive(Default)]
struct Changes {
    /// Days with a block less, by path.
    days: BTreeMap<String, String>,
    /// Trashed files that go to the path the other side has them at.
    moves: Vec<(String, String)>,
}

fn changed<'r>(repo: &'r Repository, tree: Tree<'r>, changes: &Changes) -> Result<Tree<'r>> {
    if changes.days.is_empty() && changes.moves.is_empty() {
        return Ok(tree);
    }
    let mut index = git2::Index::new()?;
    index.read_tree(&tree)?;
    for (path, text) in &changes.days {
        let mode = index
            .get_path(Path::new(path), 0)
            .map_or(0o100644, |e| e.mode);
        add_blob(repo, &mut index, path, text.as_bytes(), mode)?;
    }
    for (from, to) in &changes.moves {
        let Some(entry) = index.get_path(Path::new(from), 0) else {
            continue;
        };
        index.remove_path(Path::new(from))?;
        let bytes = repo.find_blob(entry.id)?.content().to_vec();
        add_blob(repo, &mut index, to, &bytes, entry.mode)?;
    }
    Ok(repo.find_tree(index.write_tree_to(repo)?)?)
}

/// Both sides' trees to join, with each capture that both took in left in
/// only one of them.
pub(super) fn apart<'r>(
    repo: &'r Repository,
    (ours, theirs): (Oid, Oid),
    (base, our_tree, their_tree): (&Tree<'r>, Tree<'r>, Tree<'r>),
) -> Result<(Tree<'r>, Tree<'r>)> {
    let here = taken_in(repo, ours, theirs)?;
    if here.is_empty() {
        return Ok((our_tree, their_tree));
    }
    let there = taken_in(repo, theirs, ours)?;
    let ids: Vec<&String> = here.intersection(&there).collect();
    if ids.is_empty() {
        return Ok((our_tree, their_tree));
    }
    let (o, t) = (files_in(repo, &our_tree)?, files_in(repo, &their_tree)?);
    let (mut our, mut their) = (Changes::default(), Changes::default());
    for id in ids {
        // Undone on one side, it is a note of the inbox again there: then the
        // other side's day has it once, and nothing is taken out.
        if o.inbox.iter().chain(&t.inbox).any(|path| named(path, id)) {
            continue;
        }
        let ours_at = o.trash.iter().rfind(|(path, _)| named(path, id));
        let theirs_at = t.trash.iter().rfind(|(path, _)| named(path, id));
        let Some((path, blob)) = ours_at.or(theirs_at) else {
            continue;
        };
        let words = String::from_utf8(repo.find_blob(*blob)?.content().to_vec());
        let Some(Capture {
            day: Some(day),
            text,
            ..
        }) = words
            .ok()
            .and_then(|words| captures::read(trashed_from(path)?, &words))
        else {
            continue;
        };
        if let (Some((to, a)), Some((from, b))) = (ours_at, theirs_at)
            && a == b
            && from != to
        {
            their.moves.push((from.clone(), to.clone()));
        }
        let page = journal_path(None, &day)?;
        let before = times(&text_in(repo, base, &page)?, &text);
        let now = |tree: &Tree<'_>, changes: &Changes| match changes.days.get(&page) {
            Some(text) => Ok(text.clone()),
            None => text_in(repo, tree, &page),
        };
        let pages = [now(&their_tree, &their)?, now(&our_tree, &our)?];
        // A side whose day was moved or trashed since can't stand in for it.
        if pages.iter().any(String::is_empty) {
            continue;
        }
        // Out of theirs, or out of ours when theirs has it no longer as it
        // was sent: what the person made of it there is what counts.
        for (now, changes) in pages.into_iter().zip([&mut their, &mut our]) {
            // Only one that this side added, not one that stood there.
            if times(&now, &text) > before
                && let Some(less) = captures::without(&now, &text)
            {
                changes.days.insert(page, less);
                break;
            }
        }
    }
    Ok((
        changed(repo, our_tree, &our)?,
        changed(repo, their_tree, &their)?,
    ))
}

#[cfg(test)]
#[path = "twice_tests.rs"]
mod tests;
