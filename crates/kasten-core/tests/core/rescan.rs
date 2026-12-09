//! `rescan`: what the app runs when the watcher lost track of a burst (an
//! error, an overflow) or the computer slept, so the index and the kept lists
//! of files do not stay as they were.

use crate::common;

use std::fs;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use common::{NOW, dev_vault};
use kasten_core::Kasten;

#[test]
fn a_rescan_indexes_what_changed_unreported_and_counts_a_change() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let heard = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&heard);
    k.on_revision(move |_| {
        counted.fetch_add(1, Ordering::Relaxed);
    });
    let before = k.revision();

    fs::write(t.vault.root().join("inbox/from-phone.md"), "Synced in\n").unwrap();
    fs::remove_file(t.vault.root().join("library/zettelkasten-method.md")).unwrap();
    let paths =
        |k: &Kasten| -> Vec<String> { k.list().unwrap().into_iter().map(|n| n.path).collect() };
    assert!(!paths(&k).contains(&"inbox/from-phone.md".to_owned()));
    assert!(paths(&k).contains(&"library/zettelkasten-method.md".to_owned()));

    let changed = k.rescan(NOW.millis).unwrap();
    assert_eq!(changed, 2);
    assert!(paths(&k).contains(&"inbox/from-phone.md".to_owned()));
    assert!(!paths(&k).contains(&"library/zettelkasten-method.md".to_owned()));

    let after = k.revision();
    assert!(after.all > before.all && after.notes > before.notes && after.boards > before.boards);
    assert_eq!(after.epoch, before.epoch);
    assert_eq!(heard.load(Ordering::Relaxed), 1, "the window is told once");
}

#[test]
fn a_rescan_of_a_vault_that_is_as_the_index_has_it_still_counts_a_change() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let before = k.revision().all;
    assert_eq!(k.rescan(NOW.millis).unwrap(), 0);
    assert_eq!(k.revision().all, before + 1);
}
