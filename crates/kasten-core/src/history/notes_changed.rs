//! Reading history from old to new for what each commit took out of the
//! notes (old_text/). It has a handle of its own, so a long read never keeps
//! a save waiting.

use std::path::Path;

use git2::{Commit, Delta, Diff, DiffFindOptions, DiffOptions, Oid, Repository, Sort, Tree};

use super::log::info;
use super::{CommitInfo, History, open_here, stays_inside};
use crate::error::Result;

/// A file larger than this is no page anybody wrote.
const MAX_NOTE: usize = 4 * 1024 * 1024;
/// With more files than this gone and new in one commit, only those whose
/// text stayed the same are followed to their new place.
const MAX_ALIKE: usize = 200;

/// One thing a commit did to the notes.
pub(crate) enum NoteChange {
    /// The note has another place now.
    Moved { from: String, to: String },
    /// The note's text is another one, or the note is gone.
    Edited(Edited),
}

pub(crate) struct Edited {
    pub path: String,
    /// The commit that has `was`.
    pub before: String,
    pub was: String,
    /// None when the note is gone.
    pub now: Option<String>,
    /// In a merge, the note on the other side and in the version both sides
    /// came from: what the other side took out was told by its own commits.
    pub joined: Option<(String, String)>,
}

pub(crate) struct Reader {
    repo: Repository,
}

fn is_note(path: &str) -> bool {
    !path.starts_with('.') && crate::note_name::is_note(path)
}

fn path_of(file: &git2::DiffFile) -> Option<String> {
    Some(file.path()?.to_str()?.replace('\\', "/"))
}

fn notes_between<'a>(
    repo: &'a Repository,
    old: Option<&Tree>,
    new: &Tree,
    alike: bool,
) -> Result<Diff<'a>> {
    let mut options = DiffOptions::new();
    options
        .pathspec("*.md")
        .pathspec("*.markdown")
        .ignore_case(true);
    let mut diff = repo.diff_tree_to_tree(old, Some(new), Some(&mut options))?;
    if !alike {
        return Ok(diff);
    }
    let count = |status: Delta| diff.deltas().filter(|d| d.status() == status).count();
    let (gone, new) = (count(Delta::Deleted), count(Delta::Added));
    if gone > 0 && new > 0 {
        let mut find = DiffFindOptions::new();
        find.renames(true)
            .exact_match_only(gone.max(new) > MAX_ALIKE);
        diff.find_similar(Some(&mut find))?;
    }
    Ok(diff)
}

impl History {
    /// A reader of this history as it is on the disk now.
    pub(crate) fn reader(&self) -> Result<Reader> {
        let repo = open_here(&self.root)?;
        stays_inside(&repo, &self.root)?;
        Ok(Reader { repo })
    }
}

impl Reader {
    /// Whether `old` is the commit `new` or one it was built on.
    pub fn leads_to(&self, old: &str, new: &str) -> bool {
        let ids = (Oid::from_str(old), Oid::from_str(new));
        let (Ok(old), Ok(new)) = ids else {
            return false;
        };
        old == new || self.repo.graph_descendant_of(new, old).unwrap_or(false)
    }

