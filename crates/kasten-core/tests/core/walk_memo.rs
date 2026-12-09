//! Search, the link graph and the LaTeX document lookup do not walk the whole vault on every call when the engine is
//! told of changes made outside it (the app's watcher does): the lists of files are kept until a change is counted.
//! Without that, nothing else would tell of a file another program made, so each call walks as before.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::graph::Scope;
use kasten_core::history::Actor;

const OUTSIDE: &str = "projects/photo-organiser/boards/made-outside.canvas";

fn graph_text(k: &Kasten) -> String {
    serde_json::to_string(&k.graph(&Scope::Vault).unwrap()).unwrap()
}

fn ask_everything(k: &Kasten) {
    k.search("photo", 20).unwrap();
    graph_text(k);
    k.latex_doc_of("library/zettelkasten-method.md").unwrap();
}

#[test]
fn asking_again_does_not_walk_the_vault_again() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.memo_walks();
    ask_everything(&k);
    let first = k.vault_walks();
    assert!(first >= 1, "the first questions walk");

    for _ in 0..10 {
        ask_everything(&k);
    }
    // A generous bound: not one walk for each of the ten rounds (there were about thirty before).
    assert!(
        k.vault_walks() <= first + 2,
        "{} walks after {first}",
        k.vault_walks()
    );
}

#[test]
fn a_change_the_engine_counts_makes_the_lists_new() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.memo_walks();
    assert!(!graph_text(&k).contains("Fresh board"));

    k.create_board(&Actor::Human, "Fresh board", None, NOW)
        .unwrap();
    assert!(graph_text(&k).contains("Fresh board"));

    // A file made by another program is found once the watcher says so.
    fs::write(
        t.vault.root().join(OUTSIDE),
        "{\"nodes\":[],\"edges\":[]}\n",
    )
    .unwrap();
    k.outside_changes(&[OUTSIDE.to_owned()], NOW.millis);
    assert!(graph_text(&k).contains("made-outside"));
}

const NOTE: &str = "library/zettelkasten-method.md";

/// An engine that is told of outside changes, with every list already kept.
fn warm() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.memo_walks();
    ask_everything(&k);
    ask_everything(&k);
    (t, k)
}

#[test]
fn saving_a_note_causes_no_walk() {
    let (_t, k) = warm();
    let walks = k.vault_walks();
    let note = k.read(NOTE).unwrap();
    k.save_body(&Actor::Human, NOTE, "Typed.\n", &note.hash, NOW)
        .unwrap();
    k.append(&Actor::Human, NOTE, "More.", None, NOW).unwrap();
    k.outside_changes(&[NOTE.to_owned()], NOW.millis);
    ask_everything(&k);
    assert_eq!(k.vault_walks(), walks, "a note is in no list a walk makes");
}

#[test]
fn saving_a_board_causes_exactly_one_walk() {
    let (_t, k) = warm();
    let walks = k.vault_walks();
    k.create_board(&Actor::Human, "Fresh board", None, NOW)
        .unwrap();
    assert!(graph_text(&k).contains("Fresh board"));
    assert_eq!(k.vault_walks(), walks + 1);
    graph_text(&k);
    assert_eq!(k.vault_walks(), walks + 1, "and then the list is kept");
}

#[test]
fn a_folder_or_a_file_the_watcher_reports_causes_exactly_one_walk() {
    let (t, k) = warm();
    let walks = k.vault_walks();
    fs::write(
        t.vault.root().join(OUTSIDE),
        "{\"nodes\":[],\"edges\":[]}\n",
    )
    .unwrap();
    k.outside_changes(&["projects/photo-organiser/boards".to_owned()], NOW.millis);
    assert!(graph_text(&k).contains("made-outside"));
    assert_eq!(k.vault_walks(), walks + 1);
    graph_text(&k);
    assert_eq!(k.vault_walks(), walks + 1);

    let walks = k.vault_walks();
    k.outside_changes(
        &["projects/photo-organiser/decks/x.deck".to_owned()],
        NOW.millis,
    );
    graph_text(&k);
    assert_eq!(k.vault_walks(), walks + 1);
}

#[test]
fn a_rescan_walks_again() {
    let (t, k) = warm();
    let walks = k.vault_walks();
    // A file the watcher never reported.
    fs::write(
        t.vault.root().join(OUTSIDE),
        "{\"nodes\":[],\"edges\":[]}\n",
    )
    .unwrap();
    assert!(!graph_text(&k).contains("made-outside"), "kept until told");
    k.rescan(NOW.millis).unwrap();
    assert!(graph_text(&k).contains("made-outside"));
    assert_eq!(k.vault_walks(), walks + 1);
}

#[test]
fn an_engine_that_is_not_told_of_outside_changes_walks_every_time() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(!graph_text(&k).contains("made-outside"));
    fs::write(
        t.vault.root().join(OUTSIDE),
        "{\"nodes\":[],\"edges\":[]}\n",
    )
    .unwrap();
    assert!(graph_text(&k).contains("made-outside"));
}
