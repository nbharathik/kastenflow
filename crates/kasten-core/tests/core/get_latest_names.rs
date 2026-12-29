//! What another computer, or a program with the key to the backup, can put
//! into it and a folder cannot or must not hold: the files of a `.git`
//! folder within the vault, a name Windows does not have, a repository
//! inside. None of it stops a sync, and nothing of the others is lost.

use std::path::Path;

use git2::{ObjectType, Oid, Repository, Signature};
use kasten_core::{Kasten, LatestOutcome};

use crate::common::NOW;
use crate::get_latest::{Two, at, page, two_computers};

/// A tree of `base` and one more entry, written as bytes, so that git's own
/// checks of a name do not stop it.
fn with(repo: &Repository, base: Option<Oid>, name: &str, mode: &str, id: Oid) -> Oid {
    let mut entries: Vec<(Vec<u8>, String, Oid)> = base.map_or_else(Vec::new, |base| {
        repo.find_tree(base)
            .unwrap()
            .iter()
            .map(|e| {
                (
                    e.name_bytes().to_vec(),
                    format!("{:o}", e.filemode()),
                    e.id(),
                )
            })
            .collect()
    });
    entries.retain(|(had, _, _)| had != name.as_bytes());
    entries.push((name.as_bytes().to_vec(), mode.to_owned(), id));
    // Git sorts a folder as if its name ended in a slash.
    entries.sort_by_key(|(name, mode, _)| {
        let mut key = name.clone();
        if mode == "40000" {
            key.push(b'/');
        }
        key
    });
    let mut bytes = Vec::new();
    for (name, mode, id) in entries {
        bytes.extend(mode.bytes().chain(*b" ").chain(name).chain([0]));
        bytes.extend(id.as_bytes());
    }
    repo.odb().unwrap().write(ObjectType::Tree, &bytes).unwrap()
}

/// Puts files into the backup itself, on top of what is there.
fn send(remote: &Path, files: &[(&str, &str)], pointer: Option<&str>) {
    let repo = Repository::open(remote).unwrap();
    let branch = repo
        .references()
        .unwrap()
        .flatten()
        .find(|r| r.is_branch())
        .unwrap();
    let parent = branch.peel_to_commit().unwrap();
    fn put(repo: &Repository, base: Option<Oid>, path: &str, mode: &str, id: Oid) -> Oid {
        let Some((folder, rest)) = path.split_once('/') else {
            return with(repo, base, path, mode, id);
        };
        let below = base.and_then(|base| {
            repo.find_tree(base)
                .unwrap()
                .get_name(folder)
                .map(|e| e.id())
        });
        let below = put(repo, below, rest, mode, id);
        with(repo, base, folder, "40000", below)
    }
    let mut tree = parent.tree_id();
    for (path, text) in files {
        let id = repo.blob(text.as_bytes()).unwrap();
        tree = put(&repo, Some(tree), path, "100644", id);
    }
    if let Some(path) = pointer {
        tree = put(&repo, Some(tree), path, "160000", parent.id());
    }
    let who = Signature::now("Other", "other@example.com").unwrap();
    let tree = repo.find_tree(tree).unwrap();
    repo.commit(branch.name().ok(), &who, &who, "sent", &tree, &[&parent])
        .unwrap();
}

/// Takes a folder at the top out of the backup itself.
fn take_away(remote: &Path, folder: &str) {
    let repo = Repository::open(remote).unwrap();
    let branch = repo
        .references()
        .unwrap()
        .flatten()
        .find(|r| r.is_branch())
        .unwrap();
    let parent = branch.peel_to_commit().unwrap();
    let mut left = repo.treebuilder(Some(&parent.tree().unwrap())).unwrap();
    left.remove(folder).unwrap();
    let tree = repo.find_tree(left.write().unwrap()).unwrap();
    let who = Signature::now("Other", "other@example.com").unwrap();
    repo.commit(branch.name().ok(), &who, &who, "gone", &tree, &[&parent])
        .unwrap();
}

/// The backup both computers of `two` push to.
fn backup(two: &Two) -> std::path::PathBuf {
    two.b_root.with_extension("remote.git")
}

