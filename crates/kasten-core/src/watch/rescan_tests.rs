//! A burst the watcher could not follow (an error, an overflow, a sleep) must
//! not be lost: the next report says everything has to be looked at again.

use std::cell::RefCell;
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Duration;

use notify::event::{CreateKind, Flag};
use notify::{Event, EventKind};

use super::*;

/// A real folder, as the watcher holds its name.
fn folder() -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "kasten-rescan-{}",
        crate::ulid_at(crate::Instant::now().millis)
    ));
    std::fs::create_dir_all(dir.join("inbox")).unwrap();
    dir.canonicalize().unwrap()
}

/// What the loop reports for these events, once the sender is gone.
fn reports(root: &Path, events: Vec<notify::Result<Event>>) -> Vec<Changes> {
    let (tx, rx) = mpsc::channel();
    for event in events {
        tx.send(event).unwrap();
    }
    drop(tx);
    let seen = RefCell::new(Vec::new());
    pump(&rx, root, &|changes: Changes| {
        seen.borrow_mut().push(changes)
    });
    seen.into_inner()
}

fn created(root: &Path, name: &str) -> notify::Result<Event> {
    Ok(Event::new(EventKind::Create(CreateKind::File)).add_path(root.join(name)))
}

#[test]
fn an_error_is_reported_once_as_a_rescan() {
    let root = folder();
    let seen = reports(
        &root,
        vec![
            Err(notify::Error::generic("the buffer overflowed")),
            Err(notify::Error::generic("and again")),
        ],
    );
    assert_eq!(seen.len(), 1, "{seen:?}");
    assert!(seen[0].rescan && seen[0].paths.is_empty());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn an_event_with_the_rescan_flag_is_a_rescan_beside_the_paths_of_its_burst() {
    let root = folder();
    let flagged = Event::new(EventKind::Other).set_flag(Flag::Rescan);
    let seen = reports(
        &root,
        vec![
            created(&root, "inbox/a.md"),
            Ok(flagged),
            created(&root, "inbox/b.md"),
        ],
    );
    assert_eq!(seen.len(), 1, "{seen:?}");
    assert!(seen[0].rescan);
    assert_eq!(seen[0].paths, ["inbox/a.md", "inbox/b.md"]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn an_event_that_names_nothing_is_a_rescan_but_a_read_of_a_file_is_not() {
    let root = folder();
    let nameless = Event::new(EventKind::Any);
    let seen = reports(&root, vec![Ok(nameless)]);
    assert_eq!(seen.len(), 1);
    assert!(seen[0].rescan);

    let opened = Event::new(EventKind::Access(notify::event::AccessKind::Any));
    assert!(reports(&root, vec![Ok(opened)]).is_empty());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_normal_burst_is_still_reported_once_without_a_rescan() {
    let root = folder();
    let seen = reports(
        &root,
        vec![
            created(&root, "inbox/a.md"),
            created(&root, "inbox/b.md"),
            created(&root, "inbox/a.md"),
        ],
    );
    assert_eq!(seen.len(), 1, "{seen:?}");
    assert!(!seen[0].rescan);
    assert_eq!(seen[0].paths, ["inbox/a.md", "inbox/b.md"]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_rescan_is_reported_after_the_quiet_spell_not_at_once_and_only_once() {
    let root = folder();
    let (tx, rx) = mpsc::channel();
    let (out, heard) = mpsc::channel();
    let at = root.clone();
    let worker = std::thread::spawn(move || {
        pump(&rx, &at, &|changes: Changes| {
            let _ = out.send(changes);
        })
    });
    tx.send(Err(notify::Error::generic("overflow"))).unwrap();
    tx.send(Err(notify::Error::generic("overflow"))).unwrap();
    let first = heard.recv_timeout(Duration::from_secs(5)).unwrap();
    assert!(first.rescan && first.paths.is_empty());
    // Nothing more comes of the same burst.
    assert!(heard.recv_timeout(Duration::from_millis(600)).is_err());
    drop(tx);
    worker.join().unwrap();
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_change_is_reported_while_the_cache_is_looked_at_all_the_time() {
    let root = folder();
    let (tx, rx) = mpsc::channel();
    let (out, heard) = mpsc::channel();
    let at = root.clone();
    let worker = std::thread::spawn(move || {
        pump(&rx, &at, &|changes: Changes| {
            let _ = out.send(changes);
        })
    });
    tx.send(created(&root, "inbox/a.md")).unwrap();
    // The app reads its own folder in the cache far more often than the quiet spell is long.
    let mut seen = None;
    for _ in 0..100 {
        let look = Event::new(EventKind::Access(notify::event::AccessKind::Any))
            .add_path(root.join(".kasten/cache/bridge/requests"));
        tx.send(Ok(look)).unwrap();
        if let Ok(changes) = heard.recv_timeout(Duration::from_millis(50)) {
            seen = Some(changes);
            break;
        }
    }
    assert_eq!(
        seen.expect("the change was held back").paths,
        ["inbox/a.md"]
    );
    drop(tx);
    worker.join().unwrap();
    let _ = std::fs::remove_dir_all(&root);
}
