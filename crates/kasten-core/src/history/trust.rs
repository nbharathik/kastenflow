//! A `.git` folder that comes with a vault can start programs: its settings
//! name them, and so do its hooks. It can also have git read files anywhere,
//! on another computer too. So it is looked at as plain files before git opens
//! it, and one that holds such things waits until the person has said what to
//! do. Their word is kept on this computer, outside the vault, and holds for
//! what was seen: when that changes, they are asked again.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError, RwLock};

use serde::Serialize;

use super::git_settings::{self, Setting};
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::lock::one_at_a_time;
use crate::smart::hash_bytes;

/// The folders trusted on this computer, each with the mark of what it held.
const TRUSTED: &str = "trusted-git-folders.json";
/// Git's own files that are read here are small; more is none of git's.
const MOST_BYTES: u64 = 4 * 1024 * 1024;
const ALTERNATES: &str = "objects/info/alternates";

/// What a `.git` folder holds that can start programs or read files elsewhere.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitAsks {
    /// The settings and hooks, by name.
    pub found: Vec<String>,
    /// Stands for all of it, so an answer is only for what was seen.
    pub mark: String,
}

impl GitAsks {
    /// As the rest of "History is off: ...".
    pub(crate) fn said(&self) -> String {
        const NAMED: usize = 3;
        let mut names = self.found[..self.found.len().min(NAMED)].join(", ");
        if self.found.len() > NAMED {
            names += &format!(" and {} more", self.found.len() - NAMED);
        }
        format!(
            "this vault's .git folder can start programs or read files elsewhere ({names}), and nobody has allowed that on this computer yet"
        )
    }
}

/// Where the answers are kept, when a test keeps them somewhere else.
static KEPT_IN: RwLock<Option<PathBuf>> = RwLock::new(None);
/// The folders this run of the program has opened: what a person changes in
/// theirs meanwhile is asked about when the vault opens next.
static OPENED: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);

/// Keeps the answers in `folder` from now on.
pub fn keep_trust_in(folder: &Path) {
    *KEPT_IN.write().unwrap_or_else(PoisonError::into_inner) = Some(folder.to_owned());
}

/// The folder of this computer, outside every vault, where a person's answers are kept.
pub(crate) fn kept_here() -> Option<PathBuf> {
    let set = KEPT_IN
        .read()
        .unwrap_or_else(PoisonError::into_inner)
        .clone();
    set.or_else(crate::app_settings_dir)
}

fn place() -> Option<PathBuf> {
    Some(kept_here()?.join(TRUSTED))
}

fn opened() -> MutexGuard<'static, Option<HashSet<PathBuf>>> {
    OPENED.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How an answer names the vault at `root`.
pub(crate) fn key(root: &Path) -> String {
    root.canonicalize()
        .unwrap_or_else(|_| root.to_owned())
        .display()
        .to_string()
}

fn answers(file: &Path) -> BTreeMap<String, String> {
    // Without a file that reads nothing is trusted, which only asks again.
    fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn keep(file: &Path, answers: &BTreeMap<String, String>) -> Result<()> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_vec_pretty(answers).unwrap_or_default();
    Ok(write_atomic(file, &text)?)
}

/// What the file at `path` holds, if it is there. Anything but a small plain
/// file is refused before it is read: a pipe would never answer.
fn small(path: &Path) -> io::Result<Option<Vec<u8>>> {
    match fs::symlink_metadata(path) {
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(err),
        Ok(meta) if meta.is_file() && meta.len() <= MOST_BYTES => {}
        Ok(_) => {
            let name = path.file_name().unwrap_or_default().to_string_lossy();
            return Err(io::Error::other(format!(
                "“{name}” in the vault's .git folder is not a file of git's"
            )));
        }
    }
    fs::read(path).map(Some)
}

fn settings_in(git: &Path, name: &str) -> io::Result<Vec<Setting>> {
    let bytes = small(&git.join(name))?.unwrap_or_default();
    Ok(git_settings::read(&String::from_utf8_lossy(&bytes)))
}

/// The hooks that would run, by name, with what stands for what each does.
/// Git's samples do not run. A link is not followed: where it leads is enough.
fn hooks_in(git: &Path) -> io::Result<Vec<(String, String)>> {
    let entries = match fs::read_dir(git.join("hooks")) {
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        entries => entries?,
    };
    let mut out = Vec::new();
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let kind = entry.file_type()?;
        if name.ends_with(".sample") || name.starts_with('.') || kind.is_dir() {
            continue;
        }
        let holds = if kind.is_symlink() {
            format!("a link to {}", fs::read_link(entry.path())?.display())
        } else {
            hash_bytes(&small(&entry.path())?.unwrap_or_default())
        };
        out.push((name, holds));
    }
    out.sort();
    Ok(out)
}

