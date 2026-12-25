//! Watching the vault for changes made outside Kasten: the app and the MCP
//! server both watch the vault and refresh on change. Events
//! are gathered until the folder is quiet for a moment, then reported as
//! vault-relative paths: files, and folders that appeared, went or were
//! renamed as a whole. Git's folder, the cache, the lock and temporary
//! files are left out.

use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use notify::event::{AccessKind, AccessMode, ModifyKind};
use notify::{EventKind, RecursiveMode, Watcher};

use crate::bridge::{Bell, is_mail};
use crate::error::{Error, Result};

/// How long the folder must be quiet before changes are reported.
const SETTLE: Duration = Duration::from_millis(250);
/// And how long a report waits at most, for a program that keeps writing.
const MOST: Duration = Duration::from_secs(2);

/// Stops watching when dropped.
pub struct VaultWatcher {
    _watcher: notify::RecommendedWatcher,
}

impl std::fmt::Debug for VaultWatcher {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("VaultWatcher")
    }
}

/// The vault-relative path Kasten cares about, or None for its own
/// bookkeeping and temporary files.
pub fn relevant(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let rel = rel.to_string_lossy().replace('\\', "/");
    let name = rel.rsplit('/').next().unwrap_or(&rel);
    let skip = rel.is_empty()
        || rel == ".git"
        || rel.starts_with(".git/")
        || rel.starts_with(".kasten/cache")
        || rel == ".kasten/write.lock"
        || rel.starts_with(".trash/")
        || (name.starts_with('.') && name != ".gitignore")
        || name.ends_with('~');
    (!skip).then_some(rel)
}

mod pending;
#[doc(hidden)]
pub use pending::Pending;

/// What one quiet spell brings: the paths that changed, and whether the
/// watcher lost track of something (an error, an overflowed burst, an event
/// that names nothing), so every list has to be looked at again.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Changes {
    pub paths: Vec<String>,
    pub rescan: bool,
}

/// Calls `on_change` with what changed, after each quiet spell. A burst the
/// watcher could not follow is reported once, with `rescan` set, so the
/// caller reads the vault again instead of trusting an incomplete list.
pub fn watch(root: &Path, on_change: impl Fn(Changes) + Send + 'static) -> Result<VaultWatcher> {
    watch_with(root, None, on_change)
}

/// `watch`, which also rings `bell` the moment a request to the app appears in
/// the mailbox (`bridge`), so one watcher does for both.
pub fn watch_with(
    root: &Path,
    bell: Option<Bell>,
    on_change: impl Fn(Changes) + Send + 'static,
) -> Result<VaultWatcher> {
    let root: PathBuf = root.canonicalize().unwrap_or_else(|_| root.to_owned());
    let (tx, rx) = mpsc::channel::<notify::Result<notify::Event>>();
    let (at, ringer) = (root.clone(), bell.clone());
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if let Some(bell) = &ringer
            && rings(&at, &event)
        {
            bell.ring();
        }
        if matters(&at, &event) {
            // The pump ends after this does.
            let _ = tx.send(event);
        }
    })
    .map_err(|e| Error::Invalid(format!("Cannot watch the vault: {e}")))?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| Error::Invalid(format!("Cannot watch the vault: {e}")))?;
    let started = std::thread::Builder::new()
        .name("kasten-watch".into())
        .spawn(move || pump(&rx, &root, &on_change));
    started.map_err(|e| Error::Invalid(format!("Cannot watch the vault: {e}")))?;
    if let Some(bell) = &bell {
        bell.watched();
    }
    Ok(VaultWatcher { _watcher: watcher })
}

/// Whether a file was only opened or read. Linux reports that too, and the
/// engine reads each file it is told of: taken for a change, one look at a
/// note would be told, read and told again for as long as the app is open.
fn only_read(kind: &EventKind) -> bool {
    matches!(kind, EventKind::Access(how) if !matches!(how, AccessKind::Close(AccessMode::Write)))
}

/// Whether an event may be a change to report. What names only files Kasten
/// keeps for itself goes no further: the index writes to its own often.
fn matters(root: &Path, event: &notify::Result<notify::Event>) -> bool {
    match event {
        Err(_) => true,
        Ok(event) if event.need_rescan() => true,
        Ok(event) if only_read(&event.kind) => false,
        Ok(event) => {
            event.paths.is_empty()
                || event
                    .paths
                    .iter()
                    .any(|path| !path.starts_with(root) || relevant(root, path).is_some())
        }
    }
}

