//! A second hold on the history while an agent has a shell in the vault: the
//! files of `.git` that make up history, held outside the vault. Objects are
//! never changed once written, so a hard link is enough and costs no space;
//! a drive that has none gets copies. Should `.git` go, it is made again from
//! here, and the files in the vault are not touched.

use std::fs;
use std::io;
use std::path::Path;

use super::History;
use crate::error::Result;

/// What is copied anew each time: small, and changed in place.
const SMALL: [&str; 5] = ["HEAD", "config", "packed-refs", "shallow", "info/exclude"];

/// Whether the history in `git` cannot be opened for want of its files.
pub(crate) fn is_gone(git: &Path) -> bool {
    !git.join("HEAD").is_file() || !git.join("objects").is_dir() || !git.join("refs").is_dir()
}

fn hold(from: &Path, to: &Path) -> io::Result<()> {
    if fs::symlink_metadata(to).is_ok() {
        return Ok(());
    }
    match fs::hard_link(from, to) {
        Ok(()) => Ok(()),
        Err(_) => fs::copy(from, to).map(|_| ()),
    }
}

/// Every file below `from` to `to`; with `anew`, over the ones there.
fn each(from: &Path, to: &Path, anew: bool) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let (at, name) = (entry.path(), entry.file_name());
        let kind = entry.file_type()?;
        let there = to.join(&name);
        if kind.is_dir() {
            each(&at, &there, anew)?;
        } else if kind.is_file() && !name.to_string_lossy().ends_with(".lock") {
            let done = if anew {
                fs::copy(&at, &there).map(|_| ())
            } else {
                hold(&at, &there)
            };
            // Git tidies while this reads: a file that went is in a pack by now.
            if let Err(err) = done
                && err.kind() != io::ErrorKind::NotFound
            {
                return Err(err);
            }
        }
    }
    Ok(())
}

/// The parts from `from` to `to`, objects first, so that no ref names one that is not there.
fn parts(from: &Path, to: &Path) -> io::Result<()> {
    each(&from.join("objects"), &to.join("objects"), false)?;
    each(&from.join("refs"), &to.join("refs"), true)?;
    fs::create_dir_all(to.join("info"))?;
    for name in SMALL {
        match fs::copy(from.join(name), to.join(name)) {
            Err(err) if err.kind() != io::ErrorKind::NotFound => return Err(err),
            _ => {}
        }
    }
    Ok(())
}

impl History {
    /// Holds the history as it is now in `dir`, which is KastenFlow's own folder outside the vault.
    pub(crate) fn shelter(&self, dir: &Path) -> Result<()> {
        // A pack git makes meanwhile is there before the objects in it go, so
        // a second look finds what the first one missed.
        let git = self.root.join(".git");
        parts(&git, dir)?;
        each(&git.join("objects"), &dir.join("objects"), false)?;
        Ok(())
    }

    /// Whether the vault's history has entries after the newest one `dir`
    /// holds. Not so for one that was rewritten: that is mended first.
    pub(crate) fn has_grown_since(&self, dir: &Path) -> bool {
        type Found<T> = std::result::Result<T, git2::Error>;
        let newest = |repo: &git2::Repository| -> Found<git2::Oid> {
            Ok(repo.head()?.peel_to_commit()?.id())
        };
        let grown = || -> Found<bool> {
            let held = newest(&git2::Repository::open(dir)?)?;
            let repo = self.repo();
            repo.graph_descendant_of(newest(&repo)?, held)
        };
        grown().unwrap_or(false)
    }

    /// Whether the vault's history has all that `dir` holds, by its newest entry.
    pub(crate) fn has_sheltered(&self, dir: &Path) -> bool {
        let newest =
            git2::Repository::open(dir).and_then(|held| Ok(held.head()?.peel_to_commit()?.id()));
        newest.is_ok_and(|id| self.repo().find_commit(id).is_ok())
    }
}

/// Makes the `.git` of the vault at `root` again from `dir`, when its files
/// went. True when it did.
pub(crate) fn bring_back(root: &Path, dir: &Path) -> Result<bool> {
    let git = root.join(".git");
    if !is_gone(&git) || is_gone(dir) {
        return Ok(false);
    }
    fs::create_dir_all(&git)?;
    parts(dir, &git)?;
    let repo = super::open_here(root)?;
    let mut index = History::fresh_index(&repo)?;
    index.read_tree(&repo.head()?.peel_to_tree()?)?;
    index.write()?;
    Ok(true)
}
