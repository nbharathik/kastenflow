//! `has_any_deck` answers whether the vault has a deck without reading or listing them all: it stops at the first deck,
//! counts the folder walk it makes, and leaves out the slide templates, as `decks` does.

use std::fs;

use crate::common::dev_vault;
use kasten_core::Kasten;

#[test]
fn a_vault_with_a_deck_says_so_and_one_without_says_no() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(k.has_any_deck().unwrap());

    for deck in k.decks().unwrap() {
        fs::remove_file(t.vault.root().join(&deck.path)).unwrap();
    }
    assert!(k.decks().unwrap().is_empty());
    assert!(!k.has_any_deck().unwrap());
}

#[test]
fn a_slide_template_is_not_a_deck() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    for deck in k.decks().unwrap() {
        fs::remove_file(t.vault.root().join(&deck.path)).unwrap();
    }
    fs::create_dir_all(t.vault.root().join("templates/slides")).unwrap();
    fs::write(t.vault.root().join("templates/slides/look.deck"), "{}").unwrap();
    assert!(!k.has_any_deck().unwrap(), "only a template is there");
}

#[test]
fn each_look_is_one_counted_walk_and_reads_no_deck() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let walks = k.vault_walks();
    assert!(k.has_any_deck().unwrap());
    assert!(k.has_any_deck().unwrap());
    assert_eq!(k.vault_walks(), walks + 2);
}

#[test]
fn a_deck_that_cannot_be_read_still_counts() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    for deck in k.decks().unwrap() {
        fs::remove_file(t.vault.root().join(&deck.path)).unwrap();
    }
    fs::write(t.vault.root().join("library/broken.deck"), "not json").unwrap();
    assert!(k.has_any_deck().unwrap());
}
