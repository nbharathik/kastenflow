//! What becomes of a damaged `.git` when the vault opens. A few of its files
//! only repeat what the others say: git's own list of the files, its
//! settings, and which commit is the newest. When one of those was cut short
//! (the power went, a disk was full) it is written again from the rest, and
//! what it held is kept beside it. Anything worse is left as it is and told,
//! so that the vault opens without its history and the person decides.

use std::fs;
use std::path::Path;

use git2::{ErrorCode, Oid, Repository};

use super::folder::{has_git_folder, stays_inside};
use super::loose::may_read;
use super::trust::{self, GitAsks};
use super::{History, open_here};
use crate::aside::keep_aside;
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::lock::WriteLock;

/// What a repository of Kasten's own needs to be told; the rest is written
/// when it is opened.
const PLAIN_CONFIG: &str = "[core]\n\trepositoryformatversion = 0\n\tbare = false\n";

/// What a vault has for a history.
pub(crate) enum Found {
    /// None was started.
    None,
    /// One to go on with, and what was put right in it, if anything was.
    Open(Box<History>, Option<String>),
    /// One the person has to say a word on first (history/trust.rs).
    Asks(GitAsks),
    /// One that cannot be used, and why, without a full stop.
    Broken(String),
}

/// Looks for the vault's history and puts right what can be known for
/// certain. Never an error: a vault opens without its history too.
pub(crate) fn find(root: &Path, lock: &WriteLock) -> Found {
    if matches!(has_git_folder(root), Ok(true)) {
        match trust::asks(root) {
            Ok(None) => {}
            Ok(Some(asks)) => return Found::Asks(asks),
            Err(why) => return Found::Broken(plain(&why)),
        }
        // Before anything reads it. What cannot be moved is met again below.
        let _ = super::loose::set_aside_at_the_start(root, lock);
    }
    let first = match open_sound(root) {
        Ok(Some(history)) => return Found::Open(Box::new(history), None),
        Ok(None) => return none(root),
        Err(why) => why,
    };
    // Under the write lock, and looked at again there: another program of
    // Kasten's may be mending the same.
    let mended = lock.hold(|| {
        if let Ok(Some(history)) = open_sound(root) {
            return Ok((history, None));
        }
        let what = mend(root)?;
        let history = open_sound(root)?.ok_or(first)?;
        Ok((history, (!what.is_empty()).then(|| said(&what))))
    });
    match mended {
        Ok((history, what)) => Found::Open(Box::new(history), what),
        Err(why) => Found::Broken(plain(&why)),
    }
}

fn said(what: &[&str]) -> String {
    format!(
        "History had a damaged file ({}), which was written again. The damaged one is kept in the vault's .git folder",
        what.join(", ")
    )
}

/// `why` as the end of a sentence.
fn plain(why: &Error) -> String {
    let text = match why {
        Error::Git(text) => format!("its files are damaged ({text})"),
        other => other.to_string(),
    };
    text.trim_end_matches('.').to_owned()
}

/// A vault without `.git`: one that never had a history, or one whose
/// history was set aside before the new one was there.
fn none(root: &Path) -> Found {
    match super::aside::newest(root) {
        Some(name) => Found::Broken(format!(
            "the damaged one was set aside as {name}, and a new one has not been started yet"
        )),
        None => Found::None,
    }
}

/// `History::open`, for a repository that can be read and added to.
fn open_sound(root: &Path) -> Result<Option<History>> {
    if !has_git_folder(root)? {
        return Ok(None);
    }
    let repo = open_here(root)?;
    stays_inside(&repo, root)?;
    repo.index()?.read(true)?;
    if newest(&repo)?.is_none()
        && let Some(branch) = branch(root)
        && !logged(root, &branch).is_empty()
    {
        // Going on from here would start a second history next to the first.
        return Err(Error::Git("its newest entry is not named any more".into()));
    }
    History::open(root)
}

/// The newest commit, with the list of what it holds, or None before the
/// first.
pub(super) fn newest(repo: &Repository) -> Result<Option<Oid>> {
    let id = newest_id(repo)?;
    if let Some(id) = id {
        let tree = repo.find_commit(id)?.tree_id();
        may_read(&repo.path().join("objects"), tree)?;
        repo.find_tree(tree)?;
    }
    Ok(id)
}

/// The newest commit, or None before the first.
pub(super) fn newest_id(repo: &Repository) -> Result<Option<Oid>> {
    match repo.head() {
        Ok(head) => {
            if let Some(id) = head.target() {
                may_read(&repo.path().join("objects"), id)?;
            }
            Ok(Some(head.peel_to_commit()?.id()))
        }
        Err(err) if err.code() == ErrorCode::UnbornBranch => Ok(None),
        Err(err) => Err(err.into()),
    }
}

