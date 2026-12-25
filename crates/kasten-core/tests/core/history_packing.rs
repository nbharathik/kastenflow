//! History stays quick over the years: what lies loose is packed while the
//! app rests, and every version is there at every moment.

use crate::common;

use std::cell::Cell;
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use std::time::Instant as Clock;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

const NEVER: &dyn Fn() -> bool = &|| false;

fn loose(root: &Path) -> usize {
    fs::read_dir(root.join(".git/objects"))
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().len() == 2)
        .map(|e| fs::read_dir(e.path()).map_or(0, Iterator::count))
        .sum()
}

/// Every object of the repository with its contents, as a fresh look finds it.
fn all(root: &Path) -> BTreeSet<(String, usize)> {
    let repo = git2::Repository::open(root).unwrap();
    let odb = repo.odb().unwrap();
    let mut ids = Vec::new();
    odb.foreach(|id| {
        ids.push(*id);
        true
    })
    .unwrap();
    ids.into_iter()
        .map(|id| {
            let object = odb.read(id).unwrap();
            assert_eq!(
                git2::Oid::hash_object(object.kind(), object.data()).unwrap(),
                id
            );
            (id.to_string(), object.len())
        })
        .collect()
}

/// Lets a file git marked read-only be changed, which Windows takes as "not to be removed" too.
fn unmark(file: &Path) {
    let mut open = fs::metadata(file).unwrap().permissions();
    #[expect(clippy::permissions_set_readonly_false, reason = "a test's own file")]
    open.set_readonly(false);
    fs::set_permissions(file, open).unwrap();
}

fn write_versions(k: &Kasten, count: usize) {
    for n in 0..count {
        fs::write(k.root().join("library/many.md"), format!("Version {n}\n")).unwrap();
        k.commit_external().unwrap().unwrap();
    }
}

#[test]
fn packing_keeps_every_version_and_goes_on_after() {
    let (_t, k) = open();
    write_versions(&k, 30);
    let before = all(k.root());
    let done = k.pack_history(NEVER).unwrap();
    assert_eq!(done.packed, before.len());
    assert_eq!(done.cleared, before.len());
    assert_eq!(loose(k.root()), 0);
    assert_eq!(all(k.root()), before);
    // This engine, which had the repository open, reads and adds as before.
    let log = k.log(Some("library/many.md"), 100).unwrap();
    assert_eq!(log.len(), 30);
    for (n, entry) in log.iter().rev().enumerate() {
        let text = k.file_at(&entry.id, "library/many.md").unwrap().unwrap();
        assert_eq!(text, format!("Version {n}\n"));
    }
    write_versions(&k, 2);
    let before = all(k.root());
    // Only what is new goes into the next pack.
    assert!(k.pack_history(NEVER).unwrap().packed < 10);
    assert_eq!(all(k.root()), before);
    assert_eq!(k.pack_history(NEVER).unwrap().packed, 0);
    assert!(Kasten::open(k.root()).unwrap().notices().is_empty());
}

#[test]
fn it_can_be_stopped_at_any_point() {
    let (_t, k) = open();
    write_versions(&k, 5);
    let before = all(k.root());
    // How often it asks, to stop it at each of a spread of points.
    let mut at = 0;
    loop {
        let asked = Cell::new(0);
        let done = k.pack_history(&|| {
            asked.set(asked.get() + 1);
            asked.get() > at
        });
        assert_eq!(all(k.root()), before, "stopped at {at}");
        if done.is_ok() && loose(k.root()) == 0 {
            break;
        }
        at += 1 + at / 5;
        assert!(at < 1_000_000);
    }
    let left: Vec<_> = fs::read_dir(k.root().join(".kasten/cache"))
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with("pack-"))
        .collect();
    assert!(left.is_empty(), "{left:?}");
}

#[test]
fn power_lost_between_the_steps_loses_nothing() {
    let (_t, k) = open();
    write_versions(&k, 5);
    let before = all(k.root());
    // The pack is in place, and nothing went yet.
    let asked = Cell::new(0);
    let small = loose(k.root());
    let _ = k.pack_history(&|| {
        asked.set(asked.get() + 1);
        fs::read_dir(k.root().join(".git/objects/pack"))
            .is_ok_and(|mut found| found.next().is_some())
    });
    assert_eq!(loose(k.root()), small);
    let pack = k.root().join(".git/objects/pack");
    let index = fs::read_dir(&pack)
        .unwrap()
        .flatten()
        .map(|e| e.path())
        .find(|p| p.extension().is_some_and(|ext| ext == "idx"))
        .expect("a pack");
    // Its list never got there: the pack counts for nothing.
    let kept = fs::read(&index).unwrap();
    unmark(&index);
    fs::remove_file(&index).unwrap();
    let k = Kasten::open(k.root()).unwrap();
    assert_eq!(all(k.root()), before);
    k.pack_history(NEVER).unwrap();
    assert_eq!(all(k.root()), before);
    assert_eq!(fs::read(&index).unwrap().len(), kept.len());
    assert_eq!(loose(k.root()), 0);
}

