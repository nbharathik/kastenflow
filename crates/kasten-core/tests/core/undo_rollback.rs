//! An undo that cannot write every file it must stops with the vault as it
//! was: the files it had already put back go back to what they held, and
//! history gains nothing. The failure is made with what Windows refuses (a
//! read-only file cannot be replaced).
#![cfg(windows)]

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;

// Changes come in path order, so the library file is put back first and the
// project's card second.
const FIRST: &str = "library/welcome-to-kasten.md";
const SECOND: &str = "projects/photo-organiser/cards/duplicate-score-for-photos.md";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn head(k: &Kasten) -> String {
    k.log(None, 1).unwrap()[0].id.clone()
}

fn read(t: &TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

#[test]
fn a_second_file_that_cannot_be_written_leaves_the_first_as_it_was() {
    let (t, k) = open();
    let (first_before, second_before) = (read(&t, FIRST), read(&t, SECOND));
    let first_after = format!("{}\nFirst, edited.\n", first_before.trim_end_matches('\n'));
    let second_after = format!(
        "{}\nSecond, edited.\n",
        second_before.trim_end_matches('\n')
    );
    fs::write(t.vault.root().join(FIRST), &first_after).unwrap();
    fs::write(t.vault.root().join(SECOND), &second_after).unwrap();
    k.commit_external().unwrap();
    let commit = head(&k);
    assert_eq!(
        k.commit_changes(&commit).unwrap().len(),
        2,
        "one commit, two files"
    );

    let file = t.vault.root().join(SECOND);
    let mut permissions = fs::metadata(&file).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&file, permissions.clone()).unwrap();
    let result = k.undo_commit(&commit, NOW);
    assert!(result.is_err(), "{result:?}");
    // Both files hold the edit still, and history has nothing new.
    assert_eq!(read(&t, FIRST), first_after);
    assert_eq!(read(&t, SECOND), second_after);
    assert_eq!(head(&k), commit);

    // Once the file can be written, the same undo goes through whole.
    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    fs::set_permissions(&file, permissions).unwrap();
    let undone = k.undo_commit(&commit, NOW).unwrap();
    assert!(undone.conflict.is_none());
    assert_eq!(read(&t, FIRST), first_before);
    assert_eq!(read(&t, SECOND), second_before);
    assert_eq!(
        k.log(None, 1).unwrap()[0].undoes.as_deref(),
        Some(commit.as_str())
    );
}
