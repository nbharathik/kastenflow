//! What an agent's change, or a batch, is about to do to the vault's files,
//! noted on disk before each step. A program can be ended at any moment: an
//! agent is stopped, a command-line agent ends the server it started, the app
//! quits, the power goes. The change is then half made, in no commit, and
//! nothing says whose it was: it would go into History as made outside the app
//! and count against nobody. Whoever takes the write lock next finds the note
//! and puts the files back as they were (`WriteLock::hold`), so a change is
//! made whole, committed and counted, or it never happened.
//!
//! The notes are a folder in the vault's cache: `steps.jsonl`, whose first line
//! says where History was and each further line one step, and the files as they
//! were before, by number. They are written under the write lock by the thread
//! that makes the change, and are gone when it is done.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::atomic::{create_atomic, read_if_there, write_atomic};
use crate::history::History;
use crate::in_use::Patience;
use crate::smart::hash_bytes;
use crate::vault::Vault;

const FOLDER: &str = ".kasten/cache/underway";
const STEPS: &str = "steps.jsonl";
/// Kasten's cache is not part of a change: it is made again when it is gone.
const CACHE: &str = ".kasten/cache/";

/// The first line: the commit History was at, if it has one.
#[derive(Debug, Serialize, Deserialize)]
struct Start {
    head: Option<String>,
}

/// What was at a path before a step.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Had {
    Nothing,
    /// A file, kept under this number.
    Kept(usize),
    /// Something that is not a plain file: never touched when putting back.
    Other,
}

/// A step as it is about to be taken. Paths are the vault's own, with `/`;
/// `folders` are the ones the step has to make, the outermost first.
#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase")]
enum Step {
    Write {
        path: String,
        had: Had,
        /// The hash of what is written: a file with any other text is
        /// somebody else's by now.
        now: String,
        folders: Vec<String>,
    },
    Move {
        from: String,
        to: String,
        folders: Vec<String>,
    },
    Remove {
        path: String,
        had: Had,
    },
}

/// The change this thread is making.
struct Change {
    root: PathBuf,
    head: Option<String>,
    /// Made with the first step: a change that writes nothing leaves nothing.
    steps: Option<File>,
    kept: usize,
    /// Every path a step touched, as it was before the first one that did.
    was: BTreeMap<String, Was>,
}

/// A path before the change, and which skill it held: the page's text when it was one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Was {
    pub(crate) there: bool,
    pub(crate) skill: Option<String>,
}

thread_local! {
    static CHANGE: RefCell<Option<Change>> = const { RefCell::new(None) };
}

impl Change {
    fn folder(&self) -> PathBuf {
        self.root.join(FOLDER)
    }

    /// The vault's path of `file`, when a step on it is to be noted.
    fn path_of(&self, file: &Path) -> Option<String> {
        let rel = file.strip_prefix(&self.root).ok()?.to_str()?;
        let rel = if cfg!(windows) {
            rel.replace('\\', "/")
        } else {
            rel.to_owned()
        };
        (!rel.is_empty() && !rel.starts_with(CACHE)).then_some(rel)
    }

    /// The folders `file` needs that are not there, the outermost first.
    fn folders_for(&self, file: &Path) -> Vec<String> {
        let mut missing: Vec<String> = file
            .ancestors()
            .skip(1)
            .take_while(|dir| fs::symlink_metadata(dir).is_err())
            .filter_map(|dir| self.path_of(dir))
            .collect();
        missing.reverse();
        missing
    }

    /// Remembers how `path` is now, unless an earlier step touched it.
    fn remember(&mut self, path: String) {
        let root = &self.root;
        self.was
            .entry(path)
            .or_insert_with_key(|path| look(root, path));
    }

    /// Opens the notes, clearing away any leftover first.
    fn begin(&mut self) -> io::Result<()> {
        if self.steps.is_some() {
            return Ok(());
        }
        let folder = self.folder();
        crate::local_paths::check(&folder)?;
        fs::create_dir_all(&folder)?;
        clear(&self.root);
        let mut steps = OpenOptions::new()
            .create_new(true)
            .append(true)
            .open(folder.join(STEPS))?;
        line(
            &mut steps,
            &Start {
                head: self.head.clone(),
            },
        )?;
        self.steps = Some(steps);
        Ok(())
    }

    /// Keeps what `file` holds. Files are replaced and never written over, so
    /// a second name for it is a copy that costs nothing.
    fn keep(&mut self, file: &Path) -> io::Result<Had> {
        match fs::symlink_metadata(file) {
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(Had::Nothing),
            Err(err) => return Err(err),
            Ok(meta) if !meta.is_file() => return Ok(Had::Other),
            Ok(_) => {}
        }
        let number = self.kept;
        let copy = self.folder().join(number.to_string());
        if fs::hard_link(file, &copy).is_err() {
            fs::copy(file, &copy)?;
        }
        self.kept += 1;
        Ok(Had::Kept(number))
    }

    fn note(&mut self, step: &Step) -> io::Result<()> {
        match &mut self.steps {
            Some(steps) => line(steps, step),
            None => Ok(()),
        }
    }
}

