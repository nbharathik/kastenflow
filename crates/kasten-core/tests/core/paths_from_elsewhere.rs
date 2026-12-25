//! Files another computer sends that this one does not write: they are passed
//! over, the rest comes in, and none is taken for deleted.

use crate::common;

use std::fs;
use std::path::{Path, PathBuf};

use common::{NOW, dev_vault};
use git2::{ObjectType, Oid, Repository, Signature};
use kasten_core::history::{self, Actor};
use kasten_core::{Instant, Kasten};

struct Two {
    a: Kasten,
    b: Kasten,
    url: String,
    beside: Vec<PathBuf>,
    _t: common::TempVault,
}

impl Drop for Two {
    fn drop(&mut self) {
        for dir in &self.beside {
            // Only the test's own folders beside its vault.
            let _ = fs::remove_dir_all(dir);
        }
    }
}

fn confirm(k: &Kasten, url: &str) {
    let mut config = k.config();
    config.git.remote = Some(url.to_owned());
    config.git.push_delay_seconds = 0;
    k.set_config(config).unwrap();
    k.confirm_remote(Some(url));
}

fn two_computers() -> Two {
    let t = dev_vault();
    let a = Kasten::open(t.vault.root()).unwrap();
    a.start_history().unwrap();
    let remote = t.vault.root().with_extension("remote.git");
    Repository::init_bare(&remote).unwrap();
    let url = remote.to_string_lossy().into_owned();
    confirm(&a, &url);
    a.commit_external().unwrap();
    a.push(NOW.millis).unwrap();
    let b_root = t.vault.root().with_extension("second-computer");
    history::clone_backup(&url, None, &b_root).unwrap();
    let b = Kasten::open(&b_root).unwrap();
    confirm(&b, &url);
    let third = t.vault.root().with_extension("third-computer");
    Two {
        a,
        b,
        url,
        beside: vec![remote, b_root, third],
        _t: t,
    }
}

fn at(minutes: u64) -> Instant {
    Instant {
        millis: NOW.millis + minutes * 60_000,
    }
}

/// A tree object as it is written, for names git's own tools refuse.
fn raw_tree(repo: &Repository, mut entries: Vec<(String, String, Oid)>) -> Oid {
    entries.sort_by_key(|(mode, name, _)| {
        let slash = if mode == "40000" { "/" } else { "" };
        format!("{name}{slash}")
    });
    let mut bytes = Vec::new();
    for (mode, name, id) in entries {
        bytes.extend(format!("{mode} {name}\0").into_bytes());
        bytes.extend(id.as_bytes());
    }
    repo.odb().unwrap().write(ObjectType::Tree, &bytes).unwrap()
}

fn with_file(repo: &Repository, tree: Option<Oid>, path: &[&str], text: &str) -> Oid {
    let mut entries: Vec<(String, String, Oid)> = Vec::new();
    let mut below = None;
    if let Some(tree) = tree {
        for entry in &repo.find_tree(tree).unwrap() {
            let name = entry.name().unwrap().to_owned();
            if name == path[0] {
                below = Some(entry.id());
            } else {
                entries.push((format!("{:o}", entry.filemode()), name, entry.id()));
            }
        }
    }
    let entry = if path.len() == 1 {
        ("100644".to_owned(), repo.blob(text.as_bytes()).unwrap())
    } else {
        ("40000".to_owned(), with_file(repo, below, &path[1..], text))
    };
    entries.push((entry.0, path[0].to_owned(), entry.1));
    raw_tree(repo, entries)
}

/// Commits files onto the backup's branch, as another program could.
fn sent(two: &Two, files: &[(&[&str], &str)]) {
    let repo = Repository::open_bare(&two.url).unwrap();
    let branch = repo.references_glob("refs/heads/*").unwrap().next();
    let head = branch.unwrap().unwrap();
    let parent = head.peel_to_commit().unwrap();
    let mut tree = parent.tree_id();
    for (path, text) in files {
        tree = with_file(&repo, Some(tree), path, text);
    }
    let who = Signature::now("Other", "other@example.com").unwrap();
    let tree = repo.find_tree(tree).unwrap();
    let name = head.name().unwrap().to_owned();
    repo.commit(Some(&name), &who, &who, "sent", &tree, &[&parent])
        .unwrap();
}

const PROGRAM: &str = "[core]\n\tfsmonitor = a-program\n";

fn bad_folders(two: &Two) {
    sent(
        two,
        &[
            (&["projects", "x", ".git", "config"], PROGRAM),
            (&["projects", "y", ".GIT ", "config"], PROGRAM),
            (&["projects", "z", "git~1", "config"], PROGRAM),
            (&["projects", "w", ".g\u{200c}it", "config"], PROGRAM),
            (&["inbox", "beside.md"], "Came along.\n"),
        ],
    );
}

fn none_of_them(root: &Path) {
    for folder in ["x/.git", "y/.GIT ", "z/git~1", "w/.g\u{200c}it"] {
        assert!(!root.join("projects").join(folder).exists(), "{folder}");
    }
    assert_eq!(
        fs::read_to_string(root.join("inbox/beside.md")).unwrap(),
        "Came along.\n"
    );
}

#[test]
fn a_git_folder_of_a_sync_is_passed_over_and_the_rest_comes_in() {
    let two = two_computers();
    let kept = two.b.root().join("projects/x/.git");
    bad_folders(&two);
    two.b.get_latest(at(1)).unwrap();
    none_of_them(two.b.root());

    // The next sync goes on, and what is on a disk already stays.
    fs::create_dir_all(&kept).unwrap();
    fs::write(kept.join("config"), "mine").unwrap();
    fs::write(two.b.root().join("inbox/later.md"), "Later.\n").unwrap();
    two.b.commit_external().unwrap();
    two.b.push(at(2).millis).unwrap();
    two.a.get_latest(at(3)).unwrap();
    none_of_them(two.a.root());
    assert!(two.a.root().join("inbox/later.md").is_file());
    assert_eq!(fs::read_to_string(kept.join("config")).unwrap(), "mine");
}