#[test]
fn a_pack_that_was_cut_short_never_costs_the_small_files() {
    for left in [0, 2, 1_000_000] {
        let (_t, k) = open();
        write_versions(&k, 5);
        let before = all(k.root());
        let pack = k.root().join(".git/objects/pack");
        // The run ends when the pack is in place.
        let _ =
            k.pack_history(&|| fs::read_dir(&pack).is_ok_and(|mut found| found.next().is_some()));
        let small = loose(k.root());
        assert_eq!(small, before.len());
        let file = fs::read_dir(&pack)
            .unwrap()
            .flatten()
            .map(|e| e.path())
            .find(|p| p.extension().is_some_and(|ext| ext == "pack"))
            .expect("a pack");
        let mut held = fs::read(&file).unwrap();
        // Cut to nothing, to half, or whole in length with a piece of it zeroed.
        if left == 1_000_000 {
            let middle = held.len() / 2;
            held[middle..middle + 40].fill(0);
        } else {
            held.truncate(held.len().checked_div(left).unwrap_or(0));
        }
        unmark(&file);
        // Windows moves no file that is open, and a pack is while a vault is.
        let root = k.root().to_owned();
        drop(k);
        fs::remove_file(&file).unwrap();
        fs::write(&file, &held).unwrap();

        let k = Kasten::open(&root).unwrap();
        k.pack_history(NEVER).unwrap();
        assert_eq!(all(k.root()), before, "{left}");
        assert_eq!(k.log(None, 100).unwrap().len(), 6);
        // What it held is in a new pack, and the damaged one is kept.
        assert_eq!(loose(k.root()), 0, "{left}");
        let kept: Vec<_> = fs::read_dir(k.root().join(".git/damaged-objects"))
            .unwrap()
            .flatten()
            .map(|e| fs::read(e.path()).unwrap())
            .collect();
        assert!(kept.contains(&held), "{left}");
        write_versions(&k, 2);
        let k = Kasten::open(k.root()).unwrap();
        assert!(k.notices().is_empty(), "{:?}", k.notices());
        assert_eq!(k.log(None, 100).unwrap().len(), 8);
    }
}

#[test]
fn a_damaged_version_stays_where_it_is() {
    let (_t, k) = open();
    write_versions(&k, 3);
    let id = git2::Repository::open(k.root())
        .unwrap()
        .revparse_single("HEAD:library/many.md")
        .unwrap()
        .id()
        .to_string();
    let file = k.root().join(".git/objects").join(&id[..2]).join(&id[2..]);
    unmark(&file);
    fs::write(&file, "damaged").unwrap();
    k.pack_history(NEVER).unwrap();
    assert_eq!(fs::read(&file).unwrap(), b"damaged");
    assert_eq!(loose(k.root()), 1);
}

#[test]
fn it_waits_until_nothing_changed_for_a_while() {
    let (_t, k) = open();
    assert!(
        k.pack_history_if_resting(NOW.millis, NEVER).is_none(),
        "too little to pack"
    );
    k.outside_changes(&["library/x.md".to_owned()], NOW.millis);
    assert!(k.pack_history_if_resting(NOW.millis, NEVER).is_none());
}

/// Run by hand: `cargo test … history_packing::years -- --ignored --nocapture`.
#[test]
#[ignore = "measures, and takes minutes"]
fn years_of_entries() {
    let (_t, k) = open();
    let root = k.root().to_owned();
    drop(k);
    let repo = git2::Repository::open(&root).unwrap();
    let who = git2::Signature::now("Ada", "ada@example.com").unwrap();
    for n in 0..20_000 {
        let head = repo.head().unwrap().peel_to_commit().unwrap();
        let blob = repo.blob(format!("Version {n}\n").as_bytes()).unwrap();
        let mut tree = repo.treebuilder(Some(&head.tree().unwrap())).unwrap();
        tree.insert("many.md", blob, 0o100_644).unwrap();
        let tree = repo.find_tree(tree.write().unwrap()).unwrap();
        repo.commit(Some("HEAD"), &who, &who, "edit", &tree, &[&head])
            .unwrap();
    }
    fs::write(root.join("many.md"), "Version 19999\n").unwrap();
    let timed = |what: &str| {
        let start = Clock::now();
        let k = Kasten::open(&root).unwrap();
        println!("{what}: opens in {:?}", start.elapsed());
        k
    };
    timed("first");
    let k = timed("60,000 small files");
    let before = all(&root);
    let start = Clock::now();
    while k.pack_history(NEVER).unwrap().packed > 0 {}
    println!("packed in {:?}, {} left", start.elapsed(), loose(&root));
    drop(k);
    timed("packed");
    assert_eq!(all(&root), before);
}
