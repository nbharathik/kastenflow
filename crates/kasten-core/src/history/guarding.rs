//! Watching over the history itself while an agent has a shell in the vault.
//! The newest commit KastenFlow made is noted in a ref of its own, which also
//! keeps it from being cleaned away. When the branch no longer goes on from
//! it (a reset, an amend, a rebase, another branch checked out), the branch is
//! put where it was: that only adds back what was there. The files stay as
//! they are, and what differs in them goes into history as any change from
//! outside does. Commits made with git by hand are kept, and noted as such.
//!
//! The agent can reach those refs too, so the app also keeps the mark in its
//! own memory. It holds when the refs are gone or say something else.

use std::collections::HashSet;
use std::path::Path;
use std::sync::MutexGuard;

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

/// The branch history is on, and the newest commit that is known.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Mark {
    branch: String,
    known: Oid,
}

impl Mark {
    /// What the refs in the vault say.
    fn noted(repo: &Repository) -> Option<Mark> {
        Some(Mark {
            branch: points_to(repo, BRANCH)?,
            known: oid(repo, KNOWN)?,
        })
    }

    /// Where the history stands now, when it is on a branch.
    pub(super) fn of(repo: &Repository) -> Option<Mark> {
        let head = repo.head().ok()?;
        let branch = head.name().ok()?.to_owned();
        branch.starts_with("refs/heads/").then_some(Mark {
            branch,
            known: head.target()?,
        })
    }

    fn note(&self, repo: &Repository, why: &str) -> Result<()> {
        repo.reference_symbolic(BRANCH, &self.branch, true, why)?;
        repo.reference(KNOWN, self.known, true, why)?;
        Ok(())
    }
}

/// The ref that the symbolic ref `name` names.
fn points_to(repo: &Repository, name: &str) -> Option<String> {
    let found = repo.find_reference(name).ok()?;
    found.symbolic_target().ok().flatten().map(str::to_owned)
}

fn goes_on(repo: &Repository, to: Oid, from: Oid) -> bool {
    to == from || repo.graph_descendant_of(to, from).unwrap_or(false)
}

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
        if self.mark_now(&repo).is_none()
            && let Some(mark) = Mark::of(&repo)
        {
            mark.note(&repo, "guard: begin")?;
        }
        // Another session may be watched already: what it knows holds.
        let mark = self.mark_now(&repo);
        *self.mark() = mark;
        Ok(())
    }

    fn mark(&self) -> MutexGuard<'_, Option<Mark>> {
        self.mark.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// The mark that holds: the refs' when it goes on from the one in memory
    /// (another program made a change through KastenFlow), else memory's.
    fn mark_now(&self, repo: &Repository) -> Option<Mark> {
        let noted = Mark::noted(repo);
        let mut own = self.mark();
        let Some(mark) = own.as_mut() else {
            return noted;
        };
        if let Some(noted) = noted
            && goes_on(repo, noted.known, mark.known)
        {
            mark.known = noted.known;
        }
        Some(mark.clone())
    }

    /// Whether the vault's history no longer has the commit it goes on from:
    /// another one stands in its place.
    pub(crate) fn guard_lost(&self) -> bool {
        let Some(mark) = self.mark().clone() else {
            return false;
        };
        // Read anew: the one that is open remembers what it has seen.
        !super::open_here(&self.root).is_ok_and(|now| now.find_commit(mark.known).is_ok())
    }

    /// Goes on from the history as it is now, which KastenFlow or the person
    /// put there: when `lost_only`, only if what was known is not in it.
    pub(crate) fn guard_anew(&self, lost_only: bool) -> Result<()> {
        let repo = self.repo();
        let mut own = self.mark();
        if let Some(mark) = own.as_mut() {
            if !(lost_only && repo.find_commit(mark.known).is_ok())
                && let Some(now) = Mark::of(&repo)
            {
                *mark = now;
            }
            mark.note(&repo, "guard: begin")?;
        }
        Ok(())
    }

    /// After a crash: goes on from `mark`, which the held history gave, when this history has it.
    pub(super) fn guard_recall(&self, mark: Mark) {
        if self.repo().find_commit(mark.known).is_ok() {
            *self.mark() = Some(mark);
        }
    }

    /// Nothing is watched any more.
    pub(crate) fn guard_over(&self) {
        *self.mark() = None;
        let repo = self.repo();
        for name in [KNOWN, BRANCH, LEFT] {
            drop_ref(&repo, name);
        }
    }

    /// The history goes on from `from` to `to` by KastenFlow's own hand.
    pub(super) fn guard_follow(&self, repo: &Repository, from: Option<Oid>, to: Oid) {
        if let Some(mark) = self.mark().as_mut()
            && Some(mark.known) == from
        {
            mark.known = to;
        }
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
        let Some(mark) = self.mark_now(&repo) else {
            return Ok(false);
        };
        if Mark::noted(&repo).as_ref() != Some(&mark) {
            mark.note(&repo, "guard: noted again")?;
        }
        let Mark { branch, known } = mark;
        let head = head_of(&repo);
        let on_branch = points_to(&repo, "HEAD").as_deref() == Some(branch.as_str());
        if head == Some(known) && on_branch {
            return Ok(false);
        }
        let _writing = Writing::start(&self.root);
        if let Some(head) = head.filter(|head| goes_on(&repo, *head, known)) {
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
            if let Some(mark) = self.mark().as_mut() {
                mark.known = head;
            }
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
        // Along the vault's own line: a branch that was merged in counts with its merge.
        let mut walk = repo.revwalk()?;
        walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)?;
        walk.simplify_first_parent()?;
        walk.push(head)?;
        if let Some(known) = known {
            walk.hide(known)?;
        }
        walk.take(most)
            .collect::<std::result::Result<Vec<_>, _>>()?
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
