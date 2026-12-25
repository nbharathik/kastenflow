//! Following a file back through the entry that moved it. Git names a file by
//! its path only, so the entry that moves a deck says in a trailer where it
//! was, and its earlier versions are read from there. A page that got another
//! name or folder is found again by what it holds: the same bytes, or its id.

use git2::{Commit, Delta, Oid, Repository};

use super::History;
use super::log::{entry_id, trailer_lines};
use crate::error::Result;
use crate::frontmatter::{Front, split};

/// The trailer of an entry that moved a deck: the path it was at before.
pub(crate) const MOVED_FROM: &str = "Kasten-Moved-From";

/// Where the file was before the entry, when the entry moved it.
fn moved_from(commit: &Commit) -> Option<String> {
    trailer_lines(commit.message().ok()?)
        .find_map(|line| line.strip_prefix(MOVED_FROM)?.strip_prefix(':'))
        .map(|path| path.trim().to_owned())
        .filter(|path| !path.is_empty())
}

fn is_page(path: &str) -> bool {
    path.ends_with(".md")
}

/// The id a page's own header gives it.
pub(crate) fn page_id(bytes: Vec<u8>) -> Option<String> {
    let text = crate::note_text::decode(bytes)?;
    Front::text(&Front::read(split(&text.0).prefix).id).filter(|id| !id.is_empty())
}

/// Where the page that `commit` put at `path` was before: the page the same
/// entry took away that has the same bytes or the same id. A page that only
/// reads alike is another page.
fn renamed_from(
    repo: &Repository,
    commit: &Commit,
    path: &str,
    now: Oid,
) -> Result<Option<String>> {
    let Ok(parent) = commit.parent(0) else {
        return Ok(None);
    };
    let diff = repo.diff_tree_to_tree(Some(&parent.tree()?), Some(&commit.tree()?), None)?;
    let gone: Vec<(String, Oid)> = diff
        .deltas()
        .filter(|delta| delta.status() == Delta::Deleted)
        .filter_map(|delta| {
            let file = delta.old_file();
            let path = file.path()?.to_str()?.to_owned();
            is_page(&path).then(|| (path, file.id()))
        })
        .collect();
    if gone.is_empty() {
        return Ok(None);
    }
    let text = repo.find_blob(now)?;
    let id = page_id(text.content().to_vec());
    let same: Vec<&(String, Oid)> = gone.iter().filter(|(_, blob)| *blob == now).collect();
    let name = path.rsplit('/').next();
    let found = match same.as_slice() {
        [] => id.and_then(|id| {
            gone.iter().find(|(_, blob)| {
                repo.find_blob(*blob)
                    .is_ok_and(|was| page_id(was.content().to_vec()).as_ref() == Some(&id))
            })
        }),
        [one] => Some(*one),
        // Several with the same bytes: the one that kept its name went to another folder.
        more => more
            .iter()
            .find(|(was, _)| was.rsplit('/').next() == name)
            .copied(),
    };
    Ok(found.map(|(was, _)| was.clone()))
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
    pub fn step(&mut self, repo: &Repository, commit: &Commit) -> Result<bool> {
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
                let from = if self.path.ends_with(".deck") {
                    moved_from(commit)
                } else if is_page(&self.path) {
                    renamed_from(repo, commit, &self.path, blob)?
                } else {
                    None
                };
                match from {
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
            file.step(&repo, &repo.find_commit(id)?)?;
        }
        Ok(path.to_owned())
    }

    /// The path to read the file now at `path` from at `rev`. A page that is
    /// there under this name and has the id it has now is that page: only for
    /// another one is history walked.
    pub(crate) fn path_then(&self, rev: &str, path: &str) -> Result<String> {
        if path.ends_with(".deck") {
            return self.path_at(rev, path);
        }
        if is_page(path) {
            let there = match self.blob_at(rev, path)? {
                Some(was) => match (page_id(was), self.blob_at("HEAD", path)?) {
                    (Some(was), Some(now)) => page_id(now).is_none_or(|now| now == was),
                    _ => true,
                },
                None => false,
            };
            if !there {
                // With a part of the history lost, it is looked for where it is now.
                return Ok(self.path_at(rev, path).unwrap_or_else(|_| path.to_owned()));
            }
        }
        Ok(path.to_owned())
    }
}
