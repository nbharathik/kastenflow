//! A deck moved to a project or back to the library: the same file with its id,
//! the scripts beside it and its versions, and every link to it follows. One
//! change, which one undo takes back to the byte. (A failure half-way is
//! tested in src/engine/deck_move.rs, where it can be made.)

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use kasten_core::history::Actor;
use kasten_core::{Kasten, content_hash};

use crate::common::{NOW, TempVault};
use crate::deck_support::{deck, open};

const PROJECT: &str = "photo-organiser";
const PAGE: &str = "library/shows-a-deck.md";
const BOARD: &str = "library/shows-a-deck.canvas";
const ME: Actor = Actor::Human;

/// Every file outside the vault's private folders, with its bytes.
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

/// A page and a board that name the deck at `path` in every way they can.
fn show(t: &TempVault, k: &Kasten, path: &str) {
    let name = path.rsplit('/').next().unwrap();
    fs::write(
        t.vault.root().join(PAGE),
        format!(
            "---\ntitle: Shows a deck\ntype: page\n---\r\n![[{path}]] [[{name}|the talk]] [it](kasten:deck/{path}?slide=s-a)\r\n\r\n| a |\r\n| - |\r\n| [[{path}\\|talk]] |\r\n\r\n`[[{path}]]`\r\n"
        ),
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
}

#[test]
fn a_move_takes_the_scripts_along_and_every_link_follows() {
    let (t, k, _s, path, text) = open();
    k.deck_script_write(&ME, &path, "plot.js", "return 1;\n", Some(""), NOW)
        .unwrap();
    show(&t, &k, &path);
    let name = path.rsplit('/').next().unwrap();

    let moved = k.move_deck(&ME, &path, Some(PROJECT), NOW).unwrap();

    let there = format!("projects/{PROJECT}/decks/{name}");
    assert_eq!(moved.path, there);
    assert_eq!(moved.moves[0], (path.clone(), there.clone()));
    assert_eq!(moved.moves.len(), 2);
    assert_eq!(moved.relinked, [BOARD, PAGE]);
    let root = t.vault.root();
    assert!(!root.join(&path).exists());
    assert!(!root.join(path.replace(".deck", ".scripts")).exists());
    assert_eq!(
        k.deck(&there).unwrap().text,
        text,
        "the same deck, id and all"
    );
    let scripts = kasten_core::deck::list_scripts(&t.vault, &there).unwrap();
    assert_eq!(scripts[0].text, "return 1;\n");
    assert_eq!(
        fs::read_to_string(root.join(PAGE)).unwrap(),
        format!(
            "---\ntitle: Shows a deck\ntype: page\n---\r\n![[{there}]] [[{name}|the talk]] [it](kasten:deck/{there}?slide=s-a)\r\n\r\n| a |\r\n| - |\r\n| [[{there}\\|talk]] |\r\n\r\n`[[{path}]]`\r\n"
        )
    );
    assert!(
        fs::read_to_string(root.join(BOARD))
            .unwrap()
            .contains(&there)
    );
    assert_eq!(
        k.log(None, 1).unwrap()[0].summary,
        format!("move: Tool use to {PROJECT}")
    );
    assert!(k.dirty().unwrap().is_empty());
}

#[test]
fn one_undo_gives_back_every_byte_an_edit_made_outside_the_app_too() {
    let (t, k, _s, path, text) = open();
    k.deck_script_write(&ME, &path, "plot.js", "return 1;\n", Some(""), NOW)
        .unwrap();
    show(&t, &k, &path);
    // Written by another program, and in no entry yet.
    fs::write(
        t.vault.root().join(&path),
        text.replace("Intro", "Introduction"),
    )
    .unwrap();
    let before = snapshot(&t);

    let moved = k.move_deck(&ME, &path, Some(PROJECT), NOW).unwrap();
    assert!(snapshot(&t) != before);
    let undone = k.undo_commit(&moved.commit.unwrap(), NOW).unwrap();

    assert!(undone.conflict.is_none());
    // Not assert_eq!: a failure would print every byte of the vault.
    assert!(snapshot(&t) == before, "something is not as it was");
}

#[test]
fn a_taken_name_gets_a_number_and_the_other_deck_is_left_alone() {
    let (t, k, _s, path, text) = open();
    let name = path.rsplit('/').next().unwrap();
    let there = format!("projects/{PROJECT}/decks/{name}");
    let other = deck("Another", &[]);
    fs::create_dir_all(t.vault.root().join(&there).parent().unwrap()).unwrap();
    fs::write(t.vault.root().join(&there), &other).unwrap();

    let moved = k.move_deck(&ME, &path, Some(PROJECT), NOW).unwrap();

    assert_eq!(moved.path, there.replace(".deck", "-2.deck"));
    assert_eq!(k.deck(&moved.path).unwrap().text, text);
    assert_eq!(k.deck(&there).unwrap().text, other);
}

#[test]
fn its_versions_go_with_it_there_and_back() {
    let (_t, k, _s, path, text) = open();
    let first = k.log(Some(&path), 10).unwrap()[0].id.clone();
    let mine = k
        .name_version(&ME, &path, "Before the committee", None, NOW)
        .unwrap();
    let moved = k.move_deck(&ME, &path, Some(PROJECT), NOW).unwrap().path;
    let later = text.replace("Intro", "Later");
    k.save_deck(&ME, &moved, &later, &content_hash(&text), NOW)
        .unwrap();
    k.commit_edits().unwrap();
    let back = k.move_deck(&ME, &moved, None, NOW).unwrap().path;
    assert_eq!(back, path);

    let ids: Vec<String> = k
        .log(Some(&back), 50)
        .unwrap()
        .into_iter()
        .map(|c| c.id)
        .collect();
    assert!(ids.contains(&first) && ids.contains(&mine), "{ids:?}");
    assert!(ids.len() >= 5, "two moves, an edit, a name and the making");
    assert_eq!(k.file_at(&first, &back).unwrap().as_deref(), Some(&*text));
    assert_eq!(k.file_at(&ids[0], &back).unwrap().as_deref(), Some(&*later));
    // The edit was made while the deck was in the project.
    assert_eq!(k.file_at(&ids[1], &back).unwrap().as_deref(), Some(&*later));
}

#[test]
fn a_new_deck_at_a_place_one_was_moved_to_does_not_take_its_versions() {
    let (_t, k, _s, path, _) = open();
    let first = k.log(Some(&path), 10).unwrap()[0].id.clone();
    let there = k.move_deck(&ME, &path, Some(PROJECT), NOW).unwrap().path;
    k.trash(&ME, &there, NOW).unwrap();
    let new = k
        .create_deck(&ME, "Tool use", Some(PROJECT), &deck("New", &[]), NOW)
        .unwrap();
    assert_eq!(new, there);
    let log = k.log(Some(&new), 50).unwrap();
    assert!(log.iter().all(|c| c.id != first));
}

#[test]
fn a_deck_back_from_the_trash_still_has_the_versions_from_before_its_move() {
    let (_t, k, _s, path, text) = open();
    let first = k.log(Some(&path), 10).unwrap()[0].id.clone();
    let there = k.move_deck(&ME, &path, Some(PROJECT), NOW).unwrap().path;
    let trashed = k.trash(&ME, &there, NOW).unwrap();
    assert_eq!(k.restore_deck(&ME, &trashed).unwrap(), there);
    assert!(
        k.log(Some(&there), 50)
            .unwrap()
            .iter()
            .any(|c| c.id == first)
    );
    assert_eq!(k.file_at(&first, &there).unwrap().as_deref(), Some(&*text));
}

#[test]
fn nothing_moves_when_it_is_there_already_or_cannot_go() {
    let (t, k, _s, path, _) = open();
    let before = snapshot(&t);
    let entries = k.log(None, 100).unwrap().len();
    let still = k.move_deck(&ME, &path, None, NOW).unwrap();
    assert!(still.path == path && still.moves.is_empty() && still.commit.is_none());
    assert!(k.move_deck(&ME, &path, Some("nope"), NOW).is_err());
    assert!(k.move_deck(&ME, "library/gone.deck", None, NOW).is_err());
    let template = k
        .create_deck_template(&ME, "Look", &deck("Look", &[]), NOW)
        .unwrap();
    assert!(k.move_deck(&ME, &template, Some(PROJECT), NOW).is_err());
    fs::remove_file(t.vault.root().join(&template)).unwrap();
    assert!(snapshot(&t) == before);
    assert_eq!(k.log(None, 100).unwrap().len(), entries + 1);
}
