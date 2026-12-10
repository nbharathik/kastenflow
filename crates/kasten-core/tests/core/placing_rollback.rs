//! A placing op that fails after one of its own steps leaves the vault as it
//! was: a convert whose note cannot be filed keeps its old kind, and a
//! sub-page that moved away from its parent but could not leave it goes back
//! where it was. No history entry is made for what did not happen.

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const REPORT: &str = "projects/note-taking-study/pages/report-draft.md";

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
fn a_convert_that_cannot_file_the_note_keeps_its_old_kind() {
    let (t, k) = open();
    // A card goes to the project's `cards/`; a file of that name makes the
    // folder impossible, after the kind was already written.
    fs::write(
        t.vault.root().join("projects/note-taking-study/cards"),
        "not a folder",
    )
    .unwrap();
    let before = snapshot(&t);
    let was = head(&k);

    let result = k.convert_placed(&Actor::Human, REPORT, "card", NOW);

    assert!(result.is_err());
    // Not assert_eq!: a failure would print every byte of the vault.
    assert!(
        snapshot(&t) == before,
        "the page is as it was, with its old kind"
    );
    assert_eq!(k.read(REPORT).unwrap().meta.kind, "page");
    assert_eq!(
        head(&k),
        was,
        "no history entry for a convert that did not happen"
    );
}

#[test]
fn a_convert_that_works_still_files_the_note_and_records_one_entry() {
    let (t, k) = open();
    let was = head(&k);

    let placed = k
        .convert_placed(&Actor::Human, REPORT, "card", NOW)
        .unwrap();

    assert_eq!(
        placed.note.meta.path,
        "projects/note-taking-study/cards/report-draft.md"
    );
    assert!(!t.vault.root().join(REPORT).exists());
    assert_ne!(head(&k), was);
    assert!(k.log(None, 1).unwrap()[0].summary.starts_with("convert:"));
}

/// A sub-page that is read-only cannot have its `parent` key taken out (a
/// read-only file cannot be replaced on Windows), and that happens after it
/// moved out of its parent's folder. Only Windows refuses like this: on Unix
/// a read-only file can be replaced.
#[cfg(windows)]
#[test]
fn a_sub_page_that_cannot_leave_its_parent_is_not_left_moved() {
    const SUB: &str = "projects/note-taking-study/pages/related-work-notes.md";
    let (t, k) = open();
    let before = snapshot(&t);
    let was = head(&k);
    let file = t.vault.root().join(SUB);
    let mut permissions = fs::metadata(&file).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&file, permissions.clone()).unwrap();

    let result = k.move_note(&Actor::Human, SUB, None);

    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    // Writable again wherever it is now, so the vault can be cleared away.
    for at in [SUB, "library/related-work-notes.md"] {
        let _ = fs::set_permissions(t.vault.root().join(at), permissions.clone());
    }
    // Whether the refusal came at the move or at the parent key, nothing is
    // left half done.
    if result.is_err() {
        assert!(snapshot(&t) == before, "the sub-page is back, unchanged");
        assert_eq!(head(&k), was);
        assert_eq!(k.read(SUB).unwrap().meta.path, SUB);
    }
}
