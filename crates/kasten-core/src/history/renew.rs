//! A new history for a vault whose old one is damaged: from here on, or the
//! one its backup holds. The damaged one is set aside first, never deleted,
//! and no file of the vault is touched: what differs from the entry this
//! computer was at when it last sent a backup is a change like any other, for
//! the next entry. What other computers sent after that comes with Get latest.

use std::fs;
use std::path::{Path, PathBuf};

use git2::{Oid, Repository};

use super::auth::GitToken;
use super::{History, aside, check_remote};
use crate::error::{Error, Result};
use crate::id::ulid_at;
use crate::time::Instant;

/// Where a vault's history can be brought back from.
#[derive(Debug, Clone)]
pub enum HistorySource {
    /// The backup repository, with the token to sign in with.
    Remote {
        url: String,
        token: Option<GitToken>,
    },
    /// A backup file.
    File(PathBuf),
}

/// The folder a history is put together in, gone again when dropped.
struct Work(PathBuf);

impl Drop for Work {
    fn drop(&mut self) {
        // Only what was fetched into Kasten's own cache a moment ago.
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// A history read from a backup, whole, waiting in the cache to take its
/// place in the vault.
pub(crate) struct Fetched {
    work: Work,
}

/// The entries the vault at `root` had on this computer, the newest first.
pub(crate) fn entries_before(root: &Path) -> Vec<String> {
    aside::entries(root)
}

/// Goes back to the newest entry of `known` the backup holds, if there is
/// one: from there on, the files here are this computer's own changes. From
/// the backup's newest, what another computer added since would count as
/// deleted here.
fn stand_where_we_were(
    repo: &Repository,
    header: &super::BundleHeader,
    known: &[String],
) -> Result<Oid> {
    let head = Oid::from_str(&header.head)?;
    let ours = known
        .iter()
        .filter_map(|id| Oid::from_str(id).ok())
        .find(|id| *id == head || repo.graph_descendant_of(head, *id).unwrap_or(false));
    let Some(id) = ours.filter(|id| *id != head) else {
        return Ok(head);
    };
    // A copy of the backup that nothing uses yet; the rest stays named.
    repo.reference(
        super::fetch::LATEST_REF,
        head,
        true,
        "latest: from the backup",
    )?;
    let branch = format!("refs/heads/{}", header.branch);
    repo.reference(&branch, id, true, "where this computer was")?;
    Ok(id)
}

/// Reads the whole history of `source` into the cache of the vault at `root`.
/// `known` are entries this computer had, the newest first. This may take
/// minutes on the network, so it needs no lock and changes nothing of the
/// vault's.
pub(crate) fn fetch_whole(
    root: &Path,
    source: &HistorySource,
    known: &[String],
) -> Result<Fetched> {
    let name = format!("history-{}", ulid_at(Instant::now().millis));
    let work = Work(root.join(".kasten/cache").join(name));
    crate::local_paths::check(&work.0)?;
    let repo = Repository::init(&work.0)?;
    let header = match source {
        HistorySource::Remote { url, token } => {
            check_remote(url)?;
            super::fetch::fill_from_remote(&repo, url, token.as_ref())?
        }
        HistorySource::File(file) => super::bundle::fill_from_bundle(&repo, file)?,
    };
    // Git's list of files as that entry has them, so that whatever the vault
    // holds instead shows as changed.
    let newest = repo.find_commit(stand_where_we_were(&repo, &header, known)?)?;
    let mut index = repo.index()?;
    index.read_tree(&newest.tree()?)?;
    index.write()?;
    Ok(Fetched { work })
}

/// Sets the history at `root` aside and starts a new one, with an entry of
/// everything in the vault. For the holder of the vault's write lock.
pub(crate) fn start_again(
    root: &Path,
    name: &str,
    now: Instant,
) -> Result<(History, Option<String>)> {
    let old = aside::set_aside(root, now)?;
    Ok((History::init(root, name)?, old))
}

/// Sets the history at `root` aside and puts `fetched` in its place. When that
/// fails the old one goes back, so there is never less than before. For the
/// holder of the vault's write lock.
pub(crate) fn put_in_place(
    root: &Path,
    fetched: Fetched,
    now: Instant,
) -> Result<(History, Option<String>)> {
    let old = aside::set_aside(root, now)?;
    let placed = crate::in_use::rename_folder(&fetched.work.0.join(".git"), &root.join(".git"));
    if let Err(err) = placed {
        if let Some(name) = &old {
            aside::put_back(root, name);
        }
        return Err(err.into());
    }
    let history = History::open(root)?
        .ok_or_else(|| Error::Git("the history from the backup is not there".into()))?;
    Ok((history, old))
}

impl History {
    /// Goes on with another history in the place of this one, which failed:
    /// `make` sets the old one aside and brings the new one. This one lets go
    /// of its files first, since some systems move no folder in use, and is
    /// opened again when `make` fails.
    pub(crate) fn replace(
        &self,
        make: impl FnOnce() -> Result<(History, Option<String>)>,
    ) -> Result<Option<String>> {
        let mut repo = self.repo();
        *repo = Repository::from_odb(git2::Odb::new()?)?;
        match make() {
            Ok((new, aside)) => {
                *repo = new.repo.into_inner().unwrap_or_else(|p| p.into_inner());
                drop(repo);
                *self.damage() = super::damage::Damage::default();
                self.left_out
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .clone_from(&new.left_out.into_inner().unwrap_or_else(|p| p.into_inner()));
                Ok(aside)
            }
            Err(err) => {
                if let Ok(old) = super::open_here(&self.root) {
                    *repo = old;
                }
                Err(err)
            }
        }
    }
}
