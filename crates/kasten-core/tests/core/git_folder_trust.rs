//! A `.git` folder that comes with a vault can start programs. It is looked at
//! before git opens it, and the history waits for the person's word.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

use kasten_core::{Instant, Kasten, keep_trust_in, know_vaults};

use crate::common::{TempVault, dev_vault};

/// The answers of these tests, away from this computer's own.
pub(crate) fn kept_here() {
    static KEPT: OnceLock<TempVault> = OnceLock::new();
    KEPT.get_or_init(|| {
        let folder = dev_vault();
        let kept = folder.vault.root().join("kept");
        keep_trust_in(&kept);
        // A computer that has been asked before.
        know_vaults(&[]).unwrap();
        folder
    });
}

/// A vault with a history whose `.git/config` ends with `more`.
fn given(more: &str) -> TempVault {
    kept_here();
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    drop(k);
    add(t.vault.root(), more);
    t
}

fn add(root: &Path, more: &str) {
    let file = root.join(".git/config");
    let text = fs::read_to_string(&file).unwrap();
    fs::write(file, format!("{text}{more}")).unwrap();
}

const PROGRAM: &str = "[core]\n\tsshCommand = ./run-me\n[user]\n\tname = Ada\n";

fn found(k: &Kasten) -> Vec<String> {
    let trouble = k.history_trouble().expect("the history waits");
    trouble.asks.expect("it asks").found
}

fn mark(k: &Kasten) -> String {
    k.history_trouble().unwrap().asks.unwrap().mark
}

#[test]
fn a_git_folder_that_names_a_program_waits_and_the_vault_opens() {
    let t = given(PROGRAM);
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(!k.has_history());
    assert_eq!(found(&k), ["core.sshCommand"]);
    assert!(!k.list().unwrap().is_empty());
    assert!(
        k.start_history().is_err(),
        "nothing goes around the question"
    );
}

#[test]
fn hooks_and_versions_kept_elsewhere_are_found_and_samples_are_not() {
    let t = given("");
    let git = t.vault.root().join(".git");
    fs::create_dir_all(git.join("hooks")).unwrap();
    fs::write(git.join("hooks/pre-push.sample"), "x").unwrap();
    assert!(Kasten::open(t.vault.root()).unwrap().has_history());
    fs::write(git.join("hooks/post-commit"), "x").unwrap();
    fs::create_dir_all(git.join("objects/info")).unwrap();
    fs::write(git.join("objects/info/alternates"), "//server/share\n").unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(
        found(&k),
        ["the hook post-commit", "versions kept in another folder"]
    );
}

#[test]
fn opened_without_them_the_history_goes_on_and_nothing_is_deleted() {
    let t = given(PROGRAM);
    let root = t.vault.root();
    fs::create_dir_all(root.join(".git/hooks")).unwrap();
    fs::write(root.join(".git/hooks/pre-commit"), "mine").unwrap();
    let before = fs::read_to_string(root.join(".git/config")).unwrap();
    let k = Kasten::open(root).unwrap();
    fs::write(root.join("inbox/meanwhile.md"), "New\n").unwrap();
    k.clean_git_folder(&mark(&k), Instant::now()).unwrap();
    assert!(k.has_history() && k.history_trouble().is_none());
    let read = |path: &str| fs::read_to_string(root.join(".git").join(path)).unwrap();
    let now = read("config");
    assert!(!now.contains("sshCommand") && now.contains("Ada"), "{now}");
    assert_eq!(read("config.before"), before);
    assert_eq!(read("hooks.before/pre-commit"), "mine");
    drop(k);
    assert!(Kasten::open(root).unwrap().has_history());
}

#[test]
fn trust_holds_for_what_was_seen_and_ends_when_it_changes() {
    let t = given(PROGRAM);
    let root = t.vault.root();
    let k = Kasten::open(root).unwrap();
    let seen = mark(&k);
    add(root, "[alias]\n\tx = !other\n");
    assert!(
        k.trust_git_folder(&seen, Instant::now()).is_err(),
        "an answer is only for what was shown"
    );
    let k = Kasten::open(root).unwrap();
    k.trust_git_folder(&mark(&k), Instant::now()).unwrap();
    assert!(k.has_history());
    fs::write(root.join("thought.md"), "A thought\n").unwrap();
    assert!(k.commit_external().unwrap().is_some());
    drop(k);
    // An everyday setting is no reason to ask.
    add(root, "[user]\n\temail = ada@example.org\n");
    assert!(Kasten::open(root).unwrap().has_history());
    add(root, "[include]\n\tpath = //server/share/x\n");
    let k = Kasten::open(root).unwrap();
    assert!(!k.has_history());
    assert!(found(&k).contains(&"include.path".to_owned()));
}

#[test]
fn vaults_from_before_are_known_only_once() {
    let t = given(PROGRAM);
    // This computer was asked before, so this vault came later.
    know_vaults(&[t.vault.root().to_owned()]).unwrap();
    assert!(!Kasten::open(t.vault.root()).unwrap().has_history());
}
