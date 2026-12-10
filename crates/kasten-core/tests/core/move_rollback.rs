//! A move that fails part way leaves the vault as it was: the note back where
//! it was, the board still pointing at it, and no history entry for what did
//! not happen. The failure is made with what Windows refuses (a read-only
//! board cannot be replaced).
#![cfg(windows)]

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const BRAINSTORM: &str = "projects/photo-organiser/boards/brainstorm.canvas";
const METRIC: &str = "projects/photo-organiser/cards/duplicate-score-for-photos.md";
const MOVED: &str = "library/duplicate-score-for-photos.md";

/// Every file in the vault outside its private folders, by path, with its bytes.
fn snapshot(t: &TempVault) -> BTreeMap<String, Vec<u8>> {
    fn walk(dir: &Path, rel: &str, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let entry = entry.unwrap();
            let name = entry.file_name().to_string_lossy().into_owned();
            if rel.is_empty() && name.starts_with('.') {
                continue;
            }
            let path = if rel.is_empty() {
                name
            } else {
                format!("{rel}/{name}")
            };
            if entry.file_type().unwrap().is_dir() {
                walk(&entry.path(), &path, out);
            } else {
                out.insert(path, fs::read(entry.path()).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(t.vault.root(), "", &mut out);
    out
}

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn head(k: &Kasten) -> String {
    k.log(None, 1).unwrap()[0].id.clone()
}

#[test]
fn a_board_that_cannot_be_rewritten_leaves_the_move_undone_whole() {
    let (t, k) = open();
    let before = snapshot(&t);
    let was = head(&k);
    // A read-only board cannot be replaced, after the note was moved.
    let board = t.vault.root().join(BRAINSTORM);
    let mut permissions = fs::metadata(&board).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&board, permissions.clone()).unwrap();
    let result = k.move_note(&Actor::Human, METRIC, None);
    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    fs::set_permissions(&board, permissions).unwrap();

    assert!(result.is_err());
    // Not assert_eq!: a failure would print every byte of the vault.
    assert!(
        snapshot(&t) == before,
        "the note is back and the board as it was"
    );
    assert!(t.vault.root().join(METRIC).is_file());
    assert!(!t.vault.root().join(MOVED).exists());
    assert_eq!(
        head(&k),
        was,
        "no history entry for a move that did not happen"
    );
    assert_eq!(k.read(METRIC).unwrap().meta.path, METRIC);
}

#[test]
fn a_move_that_works_still_relinks_the_board_and_records_one_entry() {
    let (t, k) = open();
    let was = head(&k);
    let placed = k.move_placed(&Actor::Human, METRIC, None).unwrap();
    assert_eq!(placed.note.meta.path, MOVED);
    let root = t.vault.root();
    assert!(!root.join(METRIC).exists() && root.join(MOVED).is_file());
    assert!(
        fs::read_to_string(root.join(BRAINSTORM))
            .unwrap()
            .contains(MOVED)
    );
    assert_ne!(head(&k), was);
    assert!(k.log(None, 1).unwrap()[0].summary.starts_with("move:"));
}
