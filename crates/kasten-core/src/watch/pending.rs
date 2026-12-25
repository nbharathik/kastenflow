//! The paths gathered between two reports of the watcher.

use std::path::{Path, PathBuf};

use super::relevant;

/// The paths gathered since the last report: vault-relative, each once, in the
/// order they were first seen. Public only so the benchmarks can time it.
#[doc(hidden)]
#[derive(Debug, Default)]
pub struct Pending {
    paths: Vec<String>,
    /// Something happened the watcher could not name (an error, an overflow,
    /// a sleep): everything has to be looked at again.
    rescan: bool,
}

impl Pending {
    /// Adds the paths of one event. A folder changes whenever a file in it
    /// does, and the file is what matters, so folders are skipped unless the
    /// event is of a folder that appeared or was renamed (`whole`): it comes
    /// without its files, so it is reported for the index to read what is in
    /// it. `root` is the vault's folder as `canonicalize` gives it. Says
    /// whether the event named anything to report, new or named before.
    pub fn add(
        &mut self,
        root: &Path,
        paths: impl IntoIterator<Item = PathBuf>,
        whole: bool,
    ) -> bool {
        let mut any = false;
        for path in paths {
            if path.is_dir() && !whole {
                continue;
            }
            // A file already gone cannot be resolved: its own name is kept.
            let path = path.canonicalize().unwrap_or(path);
            if let Some(rel) = relevant(root, &path) {
                any = true;
                if !self.paths.contains(&rel) {
                    self.paths.push(rel);
                }
            }
        }
        any
    }

    /// The paths gathered so far, leaving none.
    pub fn take(&mut self) -> Vec<String> {
        std::mem::take(&mut self.paths)
    }

    /// Notes that a change could not be followed, so the next report says to
    /// look at everything again.
    pub fn need_rescan(&mut self) {
        self.rescan = true;
    }

    /// The paths gathered so far and whether a rescan is due, leaving none.
    pub fn take_changes(&mut self) -> super::Changes {
        super::Changes {
            paths: self.take(),
            rescan: std::mem::take(&mut self.rescan),
        }
    }

    /// Nothing waits to be reported: no path and no rescan.
    pub fn is_empty(&self) -> bool {
        self.paths.is_empty() && !self.rescan
    }
}