/// Adds one line and sees it to the disk: a step is only taken once it is noted.
fn line(file: &mut File, what: &impl Serialize) -> io::Result<()> {
    let mut text = serde_json::to_string(what).map_err(io::Error::other)?;
    text.push('\n');
    file.write_all(text.as_bytes())?;
    file.sync_data()
}

/// Runs `note` on the change this thread makes, if it makes one.
fn noting(note: impl FnOnce(&mut Change) -> io::Result<()>) -> io::Result<()> {
    CHANGE.with(|change| match change.borrow_mut().as_mut() {
        Some(change) => note(change),
        None => Ok(()),
    })
}

/// `file` is about to hold `bytes`.
pub(crate) fn writing(file: &Path, bytes: &[u8]) -> io::Result<()> {
    noting(|change| {
        let Some(path) = change.path_of(file) else {
            return Ok(());
        };
        change.begin()?;
        change.remember(path.clone());
        let step = Step::Write {
            path,
            had: change.keep(file)?,
            now: hash_bytes(bytes),
            folders: change.folders_for(file),
        };
        change.note(&step)
    })
}

/// The file or folder `from` is about to go to `to`, where nothing is.
pub(crate) fn moving(from: &Path, to: &Path) -> io::Result<()> {
    noting(|change| {
        let (Some(was), Some(goes)) = (change.path_of(from), change.path_of(to)) else {
            return Ok(());
        };
        change.begin()?;
        // A folder takes all that is in it along.
        let mut files = Vec::new();
        files_in(from, "", &mut files);
        for file in files {
            change.remember(format!("{was}{file}"));
            change.remember(format!("{goes}{file}"));
        }
        let step = Step::Move {
            from: was,
            to: goes,
            folders: change.folders_for(to),
        };
        change.note(&step)
    })
}

/// `file` is about to be taken away.
pub(crate) fn removing(file: &Path) -> io::Result<()> {
    noting(|change| {
        let Some(path) = change.path_of(file) else {
            return Ok(());
        };
        change.begin()?;
        change.remember(path.clone());
        let step = Step::Remove {
            path,
            had: change.keep(file)?,
        };
        change.note(&step)
    })
}

/// The file at the vault's `path` as it is now.
fn look(root: &Path, path: &str) -> Was {
    let file = root.join(path);
    let there = file.is_file();
    let skill = (there && crate::note_name::is_note(path) && !path.starts_with('.'))
        .then(|| crate::note_text::read_with_encoding(&file).ok())
        .flatten()
        .map(|(text, _)| text)
        .filter(|text| crate::skills::is_skill_text(path, text));
    Was { there, skill }
}

/// Every path the change this thread makes touched so far: as it was, and as it is now.
pub(crate) fn touched() -> Vec<(String, Was, Was)> {
    CHANGE.with(|change| {
        let change = change.borrow();
        let Some(change) = change.as_ref() else {
            return Vec::new();
        };
        let now = |path: &str| look(&change.root, path);
        change
            .was
            .iter()
            .map(|(path, was)| (path.clone(), was.clone(), now(path)))
            .collect()
    })
}

/// Runs `undoing`, which takes steps back in turn, the last first. That is not
/// noted: however far it comes, what is left is the start of the change, and
/// the notes of that still say how to go on.
pub(crate) fn unnoted<T>(undoing: impl FnOnce() -> T) -> T {
    let change = CHANGE.with(|change| change.borrow_mut().take());
    let out = undoing();
    CHANGE.with(|now| *now.borrow_mut() = change);
    out
}

/// Puts back what the change this thread makes did so far; what it does from
/// here on is not noted any more.
pub(crate) fn stop_and_put_back() {
    if let Some(change) = CHANGE.with(|change| change.borrow_mut().take()) {
        put_back(&change.root);
    }
}

/// While it lives, the steps this thread takes are noted. Dropped, the change
/// is done and the notes go; after a panic they stay, for whoever takes the
/// write lock next.
pub(crate) struct Underway(PathBuf);

impl Underway {
    /// To be called under the write lock, with the commit History is at. None
    /// for a part of a change that is noted already.
    pub(crate) fn start(root: &Path, head: Option<String>) -> Option<Underway> {
        CHANGE.with(|change| {
            let mut change = change.borrow_mut();
            if change.is_some() {
                return None;
            }
            *change = Some(Change {
                root: root.to_owned(),
                head,
                steps: None,
                kept: 0,
                was: BTreeMap::new(),
            });
            Some(Underway(root.to_owned()))
        })
    }

    /// The change failed: what it left behind is put back at once. Gives the
    /// paths that were.
    pub(crate) fn failed(self) -> Vec<String> {
        CHANGE.with(|change| change.borrow_mut().take());
        put_back(&self.0)
    }
}

impl Drop for Underway {
    fn drop(&mut self) {
        let noted = CHANGE
            .with(|change| change.borrow_mut().take())
            .is_some_and(|change| change.steps.is_some());
        if noted && !std::thread::panicking() {
            clear(&self.0);
        }
    }
}

