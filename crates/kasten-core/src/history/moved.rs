//! Following a file back through the entry that moved it. Git names a file by
//! its path only, so the entry that moves a deck says in a trailer where it
//! was, and its earlier versions are read from there.

use git2::{Commit, Oid};

use super::History;
use super::log::{entry_id, trailer_lines};
use crate::error::Result;

/// The trailer of an entry that moved a deck: the path it was at before.
pub(crate) const MOVED_FROM: &str = "Kasten-Moved-From";

/// Where the file was before the entry, when the entry moved it.
fn moved_from(commit: &Commit) -> Option<String> {
    trailer_lines(commit.message().ok()?)
        .find_map(|line| line.strip_prefix(MOVED_FROM)?.strip_prefix(':'))
        .map(|path| path.trim().to_owned())
        .filter(|path| !path.is_empty())
}

/// A file's path as history is walked from the newest entry to the oldest.
pub(super) struct Follow {
    /// The path the file has in the entry looked at.
    pub path: String,
    /// The blob an entry put at the path with nothing there before it and no
    /// word of a move: another file held the path earlier, unless the same
    /// bytes were there (a restore, or an undo of a move or a trash).
    made: Option<Oid>,
}

impl Follow {
    pub fn new(path: &str) -> Self {
        Self {
            path: path.to_owned(),
            made: None,
        }
    }

    /// Whether `commit` changed the file; `path` is then where the file was
    /// before it.
    pub fn step(&mut self, commit: &Commit) -> Result<bool> {
        let now = entry_id(&commit.tree()?, &self.path);
        let before = match commit.parent(0) {
            Ok(parent) => entry_id(&parent.tree()?, &self.path),
            Err(_) => None,
        };
        match (now, before) {
            // It left the path: it is the file that came back later when the bytes are the same.
            (None, Some(was)) if self.made == Some(was) => self.made = None,
            (Some(blob), None) if self.made.is_none() => {
                // Only a deck is moved with the trailer; the scripts that went along are other files.
                match moved_from(commit).filter(|_| self.path.ends_with(".deck")) {
                    Some(from) => self.path = from,
                    None => self.made = Some(blob),
                }
            }
            _ => {}
        }
        Ok(now != before)
    }
}

impl History {
    /// The path that the file now at `path` had at `rev`: another one when an
    /// entry since then moved it.
    pub(crate) fn path_at(&self, rev: &str, path: &str) -> Result<String> {
        let repo = self.repo();
        let wanted = repo.revparse_single(rev)?.peel_to_commit()?.id();
        let mut walk = repo.revwalk()?;
        if walk.push_head().is_err() {
            return Ok(path.to_owned());
        }
        walk.set_sorting(git2::Sort::TOPOLOGICAL | git2::Sort::TIME)?;
        let mut file = Follow::new(path);
        for id in walk {
            let id = id?;
            if id == wanted {
                return Ok(file.path);
            }
            file.step(&repo.find_commit(id)?)?;
        }
        Ok(path.to_owned())
    }
}
