//! An app nobody works in does nothing: looking at a note is no change, the
//! engine's own writes are no news, and the mailbox is looked at when a
//! request comes in. The sign of life still reads right to the programs of
//! versions up to 1.2.5, and theirs to this one.

use crate::bridge::{build, echo, mailbox, now, plant, until};
use crate::common::{TempVault, dev_vault};

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant as Clock};

use kasten_core::bridge::{ALIVE_EVERY_MS, Answer, Bell, serve, serve_with};
use kasten_core::history::Actor;
use kasten_core::watch::{Changes, watch, watch_with};
use kasten_core::{Instant, Kasten, frontmatter};
use serde::Deserialize;

const NOTE: &str = "library/zettelkasten-method.md";
const DOC: &str = crate::bridge::DOC;

fn alive_file(t: &TempVault) -> std::path::PathBuf {
    t.vault.root().join(".kasten/cache/bridge/app-alive.json")
}

/// What a 1.2.5 program reads of the sign of life, and its rule.
#[derive(Deserialize)]
struct Old {
    time: u64,
    #[allow(dead_code)]
    version: String,
    #[allow(dead_code)]
    pid: u32,
}

fn old_calls_it_open(t: &TempVault, now: u64) -> bool {
    let bytes = std::fs::read(alive_file(t)).unwrap();
    let alive: Old = serde_json::from_slice(&bytes).unwrap();
    now.saturating_sub(alive.time) <= 15_000 && alive.time <= now + 15_000
}

#[test]
fn an_earlier_version_sees_the_app_from_one_sign_of_life_to_the_next() {
    let t = dev_vault();
    let _server = serve(mailbox(&t), "1.2.6", echo(&Arc::default())).unwrap();
    let said = now();
    for later in [0, 5_000, ALIVE_EVERY_MS, ALIVE_EVERY_MS + 4_000] {
        assert!(old_calls_it_open(&t, said + later), "after {later} ms");
    }
    assert!(!old_calls_it_open(&t, said + 40_000), "and not for good");
}

#[test]
fn the_app_of_an_earlier_version_is_told_by_its_time() {
    let t = dev_vault();
    let mailbox = mailbox(&t);
    mailbox.ensure_dirs().unwrap();
    let write = |time: u64| {
        let text = format!(r#"{{"time":{time},"version":"1.2.5","pid":1}}"#);
        plant(&alive_file(&t), text.as_bytes());
    };
    write(now() - 3_000);
    assert_eq!(mailbox.alive(now()).unwrap().version, "1.2.5");
    write(now() - 20_000);
    assert!(mailbox.alive(now()).is_none());
}

#[test]
fn an_app_that_holds_its_lock_is_there_whatever_its_time_says() {
    let t = dev_vault();
    let mut server = serve(mailbox(&t), "1.2.6", echo(&Arc::default())).unwrap();
    // As after a night's sleep: the last sign of life is hours old.
    let text = std::fs::read_to_string(alive_file(&t)).unwrap();
    let mut alive: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(alive["held"], true);
    alive["time"] = (now() - 3_600_000).into();
    plant(&alive_file(&t), alive.to_string().as_bytes());
    assert!(mailbox(&t).alive(now()).is_some());

    // As after a crash: the file is left and fresh, and nobody holds the lock.
    server.stop();
    alive["time"] = now().into();
    plant(&alive_file(&t), alive.to_string().as_bytes());
    assert!(mailbox(&t).alive(now()).is_none());
}

#[test]
fn a_request_wakes_the_app_that_sleeps() {
    let t = dev_vault();
    let count = Arc::new(AtomicUsize::new(0));
    let bell = Bell::new();
    let _server = serve_with(mailbox(&t), "1.2.6", echo(&count), bell.clone()).unwrap();
    let _watcher = watch_with(t.vault.root(), Some(bell), |_| {}).unwrap();
    // Long enough that the server has heard its own sign of life and sleeps.
    std::thread::sleep(Duration::from_millis(600));
    for n in 1..=5 {
        let began = Clock::now();
        let answer = mailbox(&t)
            .ask(&build(DOC), None, Duration::from_secs(8))
            .unwrap();
        assert!(matches!(answer, Answer::Reply(_)), "{answer:?}");
        assert!(began.elapsed() < Duration::from_secs(5), "woken, not found");
        assert_eq!(count.load(Ordering::SeqCst), n);
    }
}

#[test]
fn stopping_a_server_that_sleeps_does_not_wait() {
    let t = dev_vault();
    let bell = Bell::new();
    let mut server = serve_with(mailbox(&t), "1.2.6", echo(&Arc::default()), bell.clone()).unwrap();
    let _watcher = watch_with(t.vault.root(), Some(bell), |_| {}).unwrap();
    std::thread::sleep(Duration::from_millis(600));
    let began = Clock::now();
    server.stop();
    assert!(began.elapsed() < Duration::from_secs(5));
    assert!(mailbox(&t).alive(now()).is_none());
}

/// What the watcher reports of `act`, given a moment for it.
fn told_of(t: &TempVault, act: impl FnOnce()) -> Vec<String> {
    let (tx, rx) = mpsc::channel::<Changes>();
    let _watcher = watch(t.vault.root(), move |changes| {
        let _ = tx.send(changes);
    })
    .unwrap();
    // macOS may still report what was made just before.
    std::thread::sleep(Duration::from_millis(500));
    while rx.try_recv().is_ok() {}
    act();
    std::thread::sleep(Duration::from_millis(900));
    rx.try_iter().flat_map(|changes| changes.paths).collect()
}

#[test]
fn looking_at_a_note_is_no_change() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let told = told_of(&t, || {
        k.read(NOTE).unwrap();
        std::fs::read_dir(t.vault.root().join("library")).unwrap();
        std::fs::read(t.vault.root().join(".kasten/config.yaml")).unwrap();
    });
    assert!(told.is_empty(), "{told:?}");
}