/// Whether a change is noted: one under way, or one that was cut short.
pub(crate) fn is_noted(root: &Path) -> bool {
    root.join(FOLDER).join(STEPS).is_file()
}

/// Takes the notes away: the steps first, without which the rest says nothing.
fn clear(root: &Path) {
    let folder = root.join(FOLDER);
    let mut patience = Patience::for_many();
    let _ = patience.remove_file(&folder.join(STEPS));
    for entry in fs::read_dir(&folder).into_iter().flatten().flatten() {
        let name = entry.file_name();
        let numbered = name
            .to_str()
            .is_some_and(|name| name.bytes().all(|b| b.is_ascii_digit()));
        if numbered && entry.file_type().is_ok_and(|kind| kind.is_file()) {
            let _ = patience.remove_file(&entry.path());
        }
    }
}

/// Puts back what a change that was cut short did, and gives the paths it may
/// have touched. Only for the holder of the write lock: no change is under way
/// then. A file that holds something else than the change wrote was changed by
/// somebody since, and stays. Nothing is put back once the change is committed,
/// or when History moved on otherwise.
pub(crate) fn put_back(root: &Path) -> Vec<String> {
    let folder = root.join(FOLDER);
    let Ok(text) = fs::read_to_string(folder.join(STEPS)) else {
        return Vec::new();
    };
    let mut lines = text.lines();
    let start: Option<Start> = lines
        .next()
        .and_then(|first| serde_json::from_str(first).ok());
    // The last line may be cut short: its step was not taken then.
    let steps: Vec<Step> = lines
        .map_while(|line| serde_json::from_str(line).ok())
        .collect();
    let mut touched = Vec::new();
    if let (Some(start), Ok(vault)) = (start, Vault::open(root)) {
        let history = History::open(root).ok().flatten();
        if history.as_ref().and_then(History::head) == start.head {
            for step in steps.iter().rev() {
                // One that cannot be put back stays as it is; the rest still go.
                let _ = undo(&vault, &folder, step, &mut touched);
            }
            // The commit may have been half made: what it staged goes back too.
            if let Some(history) = history.filter(|h| h.held_by().is_none()) {
                let _ = history.restage(&touched);
            }
        }
    }
    clear(root);
    touched.sort();
    touched.dedup();
    touched
}

fn undo(vault: &Vault, folder: &Path, step: &Step, touched: &mut Vec<String>) -> crate::Result<()> {
    // The notes are a file like any other, and a vault can come from anywhere:
    // the paths are held to the vault, without links.
    let mut patience = Patience::for_many();
    match step {
        Step::Write {
            path,
            had,
            now,
            folders,
        } => {
            let file = vault.tracked_file(path)?;
            let is = read_if_there(&file)?;
            if is.is_some_and(|bytes| hash_bytes(&bytes) == *now) {
                match had {
                    Had::Nothing => patience.remove_file(&file)?,
                    Had::Kept(n) => {
                        write_atomic(&file, &fs::read(folder.join(n.to_string()))?)?;
                    }
                    Had::Other => return Ok(()),
                }
                touched.push(path.clone());
            }
            remove_made(vault, folders);
        }
        Step::Move { from, to, folders } => {
            let (was, is) = (vault.tracked_file(from)?, vault.tracked_file(to)?);
            // A new spelling of the same name may be the same file to the system.
            let respelled = from.to_lowercase() == to.to_lowercase();
            if is.exists() && (respelled || !was.exists()) {
                if let Some(dir) = was.parent() {
                    fs::create_dir_all(dir)?;
                }
                patience.rename(&is, &was)?;
                let mut files = Vec::new();
                files_in(&was, "", &mut files);
                for file in files {
                    touched.push(format!("{from}{file}"));
                    touched.push(format!("{to}{file}"));
                }
            }
            remove_made(vault, folders);
        }
        Step::Remove { path, had } => {
            let file = vault.tracked_file(path)?;
            if let Had::Kept(n) = had
                && !file.exists()
            {
                create_atomic(&file, &fs::read(folder.join(n.to_string()))?)?;
                touched.push(path.clone());
            }
        }
    }
    Ok(())
}

/// Takes away the folders a step made, the innermost first, if they are empty.
fn remove_made(vault: &Vault, folders: &[String]) {
    for dir in folders.iter().rev() {
        if let Ok(dir) = vault.tracked_file(dir) {
            // Only an empty folder goes.
            let _ = fs::remove_dir(dir);
        }
    }
}

/// The files at `at`, as endings to its path: "" for a file.
fn files_in(at: &Path, under: &str, out: &mut Vec<String>) {
    if !at.is_dir() {
        out.push(under.to_owned());
        return;
    }
    for entry in fs::read_dir(at).into_iter().flatten().flatten() {
        if let Some(name) = entry.file_name().to_str() {
            files_in(&entry.path(), &format!("{under}/{name}"), out);
        }
    }
}

#[cfg(test)]
#[path = "underway_tests.rs"]
mod tests;
