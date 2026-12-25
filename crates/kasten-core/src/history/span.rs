//! The commits made between two moments and what each changed, by path and
//! blob, without reading any file. Only the commits of that time are looked
//! at, so what the history holds before it costs nothing.

use git2::{Delta, DiffFindOptions, DiffOptions, Oid, Sort, Tree};

use super::History;
use super::changes::path_text;
use super::log::{CommitInfo, info};
use crate::error::Result;

/// Clocks differ between computers, so a commit can be older than its
/// parent: this many in a row from before the first moment end the walk.
const OLDER: usize = 64;

/// A file a commit changed. A rename is one change, with both paths.
pub(crate) struct SpanChange {
    pub path: String,
    /// Where it was before, when the commit moved it.
    pub from: Option<String>,
    /// Its blob before; none when the commit made it.
    pub before: Option<Oid>,
    /// Its blob after; none when the commit took it away.
    pub after: Option<Oid>,
}

pub(crate) struct SpanCommit {
    pub info: CommitInfo,
    /// The vault's first commit, which holds whatever was there when the history began.
    pub root: bool,
    pub changes: Vec<SpanChange>,
}

fn sub(tree: &Tree, folder: &str) -> Option<Oid> {
    tree.get_path(std::path::Path::new(folder))
        .ok()
        .map(|entry| entry.id())
}

impl History {
    /// The commits with a time from `since` up to `until` (milliseconds),
    /// oldest first, each with what it changed against its first parent. A
    /// merge is left out: what it brought is in the commits it joins. With
    /// `under`, only commits that changed something in that folder are
    /// compared (all of what they changed is told).
    pub(crate) fn span(
        &self,
        since: u64,
        until: u64,
        under: Option<&str>,
    ) -> Result<Vec<SpanCommit>> {
        let mut out = Vec::new();
        // The lock is let go of between commits, so a save need not wait for the whole walk.
        for id in self.ids_between(since, until)? {
            if let Some(commit) = self.span_commit(id, under)? {
                out.push(commit);
            }
        }
        out.reverse();
        Ok(out)
    }

    /// Newest first.
    fn ids_between(&self, since: u64, until: u64) -> Result<Vec<Oid>> {
        let repo = self.repo();
        let mut walk = repo.revwalk()?;
        if walk.push_head().is_err() {
            return Ok(Vec::new());
        }
        // By time alone the walk reads commits as it goes; parents still come after their children.
        walk.set_sorting(Sort::TIME)?;
        let mut out = Vec::new();
        let mut older = 0;
        for id in walk {
            let id = id?;
            let seconds = repo.find_commit(id)?.time().seconds();
            let time = u64::try_from(seconds).unwrap_or(0).saturating_mul(1000);
            // A commit's time is in whole seconds.
            if time + 999 < since {
                older += 1;
                if older >= OLDER {
                    break;
                }
                continue;
            }
            older = 0;
            if time < until {
                out.push(id);
            }
        }
        Ok(out)
    }

    fn span_commit(&self, id: Oid, under: Option<&str>) -> Result<Option<SpanCommit>> {
        let repo = self.repo();
        let commit = repo.find_commit(id)?;
        if commit.parent_count() > 1 {
            return Ok(None);
        }
        let tree = commit.tree()?;
        let parent = commit.parent(0).ok().map(|p| p.tree()).transpose()?;
        if parent.as_ref().is_some_and(|p| p.id() == tree.id()) {
            return Ok(None);
        }
        if let Some(folder) = under
            && sub(&tree, folder) == parent.as_ref().and_then(|p| sub(p, folder))
        {
            return Ok(None);
        }
        let mut options = DiffOptions::new();
        let mut diff = repo.diff_tree_to_tree(parent.as_ref(), Some(&tree), Some(&mut options))?;
        let has = |status| diff.deltas().any(|d| d.status() == status);
        if has(Delta::Added) && has(Delta::Deleted) {
            diff.find_similar(Some(DiffFindOptions::new().renames(true)))?;
        }
        let blob = |id: Oid| (!id.is_zero()).then_some(id);
        let changes = diff
            .deltas()
            .filter_map(|delta| {
                let old = delta.old_file().path().map(path_text);
                let path = delta.new_file().path().map(path_text).or(old.clone())?;
                let moved = delta.status() == Delta::Renamed;
                Some(SpanChange {
                    from: old.filter(|from| moved && *from != path),
                    path,
                    before: blob(delta.old_file().id()),
                    after: blob(delta.new_file().id()),
                })
            })
            .collect();
        Ok(Some(SpanCommit {
            info: info(&commit),
            root: commit.parent_count() == 0,
            changes,
        }))
    }
}