/// What the `.git` folder of the vault at `root` holds of the kind, None when
/// it is as plain as one KastenFlow makes.
fn look(root: &Path) -> io::Result<Option<GitAsks>> {
    let git = root.join(".git");
    let mut found: Vec<String> = Vec::new();
    let mut all = String::new();
    let mut note = |name: String, holds: &str| {
        all += &format!("{name}\0{holds}\0");
        if !found.contains(&name) {
            found.push(name);
        }
    };
    for file in ["config", "config.worktree"] {
        for setting in settings_in(&git, file)?.iter().filter(|s| s.reaches_out()) {
            note(setting.name(), setting.value());
        }
    }
    for (name, holds) in hooks_in(&git)? {
        note(format!("the hook {name}"), &holds);
    }
    for (file, said) in [
        (ALTERNATES, "versions kept in another folder"),
        ("commondir", "a repository in another folder"),
    ] {
        let held = small(&git.join(file))?.unwrap_or_default();
        if !held.trim_ascii().is_empty() {
            note(said.to_owned(), &String::from_utf8_lossy(&held));
        }
    }
    Ok((!found.is_empty()).then(|| GitAsks {
        found,
        mark: hash_bytes(all.as_bytes()),
    }))
}

/// What the person has to be asked before git may open the vault at `root`.
pub(super) fn asks(root: &Path) -> Result<Option<GitAsks>> {
    let asks = look(root)?.filter(|seen| {
        let trusted = place().map(|file| answers(&file)).unwrap_or_default();
        trusted.get(&key(root)) != Some(&seen.mark)
    });
    let mut opened = opened();
    let opened = opened.get_or_insert_default();
    if asks.is_none() {
        opened.insert(root.to_owned());
    } else {
        opened.remove(root);
    }
    Ok(asks)
}

/// Before git opens the vault at `root`: an error where the person has to be
/// asked first.
pub(super) fn check(root: &Path) -> Result<()> {
    if opened().as_ref().is_some_and(|roots| roots.contains(root)) {
        return Ok(());
    }
    match asks(root)? {
        Some(asks) => Err(Error::Invalid(asks.said())),
        None => Ok(()),
    }
}

/// What is there now, when it is still what the person answered for.
fn as_seen(root: &Path, mark: &str) -> Result<()> {
    if look(root)?.is_none_or(|now| now.mark != mark) {
        return Err(Error::Invalid(
            "The vault's .git folder has changed since. Look at it again".into(),
        ));
    }
    Ok(())
}

/// Trusts what the vault's `.git` folder holds now, on this computer.
pub(crate) fn trust(root: &Path, mark: &str) -> Result<()> {
    as_seen(root, mark)?;
    let file =
        place().ok_or_else(|| Error::Invalid("This computer has no folder for settings".into()))?;
    one_at_a_time(&file, || {
        let mut all = answers(&file);
        all.insert(key(root), mark.to_owned());
        keep(&file, &all)
    })
}

/// Takes what was found out of the way: the settings without those lines, and
/// everything there was kept beside under a free name.
pub(crate) fn clean(root: &Path, mark: &str) -> Result<()> {
    as_seen(root, mark)?;
    let git = root.join(".git");
    for file in ["config", "config.worktree"] {
        let settings = settings_in(&git, file)?;
        if settings.iter().any(Setting::reaches_out) {
            let path = git.join(file);
            fs::copy(&path, free(&path))?;
            let clean = git_settings::write(settings.iter().filter(|s| !s.reaches_out()));
            write_atomic(&path, clean.as_bytes())?;
        }
    }
    if !hooks_in(&git)?.is_empty() {
        crate::in_use::rename_folder(&git.join("hooks"), &free(&git.join("hooks")))?;
    }
    for file in [ALTERNATES, "commondir"] {
        let path = git.join(file);
        if fs::symlink_metadata(&path).is_ok() {
            crate::in_use::rename(&path, &free(&path))?;
        }
    }
    Ok(())
}

/// `path` with an ending that no file there has yet.
fn free(path: &Path) -> PathBuf {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let named = |n: u32| match n {
        1 => path.with_file_name(format!("{name}.before")),
        n => path.with_file_name(format!("{name}.before-{n}")),
    };
    (1..)
        .map(named)
        .find(|to| fs::symlink_metadata(to).is_err())
        .unwrap_or_else(|| named(1))
}

/// Vaults this computer worked with before it asked: what their `.git` folders
/// hold now is trusted. Only once; a vault that comes later is asked about.
pub fn know_vaults(folders: &[PathBuf]) -> Result<()> {
    let Some(file) = place().filter(|file| !file.exists()) else {
        return Ok(());
    };
    let mut all = BTreeMap::new();
    for root in folders {
        if matches!(super::has_git_folder(root), Ok(true))
            && let Ok(Some(seen)) = look(root)
        {
            all.insert(key(root), seen.mark);
        }
    }
    keep(&file, &all)
}
