//! A deck's scripts folder (`<deck>.scripts/`) goes where its deck goes: to the trash with it, back from the trash
//! beside it (under its new name when it has one), and a copy of a deck gets a copy of it. No deck takes the name of a
//! scripts folder a deleted deck left behind, so it never inherits scripts it did not make. Nothing is deleted.

use std::fs;

use kasten_core::history::Actor;

use crate::common::NOW;
use crate::deck_support::open;

fn save(k: &kasten_core::Kasten, deck: &str, file: &str, text: &str) {
    k.deck_script_write(&Actor::Human, deck, file, text, Some(""), NOW)
        .unwrap();
}

fn scripts_of(deck: &str) -> String {
    deck.trim_end_matches(".deck").to_owned() + ".scripts"
}

#[test]
fn trashing_a_deck_takes_its_scripts_along_and_restoring_it_brings_them_back() {
    let (t, k, _s, deck, text) = open();
    save(&k, &deck, "results.js", "return deck.done();\n");
    save(&k, &deck, "design.txt", "Blue.\n");
    let root = t.vault.root();

    let trashed = k.trash(&Actor::Human, &deck, NOW).unwrap();
    assert!(!root.join(&deck).exists());
    assert!(
        !root.join(scripts_of(&deck)).exists(),
        "no scripts folder is left behind with no deck"
    );
    let kept = scripts_of(&trashed);
    assert_eq!(
        fs::read_to_string(root.join(&kept).join("results.js")).unwrap(),
        "return deck.done();\n"
    );
    // The folder is not a trashed thing of its own: the trash lists the deck.
    let listed = k.list_trash().unwrap();
    assert_eq!(listed.iter().filter(|x| x.original == deck).count(), 1);
    assert!(listed.iter().all(|x| !x.original.ends_with(".txt")));

    let back = k.restore_deck(&Actor::Human, &trashed).unwrap();
    assert_eq!(back, deck);
    assert_eq!(fs::read_to_string(root.join(&back)).unwrap(), text);
    assert_eq!(
        fs::read_to_string(root.join(scripts_of(&back)).join("design.txt")).unwrap(),
        "Blue.\n"
    );
    assert!(!root.join(&kept).exists(), "nothing is left in the trash");
    let folder = kasten_core::deck::list_scripts(&t.vault, &back).unwrap();
    assert_eq!(folder.len(), 2);

    // Both came back in one commit, so one undo takes the restore back whole.
    assert_eq!(k.log(None, 1).unwrap()[0].summary, "restore: Tool use");
}

#[test]
fn a_deck_restored_under_another_name_takes_its_scripts_to_that_name() {
    let (t, k, _s, deck, _) = open();
    save(&k, &deck, "results.js", "return deck.done();\n");
    let root = t.vault.root();
    let trashed = k.trash(&Actor::Human, &deck, NOW).unwrap();
    // Another deck took the place meanwhile.
    fs::write(root.join(&deck), crate::deck_support::deck("Other", &[])).unwrap();

    let back = k.restore_deck(&Actor::Human, &trashed).unwrap();
    assert_ne!(back, deck);
    assert_eq!(
        fs::read_to_string(root.join(scripts_of(&back)).join("results.js")).unwrap(),
        "return deck.done();\n"
    );
    assert!(
        !root.join(scripts_of(&deck)).exists(),
        "the other deck has none of them"
    );
}

#[test]
fn a_deck_without_scripts_trashes_and_restores_as_before() {
    let (t, k, _s, deck, text) = open();
    let trashed = k.trash(&Actor::Human, &deck, NOW).unwrap();
    assert!(!t.vault.root().join(scripts_of(&trashed)).exists());
    let back = k.restore_deck(&Actor::Human, &trashed).unwrap();
    assert_eq!(fs::read_to_string(t.vault.root().join(back)).unwrap(), text);
}

#[test]
fn a_new_deck_never_takes_the_name_of_a_scripts_folder_a_deck_left() {
    let (t, k, _s, deck, text) = open();
    let root = t.vault.root();
    // What a deck deleted outside KastenFlow leaves: a folder of scripts with no deck.
    let stray = root.join("library/tool-use-2.scripts");
    fs::create_dir_all(&stray).unwrap();
    fs::write(stray.join("old.js"), "return 1;\n").unwrap();

    let second = k
        .create_deck(&Actor::Human, "Tool use", None, &text, NOW)
        .unwrap();
    assert_ne!(second, deck);
    assert_eq!(
        second, "library/tool-use-3.deck",
        "it passes over the stray folder's name"
    );
    assert!(
        kasten_core::deck::list_scripts(&t.vault, &second)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn a_copy_of_a_deck_gets_a_copy_of_its_scripts_and_never_replaces_scripts_it_has() {
    let (t, k, s, deck, text) = open();
    save(&k, &deck, "results.js", "return deck.done();\n");
    let root = t.vault.root();
    let copy = k
        .create_deck(&Actor::Human, "Tool use copy", None, &text, NOW)
        .unwrap();

    let made = k
        .copy_deck_scripts(&Actor::Human, &deck, &copy, NOW)
        .unwrap();
    assert_eq!(made, 1);
    assert_eq!(
        fs::read_to_string(root.join(scripts_of(&copy)).join("results.js")).unwrap(),
        "return deck.done();\n"
    );
    // The original keeps its own.
    assert!(root.join(scripts_of(&deck)).join("results.js").is_file());
    // Named by the copy's own title (the text of this one still says "Tool use").
    assert_eq!(
        k.log(None, 1).unwrap()[0].summary,
        "duplicate: scripts of Tool use"
    );
    // A copy that has a scripts folder already is not written over.
    assert!(
        k.copy_deck_scripts(&Actor::Human, &deck, &copy, NOW)
            .is_err()
    );
    // A deck with no scripts has nothing to copy, and nothing is made.
    let other = k
        .create_deck(&Actor::Human, "Plain", None, &text, NOW)
        .unwrap();
    assert_eq!(
        k.copy_deck_scripts(&Actor::Human, &other, &copy, NOW)
            .unwrap(),
        0
    );
    // Agents duplicate decks no other way than the person's own tools: this door is the person's.
    assert!(
        k.copy_deck_scripts(&s.actor(), &deck, &other, NOW).is_err(),
        "a person's door"
    );
}