    /// The commits up to `head` that `known` does not have, the oldest first.
    pub fn since(&self, known: Option<&str>, head: &str) -> Result<Vec<String>> {
        let mut walk = self.repo.revwalk()?;
        walk.push(Oid::from_str(head)?)?;
        if let Some(known) = known {
            walk.hide(Oid::from_str(known)?)?;
        }
        walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME | Sort::REVERSE)?;
        walk.map(|id| Ok(id?.to_string())).collect()
    }

    /// Tells `tell` what the commit `id` did to the notes there were: first
    /// where they went, then what became of their text.
    pub fn note_changes(
        &self,
        id: &str,
        tell: &mut dyn FnMut(&CommitInfo, NoteChange) -> Result<()>,
    ) -> Result<()> {
        let commit = self.repo.find_commit(Oid::from_str(id)?)?;
        match commit.parent_count() {
            0 => Ok(()),
            1 => self.edits(&commit, tell),
            _ => self.joins(&commit, tell),
        }
    }

    fn edits(
        &self,
        commit: &Commit,
        tell: &mut dyn FnMut(&CommitInfo, NoteChange) -> Result<()>,
    ) -> Result<()> {
        let about = info(commit);
        let parent = commit.parent(0)?;
        let diff = notes_between(&self.repo, Some(&parent.tree()?), &commit.tree()?, true)?;
        // A move into the trash is a page that is gone.
        let places = |delta: &git2::DiffDelta| {
            let from = path_of(&delta.old_file()).filter(|p| is_note(p))?;
            let to = path_of(&delta.new_file())
                .filter(|p| delta.status() != Delta::Deleted && is_note(p));
            Some((from, to))
        };
        for delta in diff.deltas().filter(|d| d.status() == Delta::Renamed) {
            if let Some((from, Some(to))) = places(&delta) {
                tell(&about, NoteChange::Moved { from, to })?;
            }
        }
        for delta in diff.deltas().filter(|d| d.status() != Delta::Added) {
            let Some((from, to)) = places(&delta) else {
                continue;
            };
            if to.is_some() && delta.old_file().id() == delta.new_file().id() {
                continue;
            }
            let Some(was) = self.text(delta.old_file().id())? else {
                continue;
            };
            let now = match &to {
                Some(_) => match self.text(delta.new_file().id())? {
                    Some(now) => Some(now),
                    None => continue,
                },
                None => None,
            };
            let edited = Edited {
                path: to.unwrap_or(from),
                before: parent.id().to_string(),
                was,
                now,
                joined: None,
            };
            tell(&about, NoteChange::Edited(edited))?;
        }
        Ok(())
    }

    /// A merge takes out only what neither side did: the changes of both are
    /// in commits of their own.
    fn joins(
        &self,
        commit: &Commit,
        tell: &mut dyn FnMut(&CommitInfo, NoteChange) -> Result<()>,
    ) -> Result<()> {
        let about = info(commit);
        let (one, two) = (commit.parent(0)?, commit.parent(1)?);
        let base = self.repo.merge_base(one.id(), two.id());
        let base = match base {
            Ok(id) => Some(self.repo.find_commit(id)?.tree()?),
            // Two histories that never met.
            Err(_) => None,
        };
        for (own, other) in [(&one, &two), (&two, &one)] {
            let other = other.tree()?;
            let diff = notes_between(&self.repo, Some(&own.tree()?), &commit.tree()?, false)?;
            for delta in diff.deltas().filter(|d| d.status() == Delta::Modified) {
                let Some(path) = path_of(&delta.new_file()).filter(|p| is_note(p)) else {
                    continue;
                };
                let (was, now) = (delta.old_file().id(), delta.new_file().id());
                let there = blob_at(&other, &path);
                let start = base.as_ref().and_then(|tree| blob_at(tree, &path));
                // Only the other side changed it.
                if there == Some(now) && start == Some(was) {
                    continue;
                }
                let (Some(was), Some(now)) = (self.text(was)?, self.text(now)?) else {
                    continue;
                };
                let edited = Edited {
                    path,
                    before: own.id().to_string(),
                    was,
                    now: Some(now),
                    joined: Some((self.text_or_none(there)?, self.text_or_none(start)?)),
                };
                tell(&about, NoteChange::Edited(edited))?;
            }
        }
        Ok(())
    }

    /// The text of a blob; None for one that is no text, or too long.
    fn text(&self, id: Oid) -> Result<Option<String>> {
        let blob = self.repo.find_blob(id)?;
        if blob.size() > MAX_NOTE {
            return Ok(None);
        }
        Ok(crate::note_text::decode(blob.content().to_vec()).map(|(text, _)| text))
    }

    fn text_or_none(&self, id: Option<Oid>) -> Result<String> {
        Ok(match id {
            Some(id) => self.text(id)?.unwrap_or_default(),
            None => String::new(),
        })
    }
}

fn blob_at(tree: &Tree, path: &str) -> Option<Oid> {
    tree.get_path(Path::new(path)).ok().map(|entry| entry.id())
}
