//! Watching over the history itself while an agent has a shell in the vault.
//! The newest commit KastenFlow made is noted in a ref of its own, which also
//! keeps it from being cleaned away. When the branch no longer goes on from
//! it (a reset, an amend, a rebase, another branch checked out), the branch is
//! put where it was: that only adds back what was there. The files stay as
//! they are, and what differs in them goes into history as any change from
//! outside does. Commits made with git by hand are kept, and noted as such.

use std::collections::HashSet;
use std::path::Path;

use git2::{Delta, DiffFindOptions, Oid, Repository, Sort};

use super::log::{CommitInfo, info};
use super::{History, locks::Writing};
use crate::error::Result;
use crate::guard::FileWhat;

const KNOWN: &str = "refs/kasten/guard/known";
const BRANCH: &str = "refs/kasten/guard/branch";
/// The line of history a rewrite left behind, until its files are looked at.
const LEFT: &str = "refs/kasten/guard/left";
/// Commits made with git, not by KastenFlow, by id.
const BY_GIT: &str = "refs/kasten/by-git/";
/// Lines of history a rewrite made, kept so that nothing in them goes.
const STRAY: &str = "refs/kasten/stray/";
/// The most commits made by git that are noted at once.
const MOST_BY_GIT: usize = 500;

/// A file a commit touched, renames found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Touch {
    pub path: String,
    pub what: FileWhat,
    pub from: Option<String>,
}

fn oid(repo: &Repository, name: &str) -> Option<Oid> {
    repo.find_reference(name).ok()?.target()
}

fn head_of(repo: &Repository) -> Option<Oid> {
    repo.head().ok()?.target()
}

fn drop_ref(repo: &Repository, name: &str) {
    if let Ok(mut found) = repo.find_reference(name) {
        // A mark of KastenFlow's own; the commits stay.
        let _ = found.delete();
    }
}

impl History {
    /// Begins to watch: the branch and commit HEAD is at are the ones history goes on from.
    pub(crate) fn guard_begin(&self) -> Result<()> {
        let repo = self.repo();
        if oid(&repo, KNOWN).is_some() {
            // Another session is watched already: what it knows holds.
            return Ok(());
        }
        let head = repo.head()?;
        if let (Ok(branch), Some(at)) = (head.name(), head.target())
            && branch.starts_with("refs/heads/")
        {
            repo.reference_symbolic(BRANCH, branch, true, "guard: begin")?;
            repo.reference(KNOWN, at, true, "guard: begin")?;
        }
        Ok(())
    }

    /// Nothing is watched any more.
    pub(crate) fn guard_over(&self) {
        let repo = self.repo();
        for name in [KNOWN, BRANCH, LEFT] {
            drop_ref(&repo, name);
        }
    }

    /// The history goes on from `from` to `to` by KastenFlow's own hand.
    pub(super) fn guard_follow(repo: &Repository, from: Option<Oid>, to: Oid) {
        if let Some(known) = oid(repo, KNOWN)
            && Some(known) == from
        {
            // Best effort: a mark that stays behind makes the commit look like git's, never lost.
            let _ = repo.reference(KNOWN, to, true, "guard: a change");
        }
    }

    /// Looks whether the branch still goes on from what is known, and puts it
    /// back where it does not. To call with the write lock held, before
    /// anything is staged. True when the history had been rewritten.
    pub(crate) fn guard_mend(&self) -> Result<bool> {
        let repo = self.repo();
        let Some(known) = oid(&repo, KNOWN) else {
            return Ok(false);
        };
        let branch = repo
            .find_reference(BRANCH)
            .ok()
            .and_then(|r| r.symbolic_target().ok().flatten().map(str::to_owned));
        let Some(branch) = branch else {
            return Ok(false);
        };
        let head = head_of(&repo);
        let on_branch = repo
            .find_reference("HEAD")
            .ok()
            .and_then(|r| r.symbolic_target().ok().flatten().map(str::to_owned))
            .as_deref()
            == Some(branch.as_str());
        if head == Some(known) && on_branch {
            return Ok(false);
        }
        let _writing = Writing::start(&self.root);
        let goes_on =
            head.is_some_and(|h| h == known || repo.graph_descendant_of(h, known).unwrap_or(false));
        if let Some(head) = head.filter(|_| goes_on) {
            for id in Self::commits_after(&repo, head, Some(known), MOST_BY_GIT)? {
                repo.reference(&format!("{BY_GIT}{id}"), id, true, "guard: made with git")?;
            }
            if !on_branch {
                // The branch the agent left may have got commits of its own meanwhile.
                if let Some(was) = oid(&repo, &branch).filter(|was| {
                    *was != head && !repo.graph_descendant_of(head, *was).unwrap_or(true)
                }) {
                    repo.reference(&format!("{STRAY}{was}"), was, true, "guard: kept")?;
                }
                repo.reference(&branch, head, true, "guard: back on the branch")?;
                repo.set_head(&branch)?;
            }
            repo.reference(KNOWN, head, true, "guard: made with git")?;
            return Ok(false);
        }
        if let Some(head) = head {
            repo.reference(&format!("{STRAY}{head}"), head, true, "guard: kept")?;
            repo.reference(LEFT, head, true, "guard: rewritten")?;
        }
        repo.reference(&branch, known, true, "guard: the history as it was")?;
        repo.set_head(&branch)?;
        // The staging area follows the branch; the files are left alone.
        let mut index = Self::fresh_index(&repo)?;
        index.read_tree(&repo.find_commit(known)?.tree()?)?;
        index.write()?;
        Ok(true)
    }