fn backed_up(k: &Kasten, remote: &Path, path: &str) -> bool {
    k.push(NOW.millis).unwrap();
    let repo = Repository::open(remote).unwrap();
    let branch = repo
        .references()
        .unwrap()
        .flatten()
        .find(|r| r.is_branch())
        .unwrap();
    // Name by name: asked for as a path, git2 turns a backslash into a slash
    // on Windows and looks for another file.
    let mut id = branch.peel_to_tree().unwrap().id();
    for name in path.split('/') {
        let entry = repo
            .find_tree(id)
            .ok()
            .and_then(|tree| tree.get_name(name).map(|e| e.id()));
        let Some(entry) = entry else {
            return false;
        };
        id = entry;
    }
    true
}

const HOOKED: &str = "[core]\n\tfsmonitor = \"touch ran\"\n";

#[test]
fn a_git_folder_inside_the_vault_is_never_taken_in_and_a_sync_goes_on() {
    for joined in [false, true] {
        let two = two_computers();
        let remote = backup(&two);
        send(
            &remote,
            &[
                ("library/.git/config", HOOKED),
                ("library/.GIT/HEAD", "ref: refs/heads/main\n"),
                ("journal/x/GIT~1/config", HOOKED),
                ("inbox/sent.md", "# Sent\n"),
            ],
            None,
        );
        if joined {
            two.b
                .create(&kasten_core::history::Actor::Human, &page("Here"), NOW)
                .unwrap();
            two.b.commit_edits().unwrap();
        }
        let latest = two.b.get_latest(at(1)).unwrap();
        assert_eq!(latest.outcome, LatestOutcome::Merged);
        assert!(two.b_root.join("inbox/sent.md").is_file());
        for path in ["library/.git", "library/.GIT", "journal/x"] {
            assert!(!two.b_root.join(path).exists(), "{path}");
        }
        // Nothing waits for ever, the next sync works, and the backup loses them.
        two.b.commit_external().unwrap();
        two.b
            .create(&kasten_core::history::Actor::Human, &page("After"), NOW)
            .unwrap();
        two.b.commit_edits().unwrap();
        assert!(!backed_up(&two.b, &remote, "library/.git/config"));
        assert!(two.b.get_latest(at(2)).is_ok());
    }
}

#[test]
fn a_name_windows_does_not_have_stops_no_sync_and_is_lost_nowhere() {
    let two = two_computers();
    let remote = backup(&two);
    let names = ["assets/Screenshot 10:30.png", "assets/a\\b.txt"];
    send(
        &remote,
        &[
            (names[0], "png"),
            (names[1], "text"),
            ("inbox/sent.md", "# Sent\n"),
        ],
        None,
    );
    two.b.get_latest(at(1)).unwrap();
    assert!(two.b_root.join("inbox/sent.md").is_file());
    for name in names {
        assert_eq!(
            two.b_root.join(name).is_file(),
            cfg!(not(windows)),
            "{name}"
        );
    }
    // A later entry from here keeps them for the others.
    two.b.commit_external().unwrap();
    two.b
        .create(&kasten_core::history::Actor::Human, &page("After"), NOW)
        .unwrap();
    two.b.commit_edits().unwrap();
    two.b.commit_external().unwrap();
    for name in names {
        assert!(backed_up(&two.b, &remote, name), "{name}");
    }
    // Once the others take them away, they are gone here as well.
    take_away(&remote, "assets");
    two.b.get_latest(at(2)).unwrap();
    two.b
        .create(&kasten_core::history::Actor::Human, &page("Later"), NOW)
        .unwrap();
    two.b.commit_edits().unwrap();
    for name in names {
        assert!(!two.b_root.join(name).exists(), "{name}");
        assert!(!backed_up(&two.b, &remote, name), "{name}");
    }
}

#[test]
fn a_repository_inside_that_another_computer_points_to_stays_as_it_sent_it() {
    let two = two_computers();
    let remote = backup(&two);
    send(
        &remote,
        &[(
            ".gitmodules",
            "[submodule \"code\"]\n\tpath = code\n\turl = https://example.com/code.git\n",
        )],
        Some("code"),
    );
    two.b.get_latest(at(1)).unwrap();
    two.b.commit_external().unwrap();
    two.b
        .create(&kasten_core::history::Actor::Human, &page("After"), NOW)
        .unwrap();
    two.b.commit_edits().unwrap();
    assert!(backed_up(&two.b, &remote, "code"));
}
