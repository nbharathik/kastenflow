//! A move or a nesting taken back by its commit: every file is where it was,
//! byte for byte, in whatever folder that was.

use std::fs;

use crate::change_sets::{open, snapshot};
use crate::common::{NOW, TempVault};
use crate::structure::page;
use kasten_core::history::Actor;
use kasten_core::{Error, Kasten, Placed};

/// A page in a folder of the person's own, and a sub-page whose `parent` is
/// not the last key: neither can be put back by moving it again.
fn vault() -> (TempVault, Kasten) {
    let (t, k, _) = open();
    page(&k, "Hub", None, None);
    for (path, text) in [
        (
            "Trips/Italy/rome.md",
            "---\nid: 01ROME0000000000000000000A\ntitle: Rome\ntype: page\n---\nTo [day one](day-one.md).\n",
        ),
        (
            "Trips/Italy/day-one.md",
            "---\nid: 01DAYONE00000000000000000A\nparent: 01ROME0000000000000000000A # stays\nx-other: {a: 1}\ntitle: Day one\ntype: page\n---\nBack to [Rome](rome.md) and [[Hub]].\n",
        ),
        (
            "library/index.md",
            "---\ntitle: Index\n---\n[Rome](../Trips/Italy/rome.md), [[Day one]], [one](../Trips/Italy/day-one.md)\n",
        ),
    ] {
        let file = t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
    k.reindex().unwrap();
    k.commit_external().unwrap();
    (t, k)
}

#[test]
fn a_move_or_a_nesting_goes_back_to_its_folder_and_bytes() {
    let (t, k) = vault();
    let garden = page_of_project(&k);
    let before = snapshot(t.vault.root());
    let me = Actor::Human;
    let day = "Trips/Italy/day-one.md";
    type Put<'a> = Box<dyn Fn() -> Result<Placed, Error> + 'a>;
    let puts: [Put; 5] = [
        Box::new(|| k.move_placed(&me, "Trips/Italy/rome.md", Some(&garden))),
        Box::new(|| k.move_placed(&me, day, None)),
        Box::new(|| k.nest_placed(&me, "Trips/Italy/rome.md", Some("library/hub.md"), NOW)),
        Box::new(|| k.nest_placed(&me, day, Some("library/hub.md"), NOW)),
        Box::new(|| k.nest_placed(&me, day, None, NOW)),
    ];
    for (at, put) in puts.iter().enumerate() {
        let placed = put().unwrap();
        assert_ne!(snapshot(t.vault.root()), before, "{at}: it was moved");
        assert!(placed.not_relinked.is_empty(), "{at}");
        let undone = k.undo_commit(&placed.commit.unwrap(), NOW).unwrap();
        assert!(undone.conflict.is_none(), "{at}: {undone:?}");
        assert_eq!(
            snapshot(t.vault.root()),
            before,
            "{at}: and is back to the byte"
        );
    }
}

/// A page without a header, and one whose title is written in another way
/// than the vault writes it: naming them back would change both.
#[test]
fn a_rename_goes_back_to_its_bytes_also_after_the_page_was_named_twice() {
    let (t, k) = vault();
    for (path, text) in [
        ("library/my-own-name.md", "Only words. [[Hub]]\n"),
        (
            "library/odd-one.md",
            "---\ntitle: 'Odd: one'   # kept\ncustom:   [1,  2]\n---\nBody [[my-own-name|alias]]\n",
        ),
    ] {
        fs::write(t.vault.root().join(path), text).unwrap();
    }
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    for path in ["library/my-own-name.md", "library/odd-one.md"] {
        let once = k.rename(&Actor::Human, path, "New name", NOW).unwrap();
        let twice = k
            .rename(&Actor::Human, &once.note.meta.path, "Newer name", NOW)
            .unwrap();
        assert_ne!(snapshot(t.vault.root()), before, "{path}: it was renamed");
        for renamed in [twice, once] {
            let undone = k.undo_commit(&renamed.commit.unwrap(), NOW).unwrap();
            assert!(undone.conflict.is_none(), "{path}: {undone:?}");
        }
        assert_eq!(snapshot(t.vault.root()), before, "{path}: back to the byte");
    }
}

fn page_of_project(k: &Kasten) -> String {
    k.create_project(&Actor::Human, "Garden", None, NOW)
        .unwrap()
        .folder
}
