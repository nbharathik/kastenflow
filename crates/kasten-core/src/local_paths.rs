//! Checks for the private files opened outside the note path resolver.
//! Reject links (symbolic links, and on Windows junctions and the other reparse points that stand for
//! another name) before touching their contents. The reparse points sync apps keep on their own folders
//! and files are not links.

use std::fs;
use std::io;
use std::path::Path;

/// Resolve the folder explicitly selected by the caller, including existing
/// ancestor aliases (for example macOS's /var). Missing suffixes stay missing.
/// Callers must still validate private paths beneath this boundary.
pub fn resolve_root(path: &Path) -> io::Result<std::path::PathBuf> {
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
pub(crate) fn check_tree(path: &Path) -> io::Result<()> {
    check(path)?;
    if path.is_dir() {
        for entry in fs::read_dir(path)? {
            check_tree(&entry?.path())?;
        }
    }
    Ok(())
}
