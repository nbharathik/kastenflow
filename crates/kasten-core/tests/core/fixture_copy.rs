//! A test's copy of the fixture never carries what a running app makes in it,
//! and a dev app writing into the fixture is named in one sentence instead of
//! failing unrelated tests.

use std::fs;
use std::time::{SystemTime, UNIX_EPOCH};

use kasten_core::bridge::{DIR, Mailbox, Platform};
use kasten_core::{Instant, ulid_at};

use crate::common::{copy_vault, fixture};

#[test]
fn a_copy_leaves_out_what_the_app_makes_and_keeps_everything_else() {
    let base = std::env::temp_dir().join(format!("kasten-copy-{}", ulid_at(Instant::now().millis)));
    let from = base.join("from");
    let to = base.join("to");
    fs::create_dir_all(from.join(".kasten/cache/bridge")).unwrap();
    fs::write(from.join(".kasten/cache/index.sqlite"), b"index").unwrap();
    fs::write(from.join(".kasten/cache/bridge/app-alive.json"), b"{}").unwrap();
    fs::write(from.join(".kasten/write.lock"), b"").unwrap();
    fs::write(from.join(".kasten/config.yaml"), b"plugins: {}\n").unwrap();
    fs::create_dir_all(from.join("library")).unwrap();
    fs::write(from.join("library/a.md"), b"# A\n").unwrap();

    copy_vault(&from, &to);

    assert!(
        !to.join(".kasten/cache").exists(),
        "the app's cache was copied"
    );
    assert!(
        !to.join(".kasten/write.lock").exists(),
        "the write lock was copied"
    );
    assert_eq!(
        fs::read(to.join(".kasten/config.yaml")).unwrap(),
        b"plugins: {}\n"
    );
    assert_eq!(fs::read(to.join("library/a.md")).unwrap(), b"# A\n");
    // Only the test's own folder under the system temp folder.
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn no_dev_app_is_writing_into_the_fixture() {
    let root = fixture();
    if !root.join(DIR).join("app-alive.json").exists() {
        return;
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64);
    let mailbox = Mailbox::open(&root, Platform::standard()).unwrap();
    if let Some(alive) = mailbox.alive(now) {
        panic!(
            "A KastenFlow dev app (process {}, version {}) is open on fixtures/dev-vault and \
             writes into it while the tests copy it: close it, move \
             fixtures/dev-vault/.kasten/cache/ out of the fixture, check that its notes and \
             journal days are unchanged, then run the tests again.",
            alive.pid, alive.version
        );
    }
}