    /// The line of history the last rewrite left, once: who asks looks at its files.
    pub(crate) fn guard_take_left(&self) -> Option<String> {
        let repo = self.repo();
        let left = oid(&repo, LEFT)?;
        drop_ref(&repo, LEFT);
        Some(left.to_string())
    }

    fn commits_after(
        repo: &Repository,
        to: Oid,
        from: Option<Oid>,
        most: usize,
    ) -> Result<Vec<Oid>> {
        let mut walk = repo.revwalk()?;
        walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)?;
        walk.push(to)?;
        if let Some(from) = from {
            walk.hide(from)?;
        }
        Ok(walk.take(most).collect::<std::result::Result<_, _>>()?)
    }

    /// The commits since `rev`, newest first.
    pub(crate) fn since(&self, rev: &str, most: usize) -> Result<Vec<CommitInfo>> {
        let repo = self.repo();
        let Some(head) = head_of(&repo) else {
            return Ok(Vec::new());
        };
        // A history that was renewed or begun again may not have it: then all of it is new.
        let known = Oid::from_str(rev)
            .ok()
            .filter(|id| repo.find_commit(*id).is_ok());
        Self::commits_after(&repo, head, known, most)?
            .into_iter()
            .map(|id| Ok(info(&repo.find_commit(id)?)))
            .collect()
    }

    /// The commits made with git, not by KastenFlow, while an agent was watched.
    pub(crate) fn made_with_git(&self) -> HashSet<String> {
        let repo = self.repo();
        let Ok(refs) = repo.references_glob(&format!("{BY_GIT}*")) else {
            return HashSet::new();
        };
        refs.flatten()
            .filter_map(|r| r.target())
            .map(|id| id.to_string())
            .collect()
    }

    /// The files `rev` touched against its first parent, a moved file as one.
    pub(crate) fn touched(&self, rev: &str) -> Result<Vec<Touch>> {
        let repo = self.repo();
        let commit = repo.revparse_single(rev)?.peel_to_commit()?;
        let parent = commit.parent(0).ok().map(|p| p.tree()).transpose()?;
        let mut diff = repo.diff_tree_to_tree(parent.as_ref(), Some(&commit.tree()?), None)?;
        diff.find_similar(Some(
            DiffFindOptions::new().renames(true).rename_limit(2000),
        ))?;
        let name = |file: git2::DiffFile| {
            file.path()
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_default()
        };
        Ok(diff
            .deltas()
            .map(|delta| match delta.status() {
                Delta::Added | Delta::Copied => Touch {
                    path: name(delta.new_file()),
                    what: FileWhat::Added,
                    from: None,
                },
                Delta::Deleted => Touch {
                    path: name(delta.old_file()),
                    what: FileWhat::Deleted,
                    from: None,
                },
                Delta::Renamed => Touch {
                    path: name(delta.new_file()),
                    what: FileWhat::Moved,
                    from: Some(name(delta.old_file())),
                },
                _ => Touch {
                    path: name(delta.new_file()),
                    what: FileWhat::Edited,
                    from: None,
                },
            })
            .collect())
    }

    /// Whether `path` is the same file at both revisions.
    pub(crate) fn same_at(&self, one: &str, other: &str, path: &str) -> Result<bool> {
        let repo = self.repo();
        let at = |rev: &str| -> Result<Option<Oid>> {
            let tree = repo.revparse_single(rev)?.peel_to_commit()?.tree()?;
            Ok(tree.get_path(Path::new(path)).ok().map(|e| e.id()))
        };
        Ok(at(one)? == at(other)?)
    }
}
