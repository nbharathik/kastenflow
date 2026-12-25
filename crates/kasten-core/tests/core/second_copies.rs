//! Second copies of a file, whoever left them: named with what they are a
//! copy of, and one of the two kept with the other in the trash.

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

#[test]
fn copies_of_every_sync_app_are_in_one_list() {
    let (_t, k) = open();
    let copies = [
        ("library/p (conflict 2026-10-06 09-30).md", "KastenFlow"),
        (
            "library/p (from other computer 2026-10-06 09-30).md",
            "Get latest",
        ),
        ("library/p (Ada's conflicted copy 2026-12-24).md", "Dropbox"),
        ("library/p-LAPTOP-7QK2M9XA.md", "OneDrive"),
        (
            "library/p.sync-conflict-20261224-093000-7QK2M9X.md",
            "Syncthing",
        ),
        (
            "library/b.sync-conflict-20261224-093000-7QK2M9X.canvas",
            "Syncthing",
        ),
    ];
    fs::write(k.root().join("library/p.md"), "One\n").unwrap();
    for (path, _) in copies {
        fs::write(k.root().join(path), "{}").unwrap();
    }
    k.rescan(NOW.millis).unwrap();
    let health = k.health(NOW.millis);
    assert_eq!(health.copies.len(), copies.len(), "{:?}", health.copies);
    for (path, by) in copies {
        let found = health.copies.iter().find(|c| c.path == path).expect(path);
        assert_eq!(found.by, by);
        let original = path.ends_with(".md").then(|| "library/p.md".to_owned());
        assert_eq!(found.original, original, "{path}");
    }
    assert_eq!(k.activity(NOW.millis).conflicts.len(), copies.len());
}

#[test]
fn keeping_the_copy_puts_it_in_the_place_of_the_page() {
    let (_t, k) = open();
    let page = "library/p.md";
    let copy = "library/p (from other computer 2026-10-06 09-30).md";
    fs::write(
        k.root().join(page),
        "---\nid: A1\ntitle: Pea\nkeep: x\n---\nMine\n",
    )
    .unwrap();
    fs::write(
        k.root().join(copy),
        "---\nid: B2\ntitle: Pea (from other computer 2026-10-06 09-30)\nkeep: y\n---\nTheirs\n",
    )
    .unwrap();
    k.rescan(NOW.millis).unwrap();
    k.commit_external().unwrap();
    let commit = k
        .keep_copy(&Actor::Human, copy, page, NOW)
        .unwrap()
        .expect("an entry");
    assert_eq!(
        fs::read_to_string(k.root().join(page)).unwrap(),
        "---\nid: A1\ntitle: Pea\nkeep: y\n---\nTheirs\n"
    );
    assert!(!k.root().join(copy).exists());
    let trashed = &k.list_trash().unwrap()[0];
    assert_eq!(
        (trashed.original.as_str(), trashed.title.as_str()),
        (page, "Pea")
    );
    assert!(k.health(NOW.millis).copies.is_empty());

    // One step takes it back.
    assert!(k.undo_commit(&commit, NOW).unwrap().conflict.is_none());
    assert!(
        fs::read_to_string(k.root().join(page))
            .unwrap()
            .contains("Mine")
    );
    assert!(k.root().join(copy).exists());
    // Only a copy takes a page's place.
    assert!(
        k.keep_copy(&Actor::Human, "library/zettelkasten-method.md", page, NOW)
            .is_err()
    );
}
