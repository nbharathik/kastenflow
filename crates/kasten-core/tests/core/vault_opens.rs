//! A vault opens whatever became of its history, its settings or one of its
//! folders: the rest works, what is wrong is said, and putting it right moves
//! what is damaged aside and never deletes it.

use crate::common;

use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::history::GitToken;
use kasten_core::{HistorySource, Kasten};

/// A vault with two entries in its history.
fn with_history() -> TempVault {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    change(&k, "library/one.md", "One\n");
    t
}

/// Writes a page from outside and takes it into history.
fn change(k: &Kasten, path: &str, text: &str) {
    fs::write(k.root().join(path), text).unwrap();
    k.outside_changes(&[path.to_owned()], NOW.millis);
    k.commit_external().unwrap().expect("a commit");
}

fn entries(k: &Kasten) -> usize {
    k.log(None, 100).unwrap().len()
}

/// The names in the vault's folder that start with `start`.
fn named(root: &Path, start: &str) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(root)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .filter(|n| n.starts_with(start))
        .collect();
    names.sort();
    names
}

/// The pages are read, searched and saved, whatever history does.
fn works(k: &Kasten) {
    assert!(
        k.vault()
            .read("library/one.md")
            .unwrap()
            .text
            .contains("One")
    );
    assert!(!k.list().unwrap().is_empty());
}

#[test]
fn what_history_can_make_again_is_put_right_when_the_vault_opens() {
    for (file, damage) in [
        ("HEAD", ""),
        ("HEAD", "ref: re"),
        ("index", ""),
        ("index", "DIRC\0\0"),
        ("config", "[core\n\trepos"),
        ("refs/heads/main", ""),
        ("refs/heads/main", "\0\0\0\0\0\0\0\0"),
    ] {
        let t = with_history();
        let root = t.vault.root();
        let git = root.join(".git");
        fs::write(git.join(file), damage).unwrap();

        let k = Kasten::open(root).unwrap_or_else(|err| panic!("{file} {damage:?}: {err}"));
        works(&k);
        assert!(
            k.has_history(),
            "{file} {damage:?}: {:?}",
            k.history_trouble()
        );
        assert_eq!(entries(&k), 2, "{file} {damage:?}");
        let told = k.notices().join(" ");
        assert!(told.contains("History"), "{file}: {told}");
        // What was damaged is still there, under another name. Not among the
        // branches: there it would be one.
        let folder = git.clone();
        let stem = file.rsplit('/').next().unwrap();
        let kept = named(&folder, &format!("{stem}.unreadable"));
        assert_eq!(kept.len(), 1, "{file}: {kept:?}");
        assert_eq!(fs::read(folder.join(&kept[0])).unwrap(), damage.as_bytes());
        // It goes on as before.
        change(&k, "library/two.md", "Two\n");
        assert_eq!(entries(&k), 3);
        assert!(Kasten::open(root).unwrap().notices().is_empty());
    }
}

/// Damage only setting the folder aside gets past.
fn beyond_mending(root: &Path) {
    let git = root.join(".git");
    fs::write(git.join("HEAD"), "").unwrap();
    fs::remove_dir_all(git.join("refs/heads")).unwrap();
    fs::create_dir(git.join("refs/heads")).unwrap();
    fs::remove_dir_all(git.join("logs")).unwrap();
}

#[test]
fn a_damaged_history_is_set_aside_and_starts_again() {
    let t = with_history();
    let root = t.vault.root();
    beyond_mending(root);
    let before = named(&root.join(".git/objects"), "").len();

    let k = Kasten::open(root).unwrap();
    works(&k);
    assert!(!k.has_history());
    let trouble = k.history_trouble().expect("said");
    assert!(!trouble.what.is_empty());
    assert!(k.health(NOW.millis).history.trouble.is_some());
    assert!(k.notices().iter().any(|n| n.contains("History")));
    // Nothing happens to it by itself.
    assert!(named(root, ".git-damaged").is_empty());
    assert!(k.start_history().is_err(), "never written over");

    let aside = k.start_history_again(NOW).unwrap().expect("set aside");
    assert_eq!(named(root, ".git-damaged"), std::slice::from_ref(&aside));
    assert_eq!(named(&root.join(&aside).join("objects"), "").len(), before);
    assert!(k.has_history() && k.history_trouble().is_none());
    assert_eq!(entries(&k), 1);
    assert!(k.notices().is_empty());
    // The folder set aside is never part of the new history.
    assert_eq!(k.commit_external().unwrap(), None);
    change(&k, "library/two.md", "Two\n");
    let k = Kasten::open(root).unwrap();
    assert_eq!(entries(&k), 2);
    assert!(k.notices().is_empty());
}

