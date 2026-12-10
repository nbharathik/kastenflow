//! Setting a header key and renaming a page can name the hash of the file as
//! the person last read it, as saving a body does: when the file changed on
//! disk since, nothing is written and nothing is recorded. Without a hash
//! they work as before.

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const PATH: &str = "library/zettelkasten-method.md";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn head(k: &Kasten) -> String {
    k.log(None, 1).unwrap()[0].id.clone()
}

/// The page as an outside tool leaves it after the editor loaded it: one
/// more line at the end.
fn changed_outside(t: &TempVault) -> String {
    let file = t.vault.path_of(PATH).unwrap();
    let text = format!("{}Added elsewhere.\n", fs::read_to_string(&file).unwrap());
    fs::write(&file, &text).unwrap();
    text
}

fn bytes(t: &TempVault) -> String {
    fs::read_to_string(t.vault.path_of(PATH).unwrap()).unwrap()
}

#[test]
fn a_header_key_is_not_set_over_a_file_that_changed_since_it_was_read() {
    let (t, k) = open();
    let loaded = k.read(PATH).unwrap();
    let outside = changed_outside(&t);
    let was = head(&k);

    let result = k.set_meta_checked(
        &Actor::Human,
        PATH,
        "icon",
        Some("compass"),
        Some(loaded.hash.as_str()),
        NOW,
    );

    let message = result.unwrap_err().to_string();
    assert!(message.contains("changed since"), "{message}");
    assert_eq!(
        bytes(&t),
        outside,
        "the file is as the outside tool left it"
    );
    assert_eq!(
        head(&k),
        was,
        "no history entry for a change that did not happen"
    );
}

#[test]
fn a_header_key_is_set_when_the_hash_still_matches() {
    let (t, k) = open();
    let loaded = k.read(PATH).unwrap();

    let note = k
        .set_meta_checked(
            &Actor::Human,
            PATH,
            "icon",
            Some("compass"),
            Some(loaded.hash.as_str()),
            NOW,
        )
        .unwrap();

    assert!(note.text.contains("icon: compass"), "{}", note.text);
    assert_eq!(bytes(&t), note.text);
}

#[test]
fn a_header_key_without_a_hash_works_as_before() {
    let (t, k) = open();
    let outside = changed_outside(&t);

    let note = k
        .set_meta(&Actor::Human, PATH, "icon", Some("compass"), NOW)
        .unwrap();

    assert!(note.text.contains("icon: compass"));
    assert!(
        note.text.ends_with("Added elsewhere.\n"),
        "the outside edit stays"
    );
    assert_ne!(bytes(&t), outside);
}

#[test]
fn a_page_is_not_renamed_over_a_file_that_changed_since_it_was_read() {
    let (t, k) = open();
    let loaded = k.read(PATH).unwrap();
    let outside = changed_outside(&t);
    let was = head(&k);

    let result = k.rename_checked(
        &Actor::Human,
        PATH,
        "Zettelkasten, revisited",
        Some(loaded.hash.as_str()),
        NOW,
    );

    let message = result.unwrap_err().to_string();
    assert!(message.contains("changed since"), "{message}");
    assert_eq!(
        bytes(&t),
        outside,
        "the title and the file name are as they were"
    );
    assert_eq!(
        head(&k),
        was,
        "no history entry for a rename that did not happen"
    );
}

#[test]
fn a_page_is_renamed_when_the_hash_still_matches_and_without_one() {
    let (_t, k) = open();
    let loaded = k.read(PATH).unwrap();
    let renamed = k
        .rename_checked(
            &Actor::Human,
            PATH,
            "Zettelkasten, revisited",
            Some(loaded.hash.as_str()),
            NOW,
        )
        .unwrap();
    assert_eq!(renamed.note.meta.title, "Zettelkasten, revisited");

    // The file moved on by that rename; a rename with no hash goes through.
    let at = renamed.note.meta.path.clone();
    let again = k
        .rename(&Actor::Human, &at, "Zettelkasten again", NOW)
        .unwrap();
    assert_eq!(again.note.meta.title, "Zettelkasten again");
}
