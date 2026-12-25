//! What history answers is kept and carried on, and is always what a walk
//! from the start would say: after new entries, a merge, a history that was
//! set back or replaced, and entries another program made.

use crate::common::{TempVault, dev_vault};

use std::fs;

use git2::{Repository, Signature, Sort};
use kasten_core::history::{Actor, CommitInfo, History};

const NOTE: &str = "library/zettelkasten-method.md";
const OTHER: &str = "inbox/new.md";

fn started() -> (TempVault, History) {
    let t = dev_vault();
    let history = History::init(t.vault.root(), "v").unwrap();
    (t, history)
}

fn write(t: &TempVault, history: &History, path: &str, text: &str) -> String {
    fs::write(t.vault.root().join(path), text).unwrap();
    history
        .commit(&[path.to_owned()], text, &Actor::Human, "edit")
        .unwrap()
        .unwrap()
}

/// What git itself says: every commit in its order, those that changed `path`.
fn walked(t: &TempVault, path: Option<&str>, limit: usize) -> Vec<String> {
    let repo = Repository::open(t.vault.root()).unwrap();
    let mut walk = repo.revwalk().unwrap();
    walk.push_head().unwrap();
    walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME).unwrap();
    let at = |commit: &git2::Commit| {
        let entry = commit.tree().unwrap().get_path(path?.as_ref()).ok();
        entry.map(|entry| entry.id())
    };
    walk.map(|id| repo.find_commit(id.unwrap()).unwrap())
        .filter(|commit| path.is_none() || at(commit) != commit.parent(0).ok().and_then(|p| at(&p)))
        .take(limit)
        .map(|commit| commit.id().to_string())
        .collect()
}

fn ids(entries: &[CommitInfo]) -> Vec<String> {
    entries.iter().map(|entry| entry.id.clone()).collect()
}

/// Who made a page, asked of a history that has kept nothing.
fn made_by(t: &TempVault, path: &str) -> Option<String> {
    let fresh = History::open(t.vault.root()).unwrap().unwrap();
    fresh.first_change(path).unwrap().map(|made| made.id)
}

/// Asked twice (the second is the kept answer), for each of the ways it is asked.
fn check(t: &TempVault, history: &History) {
    for path in [
        None,
        Some(NOTE),
        Some(OTHER),
        Some("library"),
        Some("gone.md"),
    ] {
        for limit in [1, 3, 100] {
            let want = walked(t, path, limit);
            for _ in 0..2 {
                assert_eq!(
                    ids(&history.log(path, limit).unwrap()),
                    want,
                    "{path:?}, {limit}"
                );
            }
        }
        if let Some(path) = path {
            let made = history.first_change(path).unwrap().map(|made| made.id);
            assert_eq!(made, made_by(t, path), "who made {path}");
        }
    }
}

#[test]
fn new_entries_are_put_in_front_of_the_kept_ones() {
    let (t, history) = started();
    check(&t, &history);
    for n in 0..4 {
        write(&t, &history, NOTE, &format!("text {n}\n"));
        check(&t, &history);
        write(&t, &history, OTHER, &format!("other {n}\n"));
        check(&t, &history);
    }
    fs::remove_file(t.vault.root().join(NOTE)).unwrap();
    history
        .commit(&[NOTE.to_owned()], "gone", &Actor::Human, "trash")
        .unwrap();
    check(&t, &history);
    let again = write(&t, &history, NOTE, "something else\n");
    check(&t, &history);
    let made = history.first_change(NOTE).unwrap().unwrap();
    assert_eq!(made.id, again, "made anew by whoever put it back");
}

#[test]
fn entries_of_another_program_are_seen() {
    let (t, history) = started();
    write(&t, &history, NOTE, "one\n");
    check(&t, &history);
    let other = History::open(t.vault.root()).unwrap().unwrap();
    write(&t, &other, NOTE, "two\n");
    check(&t, &history);
}

#[test]
fn a_merge_and_a_history_set_back_make_the_answer_again() {
    let (t, history) = started();
    let base = write(&t, &history, NOTE, "base\n");
    let mine = write(&t, &history, OTHER, "mine\n");
    check(&t, &history);

    // Another line from `base` that changed the note, and a merge of the two.
    let repo = Repository::open(t.vault.root()).unwrap();
    let find = |id: &str| repo.find_commit(git2::Oid::from_str(id).unwrap()).unwrap();
    let who = Signature::now("Me", "me@example.com").unwrap();
    let blob = repo.blob(b"theirs\n").unwrap();
    let with_theirs = |tree: &git2::Tree| {
        let library = tree.get_path("library".as_ref()).unwrap();
        let library = repo.find_tree(library.id()).unwrap();
        let mut inner = repo.treebuilder(Some(&library)).unwrap();
        inner
            .insert("zettelkasten-method.md", blob, 0o100_644)
            .unwrap();
        let mut outer = repo.treebuilder(Some(tree)).unwrap();
        outer
            .insert("library", inner.write().unwrap(), 0o040_000)
            .unwrap();
        repo.find_tree(outer.write().unwrap()).unwrap()
    };
    let theirs = with_theirs(&find(&base).tree().unwrap());
    let theirs = repo
        .commit(None, &who, &who, "theirs", &theirs, &[&find(&base)])
        .unwrap();
    let joined = with_theirs(&find(&mine).tree().unwrap());
    let parents = [&find(&mine), &repo.find_commit(theirs).unwrap()];
    repo.commit(Some("HEAD"), &who, &who, "merge", &joined, &parents)
        .unwrap();
    check(&t, &history);
    assert!(
        ids(&history.log(None, 100).unwrap()).contains(&theirs.to_string()),
        "the other line is listed"
    );

    // Set back to before the merge, and on from there another way.
    let branch = repo.head().unwrap().name().unwrap().to_owned();
    repo.reference(&branch, find(&base).id(), true, "back")
        .unwrap();
    check(&t, &history);
    let tree = theirs_tree(&repo, theirs);
    repo.commit(Some("HEAD"), &who, &who, "again", &tree, &[&find(&base)])
        .unwrap();
    check(&t, &history);
}

fn theirs_tree(repo: &Repository, id: git2::Oid) -> git2::Tree<'_> {
    repo.find_commit(id).unwrap().tree().unwrap()
}

#[test]
fn a_copied_vault_is_read_once_not_at_every_look() {
    let t = dev_vault();
    let root = t.vault.root();
    let k = kasten_core::Kasten::init(root, "v").unwrap();
    // As in a copy: every file has another time than git's list says.
    let entries = |root: &std::path::Path| {
        let repo = Repository::open(root).unwrap();
        let mut index = repo.index().unwrap();
        index.read(true).unwrap();
        let seconds = index.iter().map(|entry| entry.mtime.seconds());
        seconds.collect::<Vec<i32>>()
    };
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(5_000);
    for path in ["library/zettelkasten-method.md", ".kasten/config.yaml"] {
        let file = fs::OpenOptions::new().append(true).open(root.join(path));
        file.unwrap().set_modified(old).unwrap();
    }
    let secs = old.duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i32;
    let known = || entries(root).into_iter().filter(|s| *s == secs).count();
    assert_eq!(known(), 0);
    assert_eq!(k.commit_external().unwrap(), None, "nothing differs");
    assert_eq!(known(), 2, "and git's list has the new times");

    // While another program holds the list, the look still tells the truth.
    let lock = root.join(".git/index.lock");
    fs::write(&lock, "").unwrap();
    fs::File::open(root.join(NOTE)).unwrap();
    assert_eq!(k.commit_external().unwrap(), None);
    fs::remove_file(&lock).unwrap();
}