#[test]
fn a_git_that_is_a_file_is_set_aside_as_well() {
    let t = with_history();
    let root = t.vault.root();
    fs::rename(root.join(".git"), root.with_extension("elsewhere")).unwrap();
    let names = format!("gitdir: {}\n", root.with_extension("elsewhere").display());
    fs::write(root.join(".git"), &names).unwrap();

    let k = Kasten::open(root).unwrap();
    works(&k);
    assert!(!k.has_history());
    let aside = k.start_history_again(NOW).unwrap().unwrap();
    assert_eq!(fs::read_to_string(root.join(aside)).unwrap(), names);
    assert_eq!(entries(&k), 1);
    fs::remove_dir_all(root.with_extension("elsewhere")).unwrap();
}

#[test]
fn power_lost_between_setting_aside_and_starting_leaves_a_vault_that_opens() {
    let t = with_history();
    let root = t.vault.root();
    beyond_mending(root);
    // The first step was done, the second never came.
    fs::rename(root.join(".git"), root.join(".git-damaged-20260101-1200")).unwrap();
    let k = Kasten::open(root).unwrap();
    works(&k);
    let trouble = k.history_trouble().expect("said");
    assert!(trouble.what.contains("set aside"), "{}", trouble.what);
    assert_eq!(k.start_history_again(NOW).unwrap(), None);
    assert_eq!(entries(&k), 1);

    // It stopped in the second step: a repository without an entry yet.
    fs::rename(root.join(".git"), root.join(".git-damaged-20260101-1201")).unwrap();
    git2::Repository::init(root).unwrap();
    let k = Kasten::open(root).unwrap();
    assert!(k.has_history());
    k.commit_external().unwrap().expect("everything goes in");
    assert_eq!(entries(&k), 1);
}

#[test]
fn a_damaged_history_is_brought_back_from_the_backup() {
    let t = with_history();
    let root = t.vault.root();
    let remote = root.with_extension("remote");
    git2::Repository::init_bare(&remote).unwrap();
    let bundle = root.with_extension("bundle");
    {
        let k = Kasten::open(root).unwrap();
        let url = remote.display().to_string();
        kasten_core::history::History::open(root)
            .unwrap()
            .unwrap()
            .push(&url)
            .unwrap();
        let mut out = fs::File::create(&bundle).unwrap();
        kasten_core::history::History::open(root)
            .unwrap()
            .unwrap()
            .write_bundle(&mut out)
            .unwrap();
        // Written after the last backup.
        change(&k, "library/two.md", "Two\n");
    }
    let sources = [
        HistorySource::Remote {
            url: remote.display().to_string(),
            token: None::<GitToken>,
        },
        HistorySource::File(bundle.clone()),
    ];
    for (n, source) in sources.iter().enumerate() {
        beyond_mending(root);
        let k = Kasten::open(root).unwrap();
        // A backup that cannot be reached changes nothing.
        let nowhere = HistorySource::File(root.with_extension("nowhere"));
        assert!(k.history_from_backup(&nowhere, NOW).is_err());
        assert!(root.join(".git").exists() && !k.has_history());

        k.history_from_backup(source, NOW).unwrap();
        assert_eq!(named(root, ".git-damaged").len(), n + 1);
        assert_eq!(entries(&k), 2, "the backup's history");
        assert_eq!(
            fs::read_to_string(root.join("library/two.md")).unwrap(),
            "Two\n",
            "no page is touched"
        );
        // What the backup had not got becomes an entry of its own.
        k.commit_external().unwrap().expect("a commit");
        assert_eq!(entries(&k), 3);
        assert_eq!(k.commit_external().unwrap(), None);
    }
    fs::remove_dir_all(remote).unwrap();
    fs::remove_file(bundle).unwrap();
}

