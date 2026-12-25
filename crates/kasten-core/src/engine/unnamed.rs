//! Moving a folder whole moves files History does not hold too: ignored ones,
//! ones too big for the backup, another repository in it. The change does not
//! name them, since History could not put back what it never had: they go
//! along, stay out of it where they go, and an undo finds them there.

use std::collections::HashSet;

use super::Kasten;
use crate::error::Result;
use crate::rollback::Rollback;
use crate::trash::original_of;

/// A file's path before and after an op moved it.
type Move = (String, String);

/// The files of a folder that the ignore lists leave out of History, a folder
/// as one path that ends in `/`.
pub(super) struct LeftOut(Vec<String>);

impl LeftOut {
    /// More files that are left out.
    pub(super) fn add(&mut self, paths: Vec<String>) {
        self.0.extend(paths);
    }

    /// Where they are in the trash folder `stamp`.
    pub(super) fn under(&self, stamp: &str) -> Vec<String> {
        self.0
            .iter()
            .map(|path| format!("{stamp}/{path}"))
            .collect()
    }

    /// Where they are once the file or folder at `from` has moved to `to`.
    pub(super) fn after(&self, from: &str, to: &str) -> Vec<String> {
        self.0
            .iter()
            .filter_map(|path| match path.strip_prefix(from) {
                Some(rest) if rest.is_empty() || rest.starts_with('/') => {
                    Some(format!("{to}{rest}"))
                }
                // All of a folder that `from` is in.
                _ if path.ends_with('/') && from.starts_with(path.as_str()) => Some(to.to_owned()),
                _ => None,
            })
            .collect()
    }
}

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

    /// What the vault's ignore lists leave out of the project folder `dir`,
    /// also one in the trash; nothing in a vault without history.
    pub(super) fn left_out_of(&self, dir: &str) -> Result<LeftOut> {
        let original = original_of(dir);
        let was = (original != dir).then_some(original);
        let paths = match self.history.get() {
            Some(history) => history.left_out_of(dir, was)?,
            None => Vec::new(),
        };
        Ok(LeftOut(paths))
    }

    /// Which of `paths` the vault's ignore lists leave out of History.
    pub(super) fn ignored(&self, paths: &[String]) -> Result<Vec<String>> {
        match self.history.get() {
            Some(history) => history.ignored(paths),
            None => Ok(Vec::new()),
        }
    }

    /// Before files that are left out of History move to `there`: they stay
    /// out of it.
    pub(super) fn keep_out(&self, there: &[String], done: &mut Rollback) -> Result<()> {
        match self.history.get() {
            Some(history) if !there.is_empty() => history.keep_out(there, done),
            _ => Ok(()),
        }
    }

    /// The same for files that came back from the trash one by one, as the
    /// pages of a project do that are filed outside its folder: one whose name
    /// was taken has a new one.
    pub(super) fn pages_kept_out(&self, moves: &[Move], done: &mut Rollback) -> Result<()> {
        for (from, to) in moves {
            let was = original_of(from);
            if was != to && !self.ignored(&[was.to_owned()])?.is_empty() {
                self.keep_out(std::slice::from_ref(to), done)?;
            }
        }
        Ok(())
    }

    /// The index and the window hear of moved files the change did not name.
    pub(super) fn moved_unnamed(&self, paths: &[String]) {
        if !paths.is_empty() {
            self.refresh_or_later(paths);
            self.revised(paths);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_left_out_is_named_where_it_goes() {
        let left = LeftOut(vec!["a/p/keys/".into(), "a/p/run.log".into()]);
        assert_eq!(left.after("a/p", "b/q"), ["b/q/keys/", "b/q/run.log"]);
        assert_eq!(left.after("a/p/keys/x.txt", "b/x-2.txt"), ["b/x-2.txt"]);
        assert_eq!(left.after("a/p/run.log", "b/run-2.log"), ["b/run-2.log"]);
        assert!(left.after("a/p/run", "b/run").is_empty());
    }
}
