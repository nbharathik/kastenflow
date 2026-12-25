//! Moving a folder whole moves files History does not hold too: ignored ones,
//! ones too big for the backup, another repository in it. The change does not
//! name them, since History could not put back what it never had: they go
//! along, stay out of it where they go, and an undo finds them there.

use std::collections::HashSet;

use super::Kasten;
use crate::error::Result;

/// A file's path before and after an op moved it.
type Move = (String, String);

impl Kasten {
    /// What was typed, or changed outside the app, goes into History before a
    /// folder moves: the change then holds each file where it was and where it
    /// went, and undoing it loses none.
    pub(super) fn commit_waiting(&self) -> Result<()> {
        self.commit_edits()?;
        self.commit_external()?;
        Ok(())
    }

    /// `paths` in two: the ones History holds, which a change names, and the
    /// others. In a vault without history a change names all it moves.
    pub(super) fn in_history(&self, paths: Vec<String>) -> Result<(Vec<String>, Vec<String>)> {
        match self.history.get() {
            Some(history) => history.held(paths),
            None => Ok((paths, Vec::new())),
        }
    }

    /// `in_history` for moves already made, by where each file was.
    pub(super) fn moves_in_history(&self, moves: Vec<Move>) -> Result<(Vec<Move>, Vec<Move>)> {
        let from = moves.iter().map(|(from, _)| from.clone()).collect();
        let held: HashSet<String> = self.in_history(from)?.0.into_iter().collect();
        Ok(moves.into_iter().partition(|(from, _)| held.contains(from)))
    }

    /// What the vault's ignore lists leave out of the folder `dir`; nothing
    /// in a vault without history.
    pub(super) fn left_out_of(&self, dir: &str) -> Result<Vec<String>> {
        match self.history.get() {
            Some(history) => history.left_out_of(dir),
            None => Ok(Vec::new()),
        }
    }

    /// Which of the files at `paths` the vault's ignore lists leave out; none
    /// in a vault without history.
    pub(super) fn ignored_of(&self, paths: &[String]) -> Result<Vec<String>> {
        match self.history.get() {
            Some(history) => history.ignored_of(paths),
            None => Ok(Vec::new()),
        }
    }

    /// Keeps files that were left out of History out of it where they are now.
    pub(super) fn keep_out(&self, paths: &[String]) -> Result<()> {
        match self.history.get() {
            Some(history) if !paths.is_empty() => history.keep_out(paths),
            _ => Ok(()),
        }
    }

    /// The index and the window hear of moved files the change did not name.
    pub(super) fn moved_unnamed(&self, paths: &[String]) {
        if !paths.is_empty() {
            self.refresh_or_later(paths);
            self.revised(paths);
        }
    }
}
