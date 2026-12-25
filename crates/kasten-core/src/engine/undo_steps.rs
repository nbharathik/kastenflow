//! What undoing a commit does file by file: each file it changed goes back to
//! what it was, a later edit to other lines stays, and one to the same lines
//! stops the undo. The files that come back are written before any goes, so a
//! program that stops half way leaves a file twice and never nowhere.

use std::collections::{HashMap, HashSet};
use std::fs;

use crate::deck;
use crate::error::{Error, Result};
use crate::frontmatter::{Front, split};
use crate::history::FileChange;
use crate::import::watch::{ImportStage, Watch};
use crate::merge::merge3;
use crate::merge_note::{updated, with_updated};
use crate::rollback::Rollback;
use crate::vault::Vault;

/// A file's bytes, or None when there is none.
pub(super) type Held = Option<Vec<u8>>;

/// One write of an undo: the path, the bytes to put there (None: the file
/// goes) and the bytes it holds now.
pub(super) type Write = (String, Held, Held);

/// Why an undo writes nothing.
pub(super) enum Stop {
    /// The file at this path is in the way, and how.
    At(String, String),
    Failed(Error),
}

pub(super) type Planned<T> = std::result::Result<T, Stop>;

impl From<Error> for Stop {
    fn from(err: Error) -> Stop {
        Stop::Failed(err)
    }
}

impl From<std::io::Error> for Stop {
    fn from(err: std::io::Error) -> Stop {
        Stop::Failed(err.into())
    }
}

fn text(bytes: &[u8]) -> Option<&str> {
    std::str::from_utf8(bytes).ok()
}

/// Whether two files are the same but for the ends of their lines, which a
/// `.gitattributes` has history keep in its own way.
pub(super) fn same_words(a: &[u8], b: &[u8]) -> bool {
    a == b
        || match (text(a), text(b)) {
            (Some(a), Some(b)) => a.lines().eq(b.lines()) && a.ends_with('\n') == b.ends_with('\n'),
            _ => false,
        }
}

/// `bytes` with the line ends of `like`, when those are all `\r\n`.
fn with_ends_of(bytes: &[u8], like: &[u8]) -> Vec<u8> {
    let (Some(new), Some(like)) = (text(bytes), text(like)) else {
        return bytes.to_vec();
    };
    let ends = like.matches('\n').count();
    if ends == 0 || like.matches("\r\n").count() != ends || new.contains('\r') {
        return bytes.to_vec();
    }
    new.replace('\n', "\r\n").into_bytes()
}

/// `now`, which was `after` when the commit was made, with the commit's change
/// taken out: `before`, and what was edited since. None when that cannot be.
pub(super) fn taken_out(before: &[u8], after: &[u8], now: &[u8]) -> Option<Vec<u8>> {
    if before == after {
        return Some(now.to_vec());
    }
    if now == after {
        return Some(before.to_vec());
    }
    if same_words(now, after) {
        return Some(with_ends_of(before, now));
    }
    let (before, after, now) = (text(before)?, text(after)?, text(now)?);
    merge3(after, now, before)
        .or_else(|| {
            // Every edit touches a note's `updated`, so that line never says two
            // edits met: the time of the later one stands.
            let when = updated(now)?;
            merge3(
                &with_updated(after, &when),
                now,
                &with_updated(before, &when),
            )
        })
        .map(String::into_bytes)
}

/// Whether `path` is a proposal that is not decided yet.
fn is_waiting_proposal(path: &str) -> bool {
    path.starts_with(crate::agent::PROPOSALS) && !path.contains("/archive/")
}

