//! A folder that is never quiet: the app writes its cache many times a second,
//! and a program may keep writing one page. What changed is reported all the same.

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::Duration;

use super::*;

/// Watches a folder in which `busy` is written every 30 ms, then writes a page
/// once. What was reported within four seconds, up to that page.
fn heard_beside(busy: &'static str) -> Vec<String> {
    let dir: PathBuf = std::env::temp_dir().join(format!(
        "kasten-busy-{}",
        crate::ulid_at(crate::Instant::now().millis)
    ));
    std::fs::create_dir_all(dir.join("inbox")).unwrap();
    std::fs::create_dir_all(dir.join(".kasten/cache/bridge")).unwrap();
    let (tx, rx) = mpsc::channel();
    let watcher = watch(&dir, move |changes| {
        let _ = tx.send(changes.paths);
    })
    .unwrap();
    let over = Arc::new(AtomicBool::new(false));
    let (file, stop) = (dir.join(busy), Arc::clone(&over));
    let noise = std::thread::spawn(move || {
        while !stop.load(Ordering::Relaxed) {
            std::fs::write(&file, "x").unwrap();
            std::thread::sleep(Duration::from_millis(30));
        }
    });
    std::thread::sleep(Duration::from_millis(200));
    std::fs::write(dir.join("inbox/a.md"), "hello").unwrap();
    let until = Instant::now() + Duration::from_secs(4);
    let mut seen: Vec<String> = Vec::new();
    while !seen.iter().any(|p| p == "inbox/a.md") {
        match rx.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok(paths) => seen.extend(paths),
            Err(_) => break,
        }
    }
    over.store(true, Ordering::Relaxed);
    noise.join().unwrap();
    drop(watcher);
    let _ = std::fs::remove_dir_all(&dir);
    seen
}

#[test]
fn a_change_is_reported_while_the_app_writes_its_cache() {
    let seen = heard_beside(".kasten/cache/bridge/beat");
    assert!(seen.iter().any(|p| p == "inbox/a.md"), "{seen:?}");
    assert!(!seen.iter().any(|p| p.contains("cache")), "{seen:?}");
}

#[test]
fn a_change_is_reported_while_another_page_is_written_without_a_pause() {
    let seen = heard_beside("inbox/log.md");
    assert!(seen.iter().any(|p| p == "inbox/a.md"), "{seen:?}");
}
