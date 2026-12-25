//! Reading from a backup: fetching its newest history into a ref of
//! Kasten's own, which only Get latest reads, never the person's branch;
//! a cheap look at where the backup stands; and cloning a backup into an
//! empty folder on a new computer.

use std::fs;
use std::path::Path;

use git2::build::CheckoutBuilder;
use git2::{AutotagOption, Direction, FetchOptions, Oid, RemoteCallbacks, Repository};

use super::auth::{GitToken, credentials};
use super::{BundleHeader, History, check_remote, keep_line_endings, plain};
use crate::error::{Error, Result};
use crate::id::ulid_at;
use crate::time::Instant;

/// Where a fetched backup's history waits for Get latest.
pub(crate) const LATEST_REF: &str = "refs/kasten/latest";

fn callbacks<'a>(config: &'a git2::Config, token: Option<&'a GitToken>) -> RemoteCallbacks<'a> {
    let mut callbacks = RemoteCallbacks::new();
    let mut attempts = 0;
    callbacks.credentials(move |url, username, allowed| {
        attempts += 1;
        credentials(config, url, username, allowed, token, attempts)
    });
    callbacks
}

/// The id `name` has on the remote, from the list of its refs.
fn listed(heads: &[git2::RemoteHead<'_>], name: &str) -> Option<Oid> {
    heads
        .iter()
        .find(|head| head.name() == name)
        .map(|head| head.oid())
}

/// The branches a new computer may take from a backup, the likeliest first:
/// the one its HEAD names, `main`, then any other. A safety copy of a
/// rewritten history is only taken when there is nothing else.
fn branches_to_take(heads: &[git2::RemoteHead<'_>], default: Option<String>) -> Vec<String> {
    let likely: Vec<String> = default
        .into_iter()
        .chain(["refs/heads/main".to_owned()])
        .filter(|name| listed(heads, name).is_some())
        .collect();
    if likely.is_empty() {
        let others = || {
            heads
                .iter()
                .map(|head| head.name())
                .filter(|name| name.starts_with("refs/heads/"))
        };
        return others()
            .find(|name| !name.starts_with("refs/heads/kasten/"))
            .or_else(|| others().next())
            .map(str::to_owned)
            .into_iter()
            .collect();
    }
    let mut once = Vec::new();
    for name in likely {
        if !once.contains(&name) {
            once.push(name);
        }
    }
    once
}

/// Where a branch waits while it is compared with another.
fn looked_at(n: usize) -> String {
    format!("refs/kasten/look/{n}")
}

/// Which of the fetched branches holds the newest notes: one with a vault in
/// it before one without, then the later commit. Two can both hold a vault
/// when somebody renamed the branch on one computer, and the one the server
/// calls its first may be months old.
fn newest(repo: &Repository, count: usize) -> Result<usize> {
    let mut best: Option<((bool, i64), usize)> = None;
    for n in 0..count {
        let commit = repo.find_commit(repo.refname_to_id(&looked_at(n))?)?;
        let vault = commit.tree()?.get_name(".kasten").is_some();
        let rank = (vault, commit.time().seconds());
        if best.is_none_or(|(held, _)| rank > held) {
            best = Some((rank, n));
        }
    }
    Ok(best.map_or(0, |(_, n)| n))
}

impl History {
    /// Where the backup's copy of this vault's branch stands, without
    /// fetching anything: None when the backup has no such branch yet.
    pub fn remote_head(&self, url: &str, token: Option<&GitToken>) -> Result<Option<String>> {
        check_remote(url)?;
        let branch = format!("refs/heads/{}", self.branch()?);
        let repo = self.own_repo()?;
        let config = super::auth::machine_config()?;
        let mut remote = repo.remote_anonymous(url)?;
        let said = |err: git2::Error| plain::said(&err, url);
        let connection = remote
            .connect_auth(Direction::Fetch, Some(callbacks(&config, token)), None)
            .map_err(said)?;
        Ok(listed(connection.list().map_err(said)?, &branch).map(|id| id.to_string()))
    }

    /// Fetches the backup's copy of this vault's branch into Kasten's own
    /// ref, never the person's branch. Answers what it fetched, or None
    /// when the backup has no such branch yet.
    pub fn fetch_latest(&self, url: &str, token: Option<&GitToken>) -> Result<Option<String>> {
        check_remote(url)?;
        let branch = format!("refs/heads/{}", self.branch()?);
        let repo = self.own_repo()?;
        let config = super::auth::machine_config()?;
        let mut remote = repo.remote_anonymous(url)?;
        let said = |err: git2::Error| plain::said(&err, url);
        let there = {
            let connection = remote
                .connect_auth(Direction::Fetch, Some(callbacks(&config, token)), None)
                .map_err(said)?;
            listed(connection.list().map_err(said)?, &branch)
        };
        let Some(there) = there else {
            return Ok(None);
        };
        let mut options = FetchOptions::new();
        options.remote_callbacks(callbacks(&config, token));
        options.download_tags(AutotagOption::None);
        // Kasten's own ref, which only Get latest reads: a fetch may move
        // it any way, as git moves a remote-tracking branch.
        let refspec = format!("+{branch}:{LATEST_REF}");
        remote
            .fetch(&[refspec.as_str()], Some(&mut options), None)
            .map_err(said)?;
        let fetched = repo.refname_to_id(LATEST_REF)?;
        if fetched != there {
            return Err(Error::Backup(
                "The backup changed while it was read; try again".into(),
            ));
        }
        Ok(Some(fetched.to_string()))
    }

    /// Fetches the backup's copy of this vault's branch once more, whole, into
    /// a new repository in `scratch_parent`, and reads back every object: a
    /// fetch into the vault's own history leaves out what is here already, so
    /// it never sees a damaged one. Answers how many there are.
    pub(crate) fn read_whole(
        &self,
        url: &str,
        token: Option<&GitToken>,
        scratch_parent: &Path,
    ) -> Result<usize> {
        check_remote(url)?;
        let branch = format!("refs/heads/{}", self.branch()?);
        let scratch =
            scratch_parent.join(format!("backup-check-{}", ulid_at(Instant::now().millis)));
        let read = (|| {
            let repo = Repository::init_bare(&scratch)?;
            let config = super::auth::machine_config()?;
            let mut options = FetchOptions::new();
            options.remote_callbacks(callbacks(&config, token));
            options.download_tags(AutotagOption::None);
            repo.remote_anonymous(url)?
                .fetch(
                    &[format!("+{branch}:{LATEST_REF}")],
                    Some(&mut options),
                    None,
                )
                .map_err(|err| plain::said(&err, url))?;
            super::bundle::read_all(&repo, repo.refname_to_id(LATEST_REF)?)
        })();
        // Kasten's own scratch copy, never the person's files.
        let _ = fs::remove_dir_all(&scratch);
        read
    }

    /// Puts a backup file's history into Kasten's own ref, as a fetch
    /// would, for getting the latest from a file.
    pub fn fetch_bundle(&self, path: &Path) -> Result<String> {
        let repo = self.own_repo()?;
        let header = super::bundle::index_into(&repo, path)?;
        let head = Oid::from_str(&header.head)?;
        super::bundle::read_all(&repo, head)?;
        repo.reference(LATEST_REF, head, true, "latest: from a backup file")?;
        Ok(header.head)
    }
}

/// Fetches a backup's whole history into `repo`, which is new and empty, and
/// makes its branch the current one. No file is written.
pub(super) fn fill_from_remote(
    repo: &Repository,
    url: &str,
    token: Option<&GitToken>,
) -> Result<BundleHeader> {
    let config = super::auth::machine_config()?;
    let mut remote = repo.remote_anonymous(url)?;
    let said = |err: git2::Error| plain::said(&err, url);
    let branches = {
        let connection = remote
            .connect_auth(Direction::Fetch, Some(callbacks(&config, token)), None)
            .map_err(said)?;
        let default = connection
            .default_branch()
            .ok()
            .and_then(|name| name.as_str().ok().map(str::to_owned));
        branches_to_take(connection.list().map_err(said)?, default)
    };
    if branches.is_empty() {
        return Err(Error::Invalid("This backup holds no notes yet".into()));
    }
    let mut options = FetchOptions::new();
    options.remote_callbacks(callbacks(&config, token));
    options.download_tags(AutotagOption::None);
    let refspecs: Vec<String> = branches
        .iter()
        .enumerate()
        .map(|(n, branch)| format!("{branch}:{}", looked_at(n)))
        .collect();
    remote
        .fetch(&refspecs, Some(&mut options), None)
        .map_err(said)?;
    let taken = newest(repo, branches.len())?;
    let branch = &branches[taken];
    let short = branch
        .strip_prefix("refs/heads/")
        .filter(|b| git2::Reference::is_valid_name(&format!("refs/heads/{b}")))
        .ok_or_else(|| {
            Error::Invalid("The backup's branch has a name KastenFlow can't use".into())
        })?
        .to_owned();
    let head = repo.refname_to_id(&looked_at(taken))?;
    // A branch that does not exist yet: nothing to overwrite.
    repo.reference(branch, head, false, "restored from the backup")?;
    repo.set_head(branch)?;
    for n in 0..branches.len() {
        repo.find_reference(&looked_at(n))?.delete()?;
    }
    Ok(BundleHeader {
        head: head.to_string(),
        branch: short,
    })
}

/// Clones a backup remote into `target`, which must be missing or an
/// empty folder, for a new computer. The vault is built in a hidden
/// folder beside it and moved into place only when whole.
pub fn clone_backup(url: &str, token: Option<&GitToken>, target: &Path) -> Result<BundleHeader> {
    check_remote(url)?;
    if target.exists() && fs::read_dir(target)?.next().is_some() {
        return Err(Error::Invalid(format!(
            "{} has files in it. Restore into an empty folder, so nothing there is overwritten",
            target.display()
        )));
    }
    let parent = target
        .parent()
        .ok_or_else(|| Error::Invalid("Restore into a folder inside another one".into()))?;
    fs::create_dir_all(parent)?;
    let work = parent.join(format!(
        ".kasten-restore-{}",
        ulid_at(Instant::now().millis)
    ));
    let built = (|| {
        let repo = Repository::init(&work)?;
        keep_line_endings(&repo)?;
        // A link in the backup is written as a plain file: it never points
        // outside the vault.
        repo.config()?.set_bool("core.symlinks", false)?;
        let header = fill_from_remote(&repo, url, token)?;
        // The folder is new and empty: nothing there to keep.
        repo.checkout_head(Some(CheckoutBuilder::new().force()))?;
        Ok(header)
    })();
    let placed = built.and_then(|header| {
        super::bundle::into_place(&work, target)?;
        Ok(header)
    });
    if placed.is_err() {
        // Only the hidden folder this restore made.
        let _ = fs::remove_dir_all(&work);
    }
    placed
}
