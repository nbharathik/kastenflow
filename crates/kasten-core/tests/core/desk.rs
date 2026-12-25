//! Favourites, pins, project order and tab sets in the vault's own file:
//! gathered into history, joined with what another computer changed, and never
//! an undo step.

use std::fs;

use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::{Actor, History};
use serde_json::{Map, Value, json};

const DESK: &str = ".kasten/desk.json";
const NOTE: &str = "library/zettelkasten-method.md";

fn vault() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn favourites(list: &[&str]) -> Map<String, Value> {
    json!({ "favourites": list }).as_object().unwrap().clone()
}

fn join(k: &Kasten, was: &[&str], now: &[&str]) -> Value {
    k.join_desk(&Actor::Human, &favourites(was), &favourites(now), NOW)
        .unwrap()["favourites"]
        .clone()
}

fn commits(k: &Kasten) -> usize {
    let history = History::open(k.root()).unwrap().unwrap();
    history.log(None, 100).unwrap().len()
}

#[test]
fn clicks_are_gathered_into_one_entry_and_no_change_writes_nothing() {
    let (t, k) = vault();
    let file = t.vault.root().join(DESK);
    assert_eq!(join(&k, &[], &[]), json!([]));
    assert!(!file.exists(), "nothing arranged, no file");

    let before = commits(&k);
    assert_eq!(join(&k, &[], &["a"]), json!(["a"]));
    assert_eq!(join(&k, &["a"], &["a", "b"]), json!(["a", "b"]));
    assert_eq!(commits(&k), before);
    k.commit_edits().unwrap();
    assert_eq!(commits(&k), before + 1);
    let written = fs::metadata(&file).unwrap().modified().unwrap();
    assert_eq!(join(&k, &["a", "b"], &["a", "b"]), json!(["a", "b"]));
    assert_eq!(fs::metadata(&file).unwrap().modified().unwrap(), written);
    assert!(k.commit_edits().unwrap().is_none());
}

#[test]
fn what_came_from_another_computer_and_what_was_changed_here_are_both_there() {
    let (t, k) = vault();
    join(&k, &[], &["a", "b"]);
    let file = t.vault.root().join(DESK);
    // Get latest brought a favourite more and one less, and a key of a later version.
    let mut there: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
    there["favourites"] = json!(["b", "there"]);
    there["later"] = json!(true);
    fs::write(&file, there.to_string()).unwrap();
    assert_eq!(
        join(&k, &["a", "b"], &["a", "b", "here"]),
        json!(["b", "there", "here"])
    );
    let kept: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
    assert_eq!(kept["later"], json!(true));
    // A file that is gone took nobody's favourites out.
    fs::remove_file(&file).unwrap();
    assert_eq!(join(&k, &["a", "b"], &["a", "b"]), json!(["a", "b"]));
}

#[test]
fn an_undo_of_typing_leaves_the_favourites_and_alone_they_are_no_step() {
    let (t, k) = vault();
    let file = t.vault.root().join(DESK);
    join(&k, &[], &["a"]);
    let alone = k.commit_edits().unwrap().unwrap();
    let err = k.undo_commit(&alone, NOW).unwrap_err().to_string();
    assert!(err.contains("favourites"), "{err}");

    let was = k.read(NOTE).unwrap();
    k.save_body(&Actor::Human, NOTE, "New words.\n", &was.hash, NOW)
        .unwrap();
    join(&k, &["a"], &["a", "b"]);
    let both = k.commit_edits().unwrap().unwrap();
    k.undo_commit(&both, NOW).unwrap();
    assert!(!k.read(NOTE).unwrap().text.contains("New words."));
    assert!(fs::read_to_string(&file).unwrap().contains("\"b\""));
}

#[test]
fn a_file_that_does_not_read_is_left_as_it_is_and_an_agent_changes_nothing() {
    let (t, k) = vault();
    let file = t.vault.root().join(DESK);
    fs::write(&file, "{ half").unwrap();
    let now = favourites(&["a"]);
    assert!(k.join_desk(&Actor::Human, &Map::new(), &now, NOW).is_err());
    assert_eq!(fs::read_to_string(&file).unwrap(), "{ half");
    fs::remove_file(&file).unwrap();
    let agent = Actor::Agent {
        client: "agent".into(),
        session: "s".into(),
    };
    assert!(k.join_desk(&agent, &Map::new(), &now, NOW).is_err());
    assert!(!file.exists());
}