#[test]
fn joining_with_a_git_folder_there_works_too() {
    let two = two_computers();
    bad_folders(&two);
    fs::write(two.b.root().join("inbox/here.md"), "Here.\n").unwrap();
    two.b.commit_external().unwrap();
    two.b.get_latest(at(1)).unwrap();
    none_of_them(two.b.root());
    two.b.push(at(2).millis).unwrap();
    two.a.get_latest(at(3)).unwrap();
    none_of_them(two.a.root());
    assert!(two.a.root().join("inbox/here.md").is_file());
}

#[test]
fn a_backup_with_a_git_folder_in_it_is_still_restored() {
    let two = two_computers();
    bad_folders(&two);
    let third = two.beside[2].clone();
    history::clone_backup(&two.url, None, &third).unwrap();
    none_of_them(&third);
    let k = Kasten::open(&third).unwrap();
    k.commit_external().unwrap();
    assert!(k.dirty().unwrap().is_empty());
}

#[test]
fn restoring_everything_passes_over_a_git_folder() {
    let two = two_computers();
    bad_folders(&two);
    two.b.get_latest(at(1)).unwrap();
    let bad = two.b.log(None, 1).unwrap()[0].id.clone();
    fs::write(two.b.root().join("inbox/beside.md"), "Changed.\n").unwrap();
    two.b.commit_external().unwrap();
    two.b.restore_vault(&Actor::Human, &bad, at(2)).unwrap();
    none_of_them(two.b.root());
}

#[cfg(unix)]
#[test]
fn a_name_only_some_systems_allow_comes_in_where_it_can() {
    const NAME: &str = "inbox/Screenshot 10:30.png";
    let two = two_computers();
    fs::write(two.a.root().join(NAME), "picture").unwrap();
    fs::write(two.a.root().join("inbox/a\\b.md"), "Back.\n").unwrap();
    two.a.commit_external().unwrap();
    two.a.push(at(1).millis).unwrap();
    two.b.get_latest(at(2)).unwrap();
    assert_eq!(fs::read(two.b.root().join(NAME)).unwrap(), b"picture");
    assert!(two.b.root().join("inbox/a\\b.md").is_file());
}

#[cfg(unix)]
#[test]
fn what_a_link_hides_here_is_not_taken_for_deleted() {
    let two = two_computers();
    let elsewhere = &two.beside[2];
    fs::create_dir_all(elsewhere).unwrap();
    std::os::unix::fs::symlink(elsewhere, two.b.root().join("linked")).unwrap();
    fs::create_dir_all(two.a.root().join("linked")).unwrap();
    fs::write(two.a.root().join("linked/one.md"), "One.\n").unwrap();
    two.a.commit_external().unwrap();
    two.a.push(at(1).millis).unwrap();
    two.b.get_latest(at(2)).unwrap();
    assert!(fs::read_dir(elsewhere).unwrap().next().is_none());
    fs::write(two.b.root().join("inbox/more.md"), "More.\n").unwrap();
    two.b.commit_external().unwrap();
    two.b.get_latest(at(3)).unwrap();
    two.b.push(at(4).millis).unwrap();
    two.a.get_latest(at(5)).unwrap();
    assert!(two.a.root().join("linked/one.md").is_file());
    assert!(two.a.root().join("inbox/more.md").is_file());

    // Deleted on the computer that has it, it does not come back from here.
    fs::remove_file(two.a.root().join("linked/one.md")).unwrap();
    two.a.commit_external().unwrap();
    two.a.push(at(6).millis).unwrap();
    two.b.get_latest(at(7)).unwrap();
    fs::write(two.b.root().join("inbox/last.md"), "Last.\n").unwrap();
    two.b.commit_external().unwrap();
    two.b.push(at(8).millis).unwrap();
    two.a.get_latest(at(9)).unwrap();
    assert!(two.a.root().join("inbox/last.md").is_file());
    assert!(!two.a.root().join("linked/one.md").exists());
}

/// A vault an earlier version left half way through a sync gets free.
#[test]
fn a_sync_an_earlier_version_could_not_finish_is_finished() {
    let two = two_computers();
    bad_folders(&two);
    let root = two.b.root().to_owned();
    let repo = Repository::open(&root).unwrap();
    let ours = repo.head().unwrap().target().unwrap().to_string();
    let mut remote = repo.remote_anonymous(&two.url).unwrap();
    remote
        .fetch(&["refs/heads/*:refs/kasten/tried/*"], None, None)
        .unwrap();
    let tried = repo.references_glob("refs/kasten/tried/*").unwrap().next();
    let theirs = tried.unwrap().unwrap().target().unwrap();
    let tree = repo.find_commit(theirs).unwrap().tree_id().to_string();
    let journal = format!(
        r#"{{"ours":"{ours}","theirs":"{theirs}","tree":"{tree}","merge":false,"copies":[],"setAside":[]}}"#
    );
    fs::write(root.join(".kasten/cache/get-latest.json"), journal).unwrap();
    fs::create_dir_all(root.join("projects/x/.git")).unwrap();
    fs::write(root.join("projects/x/.git/config"), PROGRAM).unwrap();
    two.b.get_latest(at(1)).unwrap();
    assert!(!two.b.unfinished_get_latest());
    assert!(root.join("inbox/beside.md").is_file());
    two.b.push(at(2).millis).unwrap();
}
