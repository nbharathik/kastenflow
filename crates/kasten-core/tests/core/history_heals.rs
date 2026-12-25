//! Parts of the history that a power cut or a sync app emptied: what the
//! files in the vault can make again is written again before the next entry,
//! and what cannot is told, with the ways back.

use crate::backup_support::{Remote, commit_page, with_backup};
use crate::common;

use std::fs;
use std::path::{Path, PathBuf};

use common::{NOW, TempVault, dev_vault};
use kasten_core::backup::BackUpNow;
use kasten_core::{HistorySource, Instant, Kasten};

/// A vault with history whose newest entry holds `library/e1.md`.
fn with_page() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    put(&k, "library/e1.md", "One\n");
    (t, k)
}

/// Writes a page from outside and takes it into history.
fn put(k: &Kasten, path: &str, text: &str) {
    fs::write(k.root().join(path), text).unwrap();
    k.outside_changes(&[path.to_owned()], NOW.millis);
    k.commit_external()
        .unwrap_or_else(|err| panic!("{path}: {err}"))
        .expect("an entry");
}

/// The file git keeps the object of `rev` in.
fn object(root: &Path, rev: &str) -> PathBuf {
    let repo = git2::Repository::open(root).unwrap();
    let id = repo.revparse_single(rev).unwrap().id().to_string();
    root.join(".git/objects").join(&id[..2]).join(&id[2..])
}

/// Cuts the object of `rev` to `keep` bytes.
fn cut(root: &Path, rev: &str, keep: usize) {
    let file = object(root, rev);
    let held = fs::read(&file).unwrap();
    let _ = fs::remove_file(&file);
    fs::write(&file, &held[..keep.min(held.len())]).unwrap();
}

/// Everything the newest entry names can be read, whole.
fn whole(root: &Path) {
    let repo = git2::Repository::open(root).unwrap();
    let tree = repo.head().unwrap().peel_to_tree().unwrap();
    tree.walk(git2::TreeWalkMode::PreOrder, |dir, entry| {
        entry
            .to_object(&repo)
            .unwrap_or_else(|err| panic!("{dir}{:?}: {err}", entry.name()));
        git2::TreeWalkResult::Ok
    })
    .unwrap();
}

fn entries(k: &Kasten) -> usize {
    k.log(None, 100).unwrap().len()
}

#[test]
fn an_emptied_part_of_the_newest_entry_is_written_again_before_the_next_one() {
    for (rev, keep) in [
        ("HEAD:library/e1.md", 0),
        ("HEAD:library/e1.md", 3),
        ("HEAD:library", 0),
        ("HEAD:projects", 0),
        ("HEAD:projects", 9),
        ("HEAD^{tree}", 0),
        // Cut in the middle, git would wait for the rest for ever.
        ("HEAD^{tree}", 40),
    ] {
        for restarted in [false, true] {
            let (t, k) = with_page();
            let root = t.vault.root();
            let file = object(root, rev);
            cut(root, rev, keep);
            let damaged = fs::read(file).unwrap();
            let k = if restarted {
                drop(k);
                Kasten::open(root).unwrap()
            } else {
                k
            };
            // A change elsewhere, and one in the same folder.
            put(&k, "journal/other.md", "Other\n");
            put(&k, "library/e2.md", "Two\n");
            assert!(k.history_trouble().is_none(), "{rev}");
            assert!(entries(&k) >= 4, "{rev}: {}", entries(&k));
            whole(root);
            let told = k.notices().join(" ");
            assert!(told.contains("written again"), "{rev} {restarted}: {told}");
            // The damaged one is kept.
            let kept: Vec<Vec<u8>> = fs::read_dir(root.join(".git/damaged-objects"))
                .unwrap()
                .flatten()
                .map(|entry| fs::read(entry.path()).unwrap())
                .collect();
            assert!(kept.contains(&damaged), "{rev}");
            assert!(Kasten::open(root).unwrap().notices().is_empty(), "{rev}");
        }
    }
}

#[test]
fn what_was_damaged_while_the_app_was_closed_is_found_when_it_starts() {
    let (t, k) = with_page();
    let root = t.vault.root();
    let long: String = (0..5000).map(|n| format!("{} ", n * n % 7919)).collect();
    put(&k, "library/long.md", &long);
    drop(k);
    for (page, keep) in [("library/e1.md", 0), ("library/long.md", 9000)] {
        cut(root, &format!("HEAD:{page}"), keep);
        let k = Kasten::open(root).unwrap();
        assert_eq!(k.take_in_while_away(NOW).unwrap(), None);
        whole(root);
        assert!(k.notices().join(" ").contains(page), "{page}");
    }
}

