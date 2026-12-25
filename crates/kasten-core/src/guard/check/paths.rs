//! Whether a path a tool names is in the vault, however it is written:
//! relative, with `..`, through a link, or in other capitals where those do
//! not count.

use std::fs;
use std::path::{Component, Path, PathBuf};

pub(super) struct Place {
    /// The vault's folder as it was given, and as it is without links.
    given: PathBuf,
    real: PathBuf,
    /// Capitals do not count (Windows and macOS).
    fold: bool,
}

fn parts(path: &Path, fold: bool) -> Vec<String> {
    path.components()
        .map(|part| {
            let part = part.as_os_str().to_string_lossy();
            if fold {
                part.to_lowercase()
            } else {
                part.into_owned()
            }
        })
        .collect()
}

/// `path` as this system writes it: Git Bash says `/c/notes` for `C:\notes`.
fn native(path: &str) -> PathBuf {
    let mut chars = path.chars();
    if cfg!(windows)
        && let (Some('/'), Some(drive), None | Some('/')) =
            (chars.next(), chars.next(), chars.next())
        && drive.is_ascii_alphabetic()
    {
        return PathBuf::from(format!("{drive}:/{}", chars.as_str()));
    }
    PathBuf::from(path)
}

/// `path` without `.` and `..`, by its form alone.
fn plain(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

/// Where `path` leads, links followed on the way. What is not there yet stays as it is written.
fn followed(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            Component::Normal(name) => {
                let folder = out.clone();
                out.push(name);
                if fs::symlink_metadata(&out).is_ok_and(|meta| meta.file_type().is_symlink()) {
                    out = match (out.canonicalize(), fs::read_link(&out)) {
                        (Ok(real), _) => real,
                        // A link to a file that is not there yet makes it when it is written.
                        (_, Ok(to)) => plain(&folder.join(to)),
                        _ => out,
                    };
                }
            }
            other => out.push(other),
        }
    }
    crate::local_paths::resolve_root(&out).unwrap_or(out)
}

impl Place {
    pub(super) fn new(root: &Path, fold: bool) -> Place {
        let given = std::path::absolute(root).unwrap_or_else(|_| root.to_owned());
        Place {
            real: followed(&given),
            given,
            fold,
        }
    }

    pub(super) fn root(&self) -> &Path {
        &self.given
    }

    /// `path`, as written by a tool working in `cwd`.
    pub(super) fn join(&self, cwd: &Path, path: &str) -> PathBuf {
        cwd.join(native(path))
    }

    /// Whether `path` is the vault's folder or in it.
    pub(super) fn holds(&self, path: &Path) -> bool {
        self.compare(path, |vault, path| path.starts_with(vault))
    }

    /// The same, or a folder the vault is in: what takes that away takes the vault too.
    pub(super) fn touches(&self, path: &Path) -> bool {
        self.compare(path, |vault, path| {
            path.starts_with(vault) || vault.starts_with(path)
        })
    }

    fn compare(&self, path: &Path, is: impl Fn(&[String], &[String]) -> bool) -> bool {
        let (given, real) = (parts(&self.given, self.fold), parts(&self.real, self.fold));
        let written = parts(&plain(path), self.fold);
        let leads = parts(&followed(path), self.fold);
        is(&given, &written) || is(&real, &written) || is(&real, &leads)
    }
}