fn typed(k: &Kasten, line: &str) {
    let note = k.read(NOTE).unwrap();
    let body = format!("{}\n{line}\n", frontmatter::split(&note.text).body);
    k.save_body(&Actor::Human, NOTE, &body, &note.hash, Instant::now())
        .unwrap();
}

#[test]
fn a_save_coming_back_from_the_watcher_is_not_taken_in_again() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.memo_walks();
    let told = [NOTE.to_owned()];
    typed(&k, "Mine.");
    let revision = k.revision();
    k.outside_changes(&told, now());
    assert_eq!(k.revision(), revision, "nothing new");
    assert_eq!(k.commit_wait(now()), None, "nothing for the clock");

    // Another program's change to the same file is, also one of the same size.
    let file = t.vault.root().join(NOTE);
    let text = std::fs::read_to_string(&file).unwrap();
    std::fs::write(&file, text.replace("Mine.", "Ours.")).unwrap();
    k.outside_changes(&told, now());
    assert_eq!(k.revision().notes, revision.notes + 1);
    assert_eq!(k.search("ours", 5).unwrap().len(), 1);
}

#[test]
fn a_note_somebody_takes_away_or_brings_back_after_a_save_is_news() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.memo_walks();
    let told = [NOTE.to_owned()];
    let file = t.vault.root().join(NOTE);
    typed(&k, "Mine.");
    let text = std::fs::read_to_string(&file).unwrap();
    std::fs::remove_file(&file).unwrap();
    k.outside_changes(&told, now());
    assert!(k.notes_at(&told).unwrap().is_empty());
    std::fs::write(&file, &text).unwrap();
    k.outside_changes(&told, now());
    assert_eq!(k.notes_at(&told).unwrap().len(), 1);

    // Trashed here: that is known. Brought back by hand and taken away again by hand: that is not.
    k.trash(&Actor::Human, NOTE, Instant::now()).unwrap();
    let revision = k.revision();
    k.outside_changes(&told, now());
    assert_eq!(k.revision(), revision, "nothing new");
    std::fs::write(&file, &text).unwrap();
    k.rescan(now()).unwrap();
    std::fs::remove_file(&file).unwrap();
    k.outside_changes(&told, now());
    assert!(k.notes_at(&told).unwrap().is_empty());
}

#[test]
fn a_page_renamed_here_leaves_nothing_to_look_for_outside() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.memo_walks();
    let file = "inbox/first-name.md";
    std::fs::write(t.vault.root().join(file), "Text\n").unwrap();
    k.outside_changes(&[file.to_owned()], now());
    let new = k
        .rename(&Actor::Human, file, "Second name", Instant::now())
        .unwrap()
        .note
        .meta
        .path;
    assert_ne!(new, file);
    let revision = k.revision();
    k.outside_changes(&[file.to_owned(), new.clone()], now());
    assert_eq!(k.revision(), revision);
    // The new file is another program's to change as before.
    std::fs::write(t.vault.root().join(&new), "Other\n").unwrap();
    k.outside_changes(&[new], now());
    assert_eq!(k.revision().notes, revision.notes + 1);
}

#[test]
fn nothing_is_written_to_the_vault_while_the_app_rests() {
    let t = dev_vault();
    let k = Arc::new(Kasten::open(t.vault.root()).unwrap());
    k.memo_walks();
    let bell = Bell::new();
    let _server = serve_with(mailbox(&t), "1.2.6", echo(&Arc::default()), bell.clone()).unwrap();
    let engine = Arc::clone(&k);
    let _watcher = watch_with(t.vault.root(), Some(bell), move |changes| {
        engine.outside_changes(&changes.paths, now());
    })
    .unwrap();
    k.read(NOTE).unwrap();
    std::thread::sleep(Duration::from_secs(1));
    let written = || {
        std::fs::metadata(alive_file(&t))
            .unwrap()
            .modified()
            .unwrap()
    };
    let (revision, stamp) = (k.revision(), written());
    k.read(NOTE).unwrap();
    std::thread::sleep(Duration::from_secs(4));
    assert_eq!(k.revision(), revision);
    assert_eq!(written(), stamp, "the sign of life is written seldom");
    assert!(until(|| mailbox(&t).alive(now()).is_some()));
}