#[test]
fn a_version_no_file_holds_any_more_keeps_no_later_entry_out() {
    let (t, k) = with_page();
    let root = t.vault.root();
    cut(root, "HEAD:library/e1.md", 0);
    // The page went on meanwhile, so nothing here holds the version.
    fs::write(root.join("library/e1.md"), "Later\n").unwrap();
    put(&k, "journal/other.md", "Other\n");
    whole(root);
    assert!(k.history_trouble().is_none());
    let told = k.notices().join(" ");
    assert!(
        told.contains("library/e1.md") && told.contains("lost"),
        "{told}"
    );
    put(&k, "library/e2.md", "Two\n");
}

#[test]
fn going_back_to_an_older_entry_takes_in_what_came_after_it() {
    for damage in ["commit", "half a commit", "tree and list"] {
        let (t, k) = with_page();
        let root = t.vault.root();
        drop(k);
        if damage == "commit" {
            cut(root, "HEAD", 0);
        } else if damage == "half a commit" {
            cut(root, "HEAD", 60);
        } else {
            cut(root, "HEAD^{tree}", 0);
            fs::write(root.join(".git/index"), "").unwrap();
        }
        let k = Kasten::open(root).unwrap();
        assert!(k.has_history(), "{damage}: {:?}", k.history_trouble());
        assert_eq!(entries(&k), 1, "{damage}");
        let away = k
            .take_in_while_away(NOW)
            .unwrap_or_else(|err| panic!("{damage}: {err}"))
            .expect("the page is an entry again");
        assert_eq!(away.files, 1);
        assert_eq!(entries(&k), 2);
        whole(root);
    }
}

fn back_up(k: &Kasten, step: u64) {
    let done = k.back_up_now(NOW.millis + step * 60_000);
    assert!(matches!(done, BackUpNow::Done { .. }), "{done:?}");
}

/// Damage that nothing in the vault can mend: an older version of a page that
/// no backup holds yet.
fn cannot_be_sent(k: &Kasten) {
    put(k, "library/e1.md", "Lost\n");
    cut(k.root(), "HEAD:library/e1.md", 0);
    fs::write(k.root().join("library/e1.md"), "Later\n").unwrap();
    put(k, "journal/other.md", "Other\n");
}

#[test]
fn a_running_app_offers_the_ways_back_when_the_backup_cannot_go_on() {
    let (_t, k, remote) = with_backup();
    k.commit_external().unwrap();
    back_up(&k, 0);
    let sent = remote.tip("main").unwrap();
    cannot_be_sent(&k);
    assert!(matches!(
        k.back_up_now(NOW.millis + 60_000),
        BackUpNow::Not { .. }
    ));
    let trouble = k.history_trouble().expect("told");
    assert!(!trouble.off, "new versions are still kept");
    assert!(trouble.what.contains("library/e1.md"), "{}", trouble.what);
    assert!(k.health(NOW.millis).history.in_backup);

    // Back to the backup's history while the app runs, and on from there.
    k.history_from_remote(NOW).unwrap().expect("set aside");
    assert!(k.history_trouble().is_none());
    k.commit_external().unwrap().expect("what came after it");
    back_up(&k, 2);
    let tip = remote.tip("main").unwrap();
    assert!(
        remote
            .repo()
            .graph_descendant_of(
                git2::Oid::from_str(&tip).unwrap(),
                git2::Oid::from_str(&sent).unwrap()
            )
            .unwrap()
    );
    assert!(remote.holds_file("main", "journal/other.md"));
}

/// Damage only setting the folder aside gets past.
fn beyond_mending(root: &Path) {
    let git = root.join(".git");
    fs::write(git.join("HEAD"), "").unwrap();
    fs::remove_dir_all(git.join("refs/heads")).unwrap();
    fs::create_dir(git.join("refs/heads")).unwrap();
}

fn backed_up() -> (TempVault, Kasten, Remote) {
    let (t, k, remote) = with_backup();
    k.commit_external().unwrap();
    commit_page(&k, "Before", 1);
    back_up(&k, 0);
    (t, k, remote)
}

fn reopened(root: &Path, remote: &Remote) -> Kasten {
    let k = Kasten::open(root).unwrap();
    k.confirm_remote(Some(&remote.url()));
    k
}

