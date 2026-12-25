//! Undoing a change that moved a whole project, to the trash or back. Where the
//! place it came from is free its folder moves back as one, with all that is in
//! it: files of any name, and those History does not hold (ignored ones, ones
//! too big for the backup), and a program that stops on the way leaves all of
//! it in one place or the other. Otherwise History puts the files it holds
//! where they were, and the others go along on the disk. What was added to the
//! project since stops the undo: its page would go and leave those files
//! without a project.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::ErrorKind;

use super::Kasten;
use super::undo_steps::{Planned, Stop, Write, same_words, take_out, taken_out};
use crate::companions;
use crate::error::Result;
use crate::history::FileChange;
use crate::rollback::Rollback;
use crate::studio::folder_of_page;
use crate::trash::{self, Taken, original_of};
use crate::vault::Vault;

/// The folder of the project whose page is at `path`, at home or in the trash.
fn folder_of(path: &str) -> Option<&str> {
    folder_of_page(original_of(path))?;
    path.strip_suffix("/_project.md")
}

/// The rest of `path` below the folder `dir`.
fn below<'a>(path: &'a str, dir: &str) -> Option<&'a str> {
    path.strip_prefix(dir)?.strip_prefix('/')
}

/// The move of a project that undoing a commit makes: from the folder the
/// commit brought it to, to the one it was in. One of the two is in the trash.
pub(super) struct ProjectMove {
    from: String,
    to: String,
}

impl ProjectMove {
    /// The move back of the project that `changes` moved, if they moved one.
    pub(super) fn of(changes: &[FileChange]) -> Option<ProjectMove> {
        let pages = |came: bool| -> Vec<&str> {
            changes
                .iter()
                .filter(|c| c.before.is_none() == came && c.after.is_some() == came)
                .filter_map(|c| folder_of(&c.path))
                .collect()
        };
        let (came, went) = (pages(true), pages(false));
        let ([from], [to]) = (came.as_slice(), went.as_slice()) else {
            return None;
        };
        (from.starts_with(".trash/") != to.starts_with(".trash/")).then(|| ProjectMove {
            from: (*from).to_owned(),
            to: (*to).to_owned(),
        })
    }

    pub(super) fn out_of_trash(&self) -> bool {
        self.from.starts_with(".trash/")
    }

    /// Whether the folder can move as one: it is there with its page, and
    /// nothing is where it goes.
    pub(super) fn can_go_whole(&self, vault: &Vault) -> bool {
        let page = vault.tracked_file(&format!("{}/_project.md", self.from));
        let place = vault.tracked_file(&self.to);
        page.is_ok_and(|page| page.is_file())
            && place.is_ok_and(|dir| {
                fs::symlink_metadata(dir).is_err_and(|err| err.kind() == ErrorKind::NotFound)
            })
    }

    /// Whether `path` is in the folder that moved away.
    pub(super) fn has_left(&self, path: &str) -> bool {
        below(path, &self.from).is_some()
    }

    /// What is left to write when the folder moves as one. A file that comes
    /// with it is named with the bytes it brings.
    pub(super) fn plan(&self, vault: &Vault, changes: &[FileChange]) -> Planned<Vec<Write>> {
        let by_path: HashMap<&str, &FileChange> =
            changes.iter().map(|c| (c.path.as_str(), c)).collect();
        let read = |path: &str| -> Planned<_> {
            Ok(crate::atomic::read_if_there(&vault.committed_file(path)?)?)
        };
        let mut writes = Vec::new();
        for change in changes {
            if let Some(rest) = below(&change.path, &self.from) {
                let home = format!("{}/{rest}", self.to);
                let before = by_path.get(home.as_str()).and_then(|c| c.before.clone());
                self.plan_one(change, home, before, read(&change.path)?, &mut writes)?;
            } else if let Some(rest) = below(&change.path, &self.to) {
                // Its other end says what becomes of it, when there is one.
                let end = by_path.get(format!("{}/{rest}", self.from).as_str());
                if end.is_none_or(|c| c.after.is_none()) {
                    writes.extend(take_out(change, None)?);
                }
            } else {
                writes.extend(take_out(change, read(&change.path)?)?);
            }
        }
        Ok(writes)
    }

