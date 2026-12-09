//! A diagram renamed or moved, whose pages are relinked and then a board
//! cannot be rewritten, goes back where it was and every page and board is as
//! it was. The failure is made with what Windows refuses (a read-only file
//! cannot be replaced).
#![cfg(windows)]

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const BOARD: &str = "projects/photo-organiser/boards/brainstorm.canvas";
const PAGE: &str = "library/embeds-a-diagram.md";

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

/// A vault with a diagram, a page that embeds it and a board with a card for it.
fn open() -> (TempVault, Kasten, String) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let path = k
        .create_diagram(&Actor::Human, "Flow", None, None, NOW)
        .unwrap();
    let name = path.rsplit('/').next().unwrap();
    fs::write(
        t.vault.root().join(PAGE),
        format!("---\ntitle: Embeds a diagram\ntype: page\n---\nSee ![[{path}]] and [[{name}]].\n"),
    )
    .unwrap();
    fs::write(
        t.vault.root().join(BOARD),
        format!(
            "{{\"nodes\":[{{\"id\":\"n1\",\"type\":\"file\",\"file\":\"{path}\",\"x\":0,\"y\":0,\"width\":200,\"height\":100}}],\"edges\":[]}}"
        ),
    )
    .unwrap();
    k.reindex().unwrap();
    (t, k, path)
}

/// Runs `op` with the board read-only, then lets it be written again.
fn with_board_locked<T>(t: &TempVault, op: impl FnOnce() -> T) -> T {
    let board = t.vault.root().join(BOARD);
    let mut permissions = fs::metadata(&board).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&board, permissions.clone()).unwrap();
    let result = op();
    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    fs::set_permissions(&board, permissions).unwrap();
    result
}

#[test]
fn a_rename_whose_board_cannot_be_rewritten_leaves_everything_as_it_was() {
    let (t, k, path) = open();
    let before = snapshot(&t);
    let result = with_board_locked(&t, || {
        k.rename_diagram(&Actor::Human, &path, "Process map", NOW)
    });
    assert!(result.is_err());
    // Not assert_eq!: a failure would print every byte of the vault.
    assert!(
        snapshot(&t) == before,
        "the diagram is at its old path and the page and board are as they were"
    );
    assert!(t.vault.root().join(&path).is_file());
}

#[test]
fn a_move_whose_board_cannot_be_rewritten_leaves_everything_as_it_was() {
    let (t, k, path) = open();
    let before = snapshot(&t);
    let result = with_board_locked(&t, || {
        k.move_diagram(&Actor::Human, &path, Some("photo-organiser"), NOW)
    });
    assert!(result.is_err());
    assert!(
        snapshot(&t) == before,
        "the diagram is at its old path and the page and board are as they were"
    );
}

#[test]
fn a_rename_that_works_still_relinks_the_page_and_the_board() {
    let (t, k, path) = open();
    let moved = k
        .rename_diagram(&Actor::Human, &path, "Process map", NOW)
        .unwrap();
    assert_ne!(moved.path, path);
    let page = fs::read_to_string(t.vault.root().join(PAGE)).unwrap();
    assert!(page.contains(&moved.path), "{page}");
    let board = fs::read_to_string(t.vault.root().join(BOARD)).unwrap();
    assert!(board.contains(&moved.path), "{board}");
}