#[test]
fn a_folder_that_may_not_be_read_is_skipped_and_named() {
    let t = with_history();
    let root = t.vault.root();
    let closed = root.join("library/closed");
    fs::create_dir(&closed).unwrap();
    let k = Kasten::open(root).unwrap();
    change(&k, "library/closed/inside.md", "Inside\n");
    if !common::close_folder(&closed) {
        return;
    }
    let k = Kasten::open(root).unwrap();
    works(&k);
    assert_eq!(k.health(NOW.millis).unread, ["library/closed"]);
    // History does not take what it cannot see for deleted.
    k.commit_external().unwrap();
    assert_eq!(entries(&k), 3);
    common::open_folder(&closed);
    k.rescan(NOW.millis).unwrap();
    assert!(k.health(NOW.millis).unread.is_empty());
    assert!(k.vault().read("library/closed/inside.md").is_ok());
}

/// The kinds and places `verify` names.
fn checked(k: &Kasten) -> Vec<(String, Option<String>)> {
    let report = k.verify().unwrap();
    report
        .problems
        .into_iter()
        .map(|p| (p.kind, p.path))
        .collect()
}

#[test]
fn a_check_names_damaged_settings_a_damaged_history_and_a_closed_folder() {
    let t = with_history();
    let root = t.vault.root();
    let named = |found: &[(String, Option<String>)], kind: &str, path: Option<&str>| {
        found.iter().any(|(k, p)| k == kind && p.as_deref() == path)
    };
    let found = checked(&Kasten::open(root).unwrap());
    assert!(
        !found
            .iter()
            .any(|(kind, _)| kind == "settings" || kind == "history")
    );

    fs::write(root.join(".kasten/config.yaml"), "name: [x\n").unwrap();
    beyond_mending(root);
    let closed = root.join("library/closed");
    fs::create_dir(&closed).unwrap();
    let shut = common::close_folder(&closed);
    let found = checked(&Kasten::open(root).unwrap());
    common::open_folder(&closed);
    assert!(
        named(&found, "settings", Some(".kasten/config.yaml")),
        "{found:?}"
    );
    assert!(named(&found, "history", None), "{found:?}");
    assert_eq!(named(&found, "unreadable", Some("library/closed")), shut);
}

/// Only Linux lets these names be made at all.
#[cfg(target_os = "linux")]
#[test]
fn a_page_whose_name_cannot_be_used_is_named_with_the_reason() {
    use std::os::unix::ffi::OsStrExt;
    let t = dev_vault();
    let root = t.vault.root();
    fs::write(root.join("library/Plan: two.md"), "Two\n").unwrap();
    let old = std::ffi::OsStr::from_bytes(b"library/caf\xe9.md");
    fs::write(root.join(old), "Old\n").unwrap();
    let k = Kasten::open(root).unwrap();
    let unlisted = k.health(NOW.millis).unlisted;
    let why = |path: &str| {
        let found = unlisted.iter().find(|file| file.path == path);
        found.map_or("", |file| file.why.as_str())
    };
    assert!(
        why("library/Plan: two.md").contains("holds “:”"),
        "{unlisted:?}"
    );
    assert!(
        why("library/caf\u{fffd}.md").contains("letters KastenFlow cannot read"),
        "{unlisted:?}"
    );
    assert_eq!(unlisted.len(), 2);
    let listed = k.list().unwrap();
    assert!(!listed.iter().any(|note| note.path.contains("Plan: two")));
}

#[test]
fn another_apps_folder_opens_as_it_is() {
    let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/import/obsidian");
    let t = common::fixture_copy(&source);
    let root = t.vault.root();
    // Every file but the app's own folder, with its bytes.
    let files = || {
        let mut out = Vec::new();
        let mut open = vec![root.to_owned()];
        while let Some(dir) = open.pop() {
            for entry in fs::read_dir(dir).unwrap().flatten() {
                let path = entry.path();
                if path.ends_with(".kasten") {
                    continue;
                }
                if path.is_dir() {
                    open.push(path);
                } else {
                    out.push((path.clone(), fs::read(&path).unwrap()));
                }
            }
        }
        out.sort();
        out
    };
    let before = files();
    let k = Kasten::open(root).unwrap();
    let notes = k.list().unwrap();
    let on_disk = before
        .iter()
        .filter(|(path, _)| path.extension().is_some_and(|e| e == "md"))
        .filter(|(path, _)| !path.components().any(|part| part.as_os_str() == ".trash"))
        .count();
    assert_eq!(notes.len(), on_disk);
    assert!(notes.iter().any(|n| !n.tags.is_empty()));
    assert!(
        notes
            .iter()
            .any(|n| !k.backlinks(&n.path).unwrap().is_empty())
    );
    assert!(files() == before, "opening changed a file");
}