    /// A file of the folder: `before` is what it held at `home`, where it goes
    /// back to, and `current` what it holds now.
    fn plan_one(
        &self,
        change: &FileChange,
        home: String,
        before: Option<Vec<u8>>,
        current: Option<Vec<u8>>,
        writes: &mut Vec<Write>,
    ) -> Planned<()> {
        let Some(now) = current else {
            // Gone from the folder since: history has what it held.
            writes.extend(before.map(|bytes| (home, Some(bytes), None)));
            return Ok(());
        };
        let after = change.after.as_deref().unwrap_or_default();
        let edited = !same_words(&now, after);
        // An edit goes along with its file, but not out of sight.
        if edited && !self.out_of_trash() {
            return Err(Stop::At(
                change.path.clone(),
                "It was edited after this change. Move the project to the trash instead".to_owned(),
            ));
        }
        let next = match &before {
            Some(before) => taken_out(before, after, &now).map(Some),
            None => (!edited).then_some(None),
        };
        let Some(next) = next else {
            return Err(Stop::At(
                change.path.clone(),
                "It was edited on the same lines after this change".to_owned(),
            ));
        };
        writes.push((change.path.clone(), None, Some(now.clone())));
        writes.push((home, next, Some(now)));
        Ok(())
    }

    /// Takes away the folders the move left empty.
    pub(super) fn tidy(&self, vault: &Vault) {
        if self.out_of_trash() {
            trash::tidy(vault, &self.from);
        } else if let Ok(folder) = vault.tracked_file(&self.from) {
            trash::remove_empty(&folder);
        }
    }
}

impl Kasten {
    /// A file `writes` would leave in the folder of a project whose page they
    /// take away. In one they move, only what History holds: the rest goes
    /// along.
    pub(super) fn left_alone(&self, vault: &Vault, writes: &[Write]) -> Result<Option<String>> {
        let goes: HashSet<&str> = writes
            .iter()
            .filter(|(_, bytes, _)| bytes.is_none())
            .map(|(path, _, _)| path.as_str())
            .collect();
        let moves = writes
            .iter()
            .any(|(path, bytes, _)| bytes.is_some() && folder_of(path).is_some());
        for folder in goes.iter().filter_map(|path| folder_of(path)) {
            if folder.starts_with(".trash/") {
                continue;
            }
            let mut stay: Vec<String> = companions::members(vault, folder)
                .into_iter()
                .filter(|path| !path.split('/').any(|part| part.starts_with('.')))
                .filter(|path| !goes.contains(path.as_str()))
                .collect();
            if moves {
                stay = self.in_history(stay)?.0;
            }
            if let Some(path) = stay.into_iter().next() {
                return Ok(Some(path));
            }
        }
        Ok(None)
    }

    /// Moves the folder of a project back whole. Gives the paths that History
    /// holds, at both ends, and the others.
    pub(super) fn goes_back(
        &self,
        vault: &Vault,
        ProjectMove { from, to }: &ProjectMove,
        done: &mut Rollback,
    ) -> Result<(Vec<String>, Vec<String>)> {
        let left_out = self.left_out_of(from)?;
        self.keep_out(&left_out.after(from, to), done)?;
        let moves = companions::pairs(vault, from, to);
        done.rename(&vault.tracked_file(from)?, &vault.tracked_file(to)?)?;
        let (held, others) = self.moves_in_history(moves)?;
        Ok((ends(held), ends(others)))
    }

    /// Moves what History does not hold after a project that was put back file
    /// by file; returns both ends of every file. What has a file in its place
    /// stays.
    pub(super) fn rest_goes_along(
        &self,
        vault: &Vault,
        ProjectMove { from, to }: &ProjectMove,
        done: &mut Rollback,
    ) -> Result<Vec<String>> {
        if !vault.tracked_file(from)?.is_dir() {
            return Ok(Vec::new());
        }
        let left_out = self.left_out_of(from)?;
        let before = |from: &str, to: &str, done: &mut Rollback| {
            self.keep_out(&left_out.after(from, to), done)
        };
        trash::merge_into(vault, (from, to), Taken::Stays, &before, done).map(ends)
    }
}

/// Both ends of every move.
fn ends(moves: Vec<(String, String)>) -> Vec<String> {
    moves
        .into_iter()
        .flat_map(|(was, now)| [was, now])
        .collect()
}