/// The write that takes `change` out of the file at its path, if one is
/// needed.
pub(super) fn take_out(change: &FileChange, current: Held) -> Planned<Option<Write>> {
    let write = |bytes: Held, current: Held| Ok(Some((change.path.clone(), bytes, current)));
    let stop = |why: &str| Err(Stop::At(change.path.clone(), why.to_owned()));
    if current == change.before {
        return Ok(None);
    }
    if current == change.after {
        return write(change.before.clone(), current);
    }
    // Edited since: take the commit's change out, keep the later edit.
    match (&change.before, &change.after, &current) {
        (_, _, None) => stop("It was moved or trashed after this change"),
        // A proposal some of which was decided says less than it did, and goes
        // with the session that made it all the same. What it said stays in
        // the commits of those decisions.
        (None, Some(_), Some(_)) if is_waiting_proposal(&change.path) => write(None, current),
        (_, None, Some(_)) => stop("Another file has taken its place after this change"),
        (None, Some(after), Some(now)) if same_words(now, after) => write(None, current),
        (Some(before), Some(after), Some(now)) => match taken_out(before, after, now) {
            Some(bytes) => {
                // Lines that merge cleanly can still make a deck the tools
                // cannot open (a section left without its slide).
                if change.path.ends_with(".deck")
                    && let Some(why) = text(&bytes).and_then(deck::structure_problem)
                {
                    return stop(&format!(
                        "It was edited after this change, and taking the change out would leave a deck that is not usable: {why}"
                    ));
                }
                write(Some(bytes), current)
            }
            None => stop("It was edited on the same lines after this change"),
        },
        (None, Some(_), Some(_)) => stop("It was edited on the same lines after this change"),
    }
}

/// What undoing `changes` writes. Every path is checked before anything is
/// read or written; `watch` can stop it.
pub(super) fn plan(vault: &Vault, changes: &[FileChange], watch: &Watch) -> Planned<Vec<Write>> {
    let files = changes
        .iter()
        .map(|c| vault.committed_file(&c.path))
        .collect::<Result<Vec<_>>>()?;
    let mut now = files
        .iter()
        .map(|file| Ok(crate::atomic::read_if_there(file)?))
        .collect::<Result<Vec<Held>>>()?;
    let mut writes = Vec::new();
    let mut done = HashSet::new();
    for (from, to) in moves(changes) {
        // A note edited where it was moved to goes back with that edit.
        let (old, new) = (&changes[from], &changes[to]);
        let (Some(before), Some(after), Some(edited)) = (&old.before, &new.after, &now[to]) else {
            continue;
        };
        if edited == after || now[from].is_some() {
            continue;
        }
        if let Some(bytes) = taken_out(before, after, edited) {
            writes.push((old.path.clone(), Some(bytes), None));
            writes.push((new.path.clone(), None, now[to].take()));
            done.extend([from, to]);
        }
    }
    for (at, (change, current)) in changes.iter().zip(now).enumerate() {
        watch.step(ImportStage::Preparing, at, changes.len())?;
        if !done.contains(&at) {
            writes.extend(take_out(change, current)?);
        }
    }
    Ok(writes)
}

/// The notes a commit moved or renamed, known by their id: where each one's
/// old place and its new one stand in `changes`.
fn moves(changes: &[FileChange]) -> Vec<(usize, usize)> {
    let id = |bytes: &Held| Some(Front::read(split(text(bytes.as_deref()?)?).prefix).id?.0);
    let mut came: HashMap<String, usize> = HashMap::new();
    for (at, change) in changes.iter().enumerate() {
        if change.before.is_none()
            && crate::note_name::is_note(&change.path)
            && let Some(id) = id(&change.after)
        {
            came.insert(id, at);
        }
    }
    changes
        .iter()
        .enumerate()
        .filter(|(_, change)| change.after.is_none() && crate::note_name::is_note(&change.path))
        .filter_map(|(at, change)| Some((at, came.remove(&id(&change.before)?)?)))
        .collect()
}

/// The folders on the way to `path`.
fn above(path: &str) -> impl Iterator<Item = &str> {
    path.match_indices('/').map(|(at, _)| &path[..at])
}