/// Writes again what the rest of the repository tells. Each step keeps the
/// damaged file first, so one cut short loses nothing. Returns what it put
/// right.
fn mend(root: &Path) -> Result<Vec<&'static str>> {
    // A link or a file in its place is not Kasten's to mend.
    if !has_git_folder(root)? {
        return Ok(Vec::new());
    }
    let git = root.join(".git");
    let mut done = Vec::new();

    let config = git.join("config");
    if git2::Config::open(&config).is_err() || config_is_garbage(&config) {
        replace(&config, &config, PLAIN_CONFIG)?;
        done.push("its settings");
    }

    if branch(root).is_none() && !names_a_commit(&git.join("HEAD")) {
        let branch = only_branch(&git)
            .ok_or_else(|| Error::Git("its newest entry is not named any more".into()))?;
        let head = git.join("HEAD");
        replace(&head, &head, &format!("ref: refs/heads/{branch}\n"))?;
        done.push("the name of its branch");
    }

    let mut repo = open_here(root)?;
    stays_inside(&repo, root)?;
    if matches!(newest_id(&repo), Ok(Some(_))) && newest(&repo).is_err() {
        // Its list of folders can be written again from git's list of files.
        super::heal::write_newest_again(root);
        repo = open_here(root)?;
        if newest(&repo).is_ok() {
            done.push("a part of its newest entry");
        }
    }
    if let Some(branch) = branch(root)
        && !matches!(newest(&repo), Ok(Some(_)))
    {
        // Git notes every commit it makes on a branch in a log of its own.
        let ids = logged(root, &branch);
        if let Some(at) = ids
            .iter()
            .rposition(|id| super::heal::whole(&repo, root, *id))
        {
            let id = ids[at];
            // What cannot be read of the ones after it would keep the same
            // from being written for the entry that takes their place.
            for left in &ids[at + 1..] {
                super::heal::set_commit_aside(&repo, root, *left)?;
            }
            let file = git.join("refs/heads").join(&branch);
            // Beside it, the copy would be a branch of that name.
            replace(
                &file,
                &git.join(branch.replace('/', "-")),
                &format!("{id}\n"),
            )?;
            done.push("which entry is the newest");
        }
    }

    let index = git.join("index");
    if repo.index().and_then(|mut list| list.read(true)).is_err() && index.exists() {
        keep_aside(&index, &fs::read(&index)?)?;
        rewrite_index(root, &index)?;
        done.push("its list of files");
    }
    Ok(done)
}

/// Writes git's list of files as the newest entry has them, in the place of
/// the damaged one: whole first, under a name that is swept up if this stops.
fn rewrite_index(root: &Path, index: &Path) -> Result<()> {
    let cache = root.join(".kasten/cache");
    fs::create_dir_all(&cache)?;
    let new = crate::atomic::temp_path(&cache.join("index"));
    let mut list = git2::Index::open(&new)?;
    let repo = open_here(root)?;
    if let Ok(Some(id)) = newest(&repo) {
        list.read_tree(&repo.find_commit(id)?.tree()?)?;
    }
    list.write()?;
    crate::in_use::rename(&new, index)?;
    Ok(())
}

/// Keeps what `file` holds under a free name beside `beside` and writes
/// `text` in its place.
fn replace(file: &Path, beside: &Path, text: &str) -> Result<()> {
    if let Some(held) = crate::in_use::read_if_there(file)? {
        keep_aside(beside, &held)?;
    }
    write_atomic(file, text.as_bytes())?;
    Ok(())
}

/// Whether git's settings file holds bytes no text has: what a file looks
/// like whose contents never reached the disk.
fn config_is_garbage(file: &Path) -> bool {
    fs::read(file).is_ok_and(|bytes| bytes.contains(&0))
}

/// The branch `HEAD` names.
fn branch(root: &Path) -> Option<String> {
    let text = fs::read_to_string(root.join(".git/HEAD")).ok()?;
    let name = text.trim_end().strip_prefix("ref: ")?;
    git2::Reference::is_valid_name(name)
        .then(|| name.strip_prefix("refs/heads/").map(str::to_owned))
        .flatten()
}

/// Whether `HEAD` names a commit itself, as after a checkout by hand.
fn names_a_commit(head: &Path) -> bool {
    fs::read_to_string(head)
        .is_ok_and(|text| text.trim_end().len() == 40 && Oid::from_str(text.trim_end()).is_ok())
}

/// The branch to go on with when `HEAD` does not say: `main`, or the only
/// one there is.
fn only_branch(git: &Path) -> Option<String> {
    let mut names: Vec<String> = fs::read_dir(git.join("refs/heads"))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| git2::Reference::is_valid_name(&format!("refs/heads/{name}")))
        .collect();
    if names.iter().any(|name| name == "main") {
        return Some("main".to_owned());
    }
    (names.len() == 1).then(|| names.remove(0))
}

/// The commits git's log names for `branch`, the oldest first.
fn logged(root: &Path, branch: &str) -> Vec<Oid> {
    logged_in(&root.join(".git/logs/refs/heads").join(branch))
}

/// The commits a log of git's names, the oldest first.
pub(super) fn logged_in(log: &Path) -> Vec<Oid> {
    let log = fs::read(log).unwrap_or_default();
    String::from_utf8_lossy(&log)
        .lines()
        .filter_map(|line| Oid::from_str(line.split(' ').nth(1)?).ok())
        .filter(|id| !id.is_zero())
        .collect()
}