#[test]
fn a_new_history_goes_on_with_the_backup_it_had() {
    for logs in [true, false] {
        let (t, k, remote) = backed_up();
        let root = t.vault.root();
        let sent = remote.tip("main").unwrap();
        // Written after the last backup.
        commit_page(&k, "After", 2);
        drop(k);
        beyond_mending(root);
        if !logs {
            fs::remove_dir_all(root.join(".git/logs")).unwrap();
        }
        let k = reopened(root, &remote);
        k.start_history_again(NOW).unwrap().expect("set aside");
        assert_eq!(entries(&k), 1);
        back_up(&k, 1);
        let status = k.backup_status(NOW.millis + 60_000);
        assert!(!status.behind && status.last_error.is_none(), "{status:?}");
        // Nothing was forced: what the backup held is still in its line.
        let tip = remote.tip("main").unwrap();
        let repo = remote.repo();
        let id = |id: &str| git2::Oid::from_str(id).unwrap();
        assert!(repo.graph_descendant_of(id(&tip), id(&sent)).unwrap());
        assert!(remote.holds_file("main", "library/after.md"));
        // And the versions from before are here again.
        assert!(k.log(None, 100).unwrap().iter().any(|e| e.id == sent));
        whole(root);
        commit_page(&k, "Later", 3);
        back_up(&k, 2);
        drop(k);
        let k = reopened(root, &remote);
        commit_page(&k, "Later still", 4);
        back_up(&k, 3);
    }
}

#[test]
fn a_backup_this_computer_knows_nothing_of_any_more_is_left_as_it_is() {
    let (t, k, remote) = backed_up();
    let root = t.vault.root();
    let sent = remote.tip("main").unwrap();
    drop(k);
    beyond_mending(root);
    fs::remove_dir_all(root.join(".git/logs")).unwrap();
    fs::remove_file(root.join(".kasten/cache/backup.json")).unwrap();
    let k = reopened(root, &remote);
    k.start_history_again(NOW).unwrap();
    let done = k.back_up_now(NOW.millis + 60_000);
    let told = format!("{done:?}");
    assert!(told.contains("Set up a new backup"), "{told}");
    assert!(!told.contains("another computer"), "{told}");
    assert_eq!(remote.tip("main").unwrap(), sent);
}

#[test]
fn what_another_computer_sent_meanwhile_stays_through_either_way_back() {
    for again in [true, false] {
        let two = crate::backup_support::two_computers();
        let root = two.a.root().to_path_buf();
        commit_page(&two.b, "From b", 1);
        two.b.push(NOW.millis + 1).unwrap();
        commit_page(&two.a, "From a", 2);
        let url = two._remote.url();
        drop(two.a);
        beyond_mending(&root);
        let a = Kasten::open(&root).unwrap();
        a.confirm_remote(Some(&url));
        if again {
            a.start_history_again(NOW).unwrap();
        } else {
            a.history_from_remote(NOW).unwrap();
        }
        // Not taken for deleted here because this computer never had it.
        let _ = a.back_up_now(NOW.millis + 60_000);
        a.get_latest(Instant {
            millis: NOW.millis + 120_000,
        })
        .unwrap();
        for page in ["library/from-a.md", "library/from-b.md"] {
            assert!(root.join(page).is_file(), "{again}: {page}");
        }
        a.push(NOW.millis + 180_000).unwrap();
        assert!(two._remote.holds_file("main", "library/from-b.md"));
        assert!(two._remote.holds_file("main", "library/from-a.md"));
    }
}

#[test]
fn a_sound_history_is_never_set_aside() {
    let (_t, k) = with_page();
    assert!(k.start_history_again(NOW).is_err());
    let nowhere = HistorySource::File("/nowhere".into());
    assert!(k.history_from_backup(&nowhere, NOW).is_err());
}

#[test]
fn a_damaged_entry_hides_only_what_came_before_it() {
    for keep in [0, 60] {
        let (t, k) = with_page();
        let root = t.vault.root();
        for number in 2..6 {
            put(&k, "library/e1.md", &format!("{number}\n"));
        }
        let ids: Vec<String> = k
            .log(None, 100)
            .unwrap()
            .into_iter()
            .map(|e| e.id)
            .collect();
        drop(k);
        cut(root, "HEAD~3", keep);
        let k = Kasten::open(root).unwrap();
        let there = |path| -> Vec<String> {
            let log = k.log(path, 100).unwrap();
            log.into_iter().map(|e| e.id).collect()
        };
        assert_eq!(there(None), ids[..3], "{keep}");
        assert_eq!(there(Some("library/e1.md")), ids[..3], "{keep}");
        // The check says so, and new entries go on.
        let found = k.verify().unwrap().problems;
        assert!(
            found
                .iter()
                .any(|p| p.kind == "git" && p.detail.contains(&ids[3])),
            "{found:?}"
        );
        put(&k, "library/e2.md", "Two\n");
        assert_eq!(k.log(None, 100).unwrap().len(), 4);
    }
}