/// Whether the mailbox has to be looked at: something came into it, or events
/// were lost.
fn rings(root: &Path, event: &notify::Result<notify::Event>) -> bool {
    match event {
        Err(_) => true,
        Ok(event) => {
            event.need_rescan()
                || (!only_read(&event.kind)
                    && !matches!(event.kind, EventKind::Remove(_))
                    && event
                        .paths
                        .iter()
                        .any(|path| path.strip_prefix(root).is_ok_and(is_mail)))
        }
    }
}

/// Gathers events until the folder is quiet and reports them, until the
/// sender is gone (the watcher was dropped). Only what will be reported counts
/// as noise: the app writes its cache many times a second, and waiting for
/// that to be quiet would be waiting for ever.
fn pump(
    rx: &mpsc::Receiver<notify::Result<notify::Event>>,
    root: &Path,
    on_change: &impl Fn(Changes),
) {
    let mut pending = Pending::default();
    // When the first and the last change that wait were seen.
    let (mut first, mut last) = (Instant::now(), Instant::now());
    loop {
        let received = if pending.is_empty() {
            match rx.recv() {
                Ok(event) => Some(event),
                // The watcher was dropped.
                Err(_) => return,
            }
        } else {
            let due = (last + SETTLE).min(first + MOST);
            match rx.recv_timeout(due.saturating_duration_since(Instant::now())) {
                Ok(event) => Some(event),
                Err(mpsc::RecvTimeoutError::Timeout) => None,
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    on_change(pending.take_changes());
                    return;
                }
            }
        };
        let (waited, before) = (!pending.is_empty(), pending.seen());
        match received {
            Some(Ok(event)) => {
                // An overflow is flagged by the system; an event that names no
                // file (other than a file being read) says something changed
                // that this report cannot name.
                if event.need_rescan()
                    || (event.paths.is_empty() && !matches!(event.kind, EventKind::Access(_)))
                {
                    pending.need_rescan();
                }
                let whole = matches!(
                    event.kind,
                    EventKind::Create(_) | EventKind::Modify(ModifyKind::Name(_))
                );
                pending.add(root, event.paths, whole);
            }
            // The watcher failed to follow a burst: what changed is not known.
            Some(Err(_)) => pending.need_rescan(),
            // Quiet for a moment: report what changed.
            None => on_change(pending.take_changes()),
        }
        if pending.seen() != before {
            last = Instant::now();
            if !waited {
                first = last;
            }
        }
        // What keeps coming must not put the report off: its time is looked at here too.
        if !pending.is_empty() && Instant::now() >= (last + SETTLE).min(first + MOST) {
            on_change(pending.take_changes());
        }
    }
}

#[cfg(test)]
mod rescan_tests;

