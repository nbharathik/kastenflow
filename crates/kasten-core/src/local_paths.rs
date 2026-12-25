//! Checks for the private files opened outside the note path resolver.
//! Reject links (symbolic links, and on Windows junctions and the other reparse points that stand for
//! another name) before touching their contents. The reparse points sync apps keep on their own folders
//! and files are not links.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Resolve the folder explicitly selected by the caller, including existing
/// ancestor aliases (for example macOS's /var). Missing suffixes stay missing.
/// Callers must still validate private paths beneath this boundary.
pub fn resolve_root(path: &Path) -> io::Result<PathBuf> {
    let absolute = std::path::absolute(path)?;
    let mut existing = absolute.as_path();
    let mut suffix = Vec::new();
    loop {
        match existing.canonicalize() {
            Ok(mut resolved) => {
                for part in suffix.into_iter().rev() {
                    resolved.push(part);
                }
                return Ok(resolved);
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                let Some(name) = existing.file_name() else {
                    return Err(error);
                };
                suffix.push(name.to_owned());
                existing = existing.parent().ok_or(error)?;
            }
            Err(error) => return Err(error),
        }
    }
}

/// Whether an entry is a link that points somewhere else: a symbolic link, and on Windows a junction or any other
/// reparse point that stands for another name (the standard library reads the reparse tag for this). A reparse
/// point of another kind is not a link: OneDrive and the other sync apps mark their folders and files that way (Cloud
/// Files placeholders) while the data is the folder's own, and a vault there is warned about, never refused.
fn is_link(metadata: &fs::Metadata) -> bool {
    metadata.file_type().is_symlink()
}

fn plain(path: &Path, metadata: &fs::Metadata) -> io::Result<()> {
    if is_link(metadata) || !(metadata.is_file() || metadata.is_dir()) {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            format!(
                "{} is a link or special file; use a plain local path",
                path.display()
            ),
        ));
    }
    Ok(())
}

/// Validate an existing path and its ancestors, allowing missing components.
pub fn check(path: &Path) -> io::Result<()> {
    for ancestor in path.ancestors() {
        if ancestor.as_os_str().is_empty() {
            continue;
        }
        match fs::symlink_metadata(ancestor) {
            Ok(metadata) => plain(ancestor, &metadata)?,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

/// Validate a private tree, including SQLite sidecars and nested proposals.
/// A folder in it that may not be read hides nothing but itself.
pub(crate) fn check_tree(path: &Path) -> io::Result<()> {
    check(path)?;
    check_below(path)
}

/// `check_tree` for a `.git` folder. Only what git keeps in fixed places is
/// looked at, down to the folders its objects are in, and not the objects:
/// history adds files there for every entry, and looking at each would make
/// opening a vault slower every year. Nothing is ever written through one,
/// since an object is put in its place whole.
pub(crate) fn check_git(git: &Path) -> io::Result<()> {
    check(git)?;
    check_entries(git)?;
    for deep in ["info", "refs", "logs"] {
        check_below(&git.join(deep))?;
    }
    for flat in ["objects", "objects/info", "objects/pack"] {
        check_entries(&git.join(flat))?;
    }
    Ok(())
}

/// What stands directly in `dir`.
fn check_entries(dir: &Path) -> io::Result<()> {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if let Ok(metadata) = fs::symlink_metadata(entry.path()) {
            plain(&entry.path(), &metadata)?;
        }
    }
    Ok(())
}

/// The entries below a folder whose own path was checked: each is looked at
/// once, and not with every folder above it again.
fn check_below(dir: &Path) -> io::Result<()> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Ok(());
    };
    for entry in entries.flatten() {
        let path = entry.path();
        // Without an answer it is gone meanwhile, or not for this account to see.
        if let Ok(metadata) = fs::symlink_metadata(&path) {
            plain(&path, &metadata)?;
            if metadata.is_dir() {
                check_below(&path)?;
            }
        }
    }
    Ok(())
}

/// The desktop app's identifier, which names its settings folder.
pub const APP_ID: &str = "io.github.nbharathik.kasten";

/// The app's settings folder on this computer, outside every vault: the
/// one the desktop app keeps its own settings in.
pub fn app_settings_dir() -> Option<PathBuf> {
    let var = |name: &str| {
        std::env::var_os(name)
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
    };
    let base = if cfg!(windows) {
        var("APPDATA")
    } else if cfg!(target_os = "macos") {
        var("HOME").map(|home| home.join("Library/Application Support"))
    } else {
        var("XDG_CONFIG_HOME").or_else(|| var("HOME").map(|home| home.join(".config")))
    };
    base.map(|dir| dir.join(APP_ID))
}