/// `writes` in the order to make them: what comes back before what goes, but
/// for a file that stands where one comes back, or where its folder does. On a
/// disk that ignores case that is also one spelled another way.
pub(super) fn in_order(writes: &[Write]) -> impl Iterator<Item = &Write> {
    let coming: HashSet<String> = writes
        .iter()
        .filter(|(_, bytes, _)| bytes.is_some())
        .map(|(path, _, _)| path.to_lowercase())
        .collect();
    let folders: HashSet<&str> = coming.iter().flat_map(|path| above(path)).collect();
    let in_the_way: Vec<bool> = writes
        .iter()
        .map(|(path, bytes, _)| {
            let path = path.to_lowercase();
            bytes.is_none()
                && (coming.contains(&path)
                    || folders.contains(path.as_str())
                    || above(&path).any(|dir| coming.contains(dir)))
        })
        .collect();
    let turn = move |i: usize| match writes[i].1 {
        None if in_the_way[i] => 0,
        Some(_) => 1,
        None => 2,
    };
    let mut order: Vec<usize> = (0..writes.len()).collect();
    order.sort_by_key(|i| turn(*i));
    order.into_iter().map(|i| &writes[i])
}

/// Puts `bytes` into the file at `path`, which holds `current`, or takes the
/// file away with the folders that leaves empty. Its text stays in history.
pub(super) fn write_one(
    vault: &Vault,
    path: &str,
    bytes: Option<&[u8]>,
    current: Option<&Vec<u8>>,
    done: &mut Rollback,
) -> Result<()> {
    let full = vault.committed_file(path)?;
    let Some(bytes) = bytes else {
        crate::underway::removing(&full)?;
        crate::in_use::remove_file(&full)?;
        if let Some(was) = current {
            done.replaced(&full, was.clone());
        }
        let mut dir = full.parent();
        while let Some(d) = dir.filter(|d| *d != vault.root()) {
            if fs::remove_dir(d).is_err() {
                break;
            }
            dir = d.parent();
        }
        return Ok(());
    };
    done.write(&full, bytes, current.cloned())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(path: &str, comes: bool) -> Write {
        let bytes = Some(b"x".to_vec());
        match comes {
            true => (path.to_owned(), bytes, None),
            false => (path.to_owned(), None, bytes),
        }
    }

    #[test]
    fn what_comes_back_is_written_before_anything_goes() {
        let writes = [
            write(".trash/1/projects/a/_project.md", false),
            write(".trash/1/projects/a/b.md", false),
            write("projects/a/_project.md", true),
            write("projects/a/b.md", true),
            // Another spelling of a file, and a file where a folder comes back.
            write("library/plan.md", false),
            write("library/Plan.md", true),
            write("data", false),
            write("data/one.csv", true),
            write("notes", true),
            write("notes/one.md", false),
        ];
        let order: Vec<&str> = in_order(&writes).map(|w| w.0.as_str()).collect();
        assert_eq!(
            order,
            [
                "library/plan.md",
                "data",
                "notes/one.md",
                "projects/a/_project.md",
                "projects/a/b.md",
                "library/Plan.md",
                "data/one.csv",
                "notes",
                ".trash/1/projects/a/_project.md",
                ".trash/1/projects/a/b.md",
            ]
        );
    }

    #[test]
    fn line_ends_are_no_edit_and_stay() {
        let out = |b: &str, a: &str, n: &str| {
            taken_out(b.as_bytes(), a.as_bytes(), n.as_bytes())
                .map(|bytes| String::from_utf8(bytes).unwrap())
        };
        assert_eq!(out("a\n", "a\n", "a\r\n").as_deref(), Some("a\r\n"));
        assert_eq!(out("a\n", "b\n", "b\r\n").as_deref(), Some("a\r\n"));
        assert_eq!(out("a\r\n", "a\n", "a\n").as_deref(), Some("a\r\n"));
        assert_eq!(out("a\n", "b\n", "c\n"), None);
    }
}