#[cfg(test)]
mod busy_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_git_the_cache_and_temporary_files() {
        let root = Path::new("/v");
        let rel = |p: &str| relevant(root, &root.join(p));
        assert_eq!(rel("inbox/a.md").as_deref(), Some("inbox/a.md"));
        assert_eq!(
            rel(".kasten/config.yaml").as_deref(),
            Some(".kasten/config.yaml")
        );
        assert_eq!(rel(".gitignore").as_deref(), Some(".gitignore"));
        for skipped in [
            ".git/index",
            ".kasten/cache/index.sqlite",
            ".kasten/write.lock",
            "inbox/.a.md.tmp123",
            ".trash/x/inbox/a.md",
            "inbox/a.md~",
        ] {
            assert_eq!(rel(skipped), None, "{skipped}");
        }
    }

    #[test]
    fn reports_changes_after_a_quiet_moment() {
        let dir = std::env::temp_dir().join(format!(
            "kasten-watch-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join("inbox")).unwrap();
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        let (tx, rx) = mpsc::channel();
        let watcher = watch(&dir, move |changes| {
            let _ = tx.send(changes.paths);
        })
        .unwrap();
        std::thread::sleep(Duration::from_millis(100));
        std::fs::write(dir.join(".git/noise"), "x").unwrap();
        std::fs::write(dir.join("inbox/a.md"), "hello").unwrap();
        std::fs::write(dir.join("inbox/a.md"), "hello again").unwrap();
        let mut seen: Vec<String> = Vec::new();
        let until = std::time::Instant::now() + Duration::from_secs(5);
        while !seen.iter().any(|p| p == "inbox/a.md") {
            let left = until.saturating_duration_since(std::time::Instant::now());
            match rx.recv_timeout(left) {
                Ok(paths) => seen.extend(paths),
                Err(_) => break,
            }
        }
        // macOS can also report the folder made a moment before watching began; a folder reported is only read
        // again. The file is reported once, and Git's noise not at all.
        seen.retain(|p| p != "inbox");
        assert_eq!(seen, ["inbox/a.md"]);
        drop(watcher);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_a_folder_renamed_as_a_whole_by_its_new_name() {
        let dir = std::env::temp_dir().join(format!(
            "kasten-watch-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join("library/trips")).unwrap();
        std::fs::write(dir.join("library/trips/a.md"), "hello").unwrap();
        let (tx, rx) = mpsc::channel();
        let watcher = watch(&dir, move |changes| {
            let _ = tx.send(changes.paths);
        })
        .unwrap();
        std::thread::sleep(Duration::from_millis(100));
        std::fs::rename(dir.join("library/trips"), dir.join("library/travel")).unwrap();
        let mut seen: Vec<String> = Vec::new();
        let until = std::time::Instant::now() + Duration::from_secs(5);
        while !seen.iter().any(|p| p == "library/travel") {
            let left = until.saturating_duration_since(std::time::Instant::now());
            match rx.recv_timeout(left) {
                Ok(paths) => seen.extend(paths),
                Err(_) => break,
            }
        }
        assert!(seen.iter().any(|p| p == "library/travel"), "{seen:?}");
        drop(watcher);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A folder with real files, and its name as the watcher holds it (made
    /// absolute and resolved, as `watch` does before it gathers paths).
    fn made(files: &[&str]) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kasten-pending-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        for file in files {
            let path = dir.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, "x").unwrap();
        }
        std::fs::create_dir_all(&dir).unwrap();
        dir.canonicalize().unwrap()
    }

    #[test]
    fn pending_keeps_first_seen_order_and_drops_duplicates() {
        let root = made(&["inbox/b.md", "inbox/a.md", "inbox/c.md"]);
        let mut pending = Pending::default();
        assert!(pending.is_empty());
        pending.add(
            &root,
            ["inbox/b.md", "inbox/a.md", "inbox/b.md"].map(|p| root.join(p)),
            false,
        );
        pending.add(
            &root,
            ["inbox/a.md", "inbox/c.md"].map(|p| root.join(p)),
            false,
        );
        assert!(!pending.is_empty());
        assert_eq!(pending.take(), ["inbox/b.md", "inbox/a.md", "inbox/c.md"]);
        assert!(pending.is_empty());
        assert!(pending.take().is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn pending_skips_a_folder_unless_it_came_whole() {
        let root = made(&["inbox/a.md"]);
        let mut pending = Pending::default();
        pending.add(&root, [root.join("inbox")], false);
        assert!(pending.is_empty());
        pending.add(&root, [root.join("inbox"), root.join("inbox/a.md")], true);
        assert_eq!(pending.take(), ["inbox", "inbox/a.md"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn pending_drops_the_cache_git_and_temporary_files() {
        let root = made(&[
            "inbox/a.md",
            ".git/index",
            ".kasten/cache/index.sqlite",
            ".kasten/write.lock",
            "inbox/.a.md.tmp123",
            "inbox/a.md~",
        ]);
        let mut pending = Pending::default();
        pending.add(
            &root,
            [
                ".git/index",
                ".kasten/cache/index.sqlite",
                ".kasten/write.lock",
                "inbox/.a.md.tmp123",
                "inbox/a.md~",
                "inbox/a.md",
            ]
            .map(|p| root.join(p)),
            false,
        );
        assert_eq!(pending.take(), ["inbox/a.md"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn pending_drops_a_path_outside_the_root_and_keeps_one_that_is_gone() {
        let root = made(&["inbox/a.md"]);
        let elsewhere = made(&["inbox/b.md"]);
        let mut pending = Pending::default();
        pending.add(
            &root,
            [
                elsewhere.join("inbox/b.md"),
                // Deleted since the event: it cannot be resolved, and is still reported.
                root.join("inbox/gone.md"),
                root.join("inbox/a.md"),
            ],
            false,
        );
        assert_eq!(pending.take(), ["inbox/gone.md", "inbox/a.md"]);
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&elsewhere);
    }
}
