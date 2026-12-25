//! History misses nothing: a file that cannot be read keeps no other out and
//! is named, a folder with a repository of its own goes in file by file, and
//! what changed while the app was closed or could not watch is found.

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
#[cfg(unix)]
use kasten_core::Instant;
use kasten_core::backup::BackUpNow;
use kasten_core::history::Actor;
use kasten_core::{Kasten, QUIET_MS, WhileAway};

const PAGE: &str = "library/zettelkasten-method.md";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

#[cfg(unix)]
fn later(minutes: u64) -> Instant {
    Instant {
        millis: NOW.millis + minutes * 60_000,
    }
}

/// The newest entry's message and the paths it holds.
fn newest(k: &Kasten) -> (String, Vec<String>) {
    let entry = k.log(None, 1).unwrap().remove(0);
    let files = k.commit_changes(&entry.id).unwrap();
    (entry.summary, files.into_iter().map(|f| f.path).collect())
}

#[cfg(unix)]
#[test]
fn a_file_that_cannot_be_read_is_left_out_named_and_tried_again() {
    let (_t, k) = open();
    let broken = k.root().join("library/away.md");
    std::os::unix::fs::symlink("/nowhere/at/all.md", &broken).unwrap();
    fs::write(k.root().join("library/here.md"), "Here\n").unwrap();
    k.outside_changes(&["library".to_owned()], NOW.millis);
    let tick = k.commit_tick(NOW.millis + QUIET_MS).unwrap();
    assert!(tick.external.is_some());
    let (said, paths) = newest(&k);
    assert_eq!(paths, ["library/here.md"]);
    assert!(!said.contains("away.md"), "{said}");

    let status = k.backup_status(NOW.millis);
    assert_eq!(status.left_out.len(), 1);
    assert_eq!(status.left_out[0].path, "library/away.md");
    assert!(status.left_out[0].why.contains("not there"));
    let report = k.verify().unwrap();
    assert!(
        report
            .problems
            .iter()
            .any(|p| p.kind == "left-out" && p.path.as_deref() == Some("library/away.md"))
    );

    // It can be read again: the next try takes it in by itself.
    assert_eq!(k.commit_tick(later(5).millis).unwrap().external, None);
    fs::remove_file(&broken).unwrap();
    fs::write(&broken, "Back\n").unwrap();
    assert!(k.commit_tick(later(16).millis).unwrap().external.is_some());
    assert_eq!(newest(&k).1, ["library/away.md"]);
    assert!(k.backup_status(NOW.millis).left_out.is_empty());
}

#[test]
fn a_folder_closed_to_this_account_is_not_taken_for_deleted() {
    let (_t, k) = open();
    let closed = k.root().join("library/closed");
    fs::create_dir(&closed).unwrap();
    fs::write(closed.join("inside.md"), "Inside\n").unwrap();
    k.commit_external().unwrap().unwrap();
    if !common::close_folder(&closed) {
        return;
    }
    fs::write(k.root().join("library/here.md"), "Here\n").unwrap();
    k.commit_external().unwrap().unwrap();
    assert_eq!(newest(&k).1, ["library/here.md"]);
    common::open_folder(&closed);
    assert_eq!(k.commit_external().unwrap(), None);
}

#[test]
fn a_folder_with_a_repository_of_its_own_goes_in_file_by_file() {
    let (_t, k) = open();
    let theirs = k.root().join("projects/cloned");
    let repo = git2::Repository::init(&theirs).unwrap();
    fs::write(theirs.join("notes.md"), "One\n").unwrap();
    let mut index = repo.index().unwrap();
    index.add_path(std::path::Path::new("notes.md")).unwrap();
    index.write().unwrap();
    let tree = repo.find_tree(index.write_tree().unwrap()).unwrap();
    let who = git2::Signature::now("Ada", "ada@example.com").unwrap();
    repo.commit(Some("HEAD"), &who, &who, "theirs", &tree, &[])
        .unwrap();

    k.commit_external().unwrap().expect("a commit");
    assert_eq!(newest(&k).1, ["projects/cloned/notes.md"]);
    fs::write(theirs.join("notes.md"), "Two\n").unwrap();
    fs::write(theirs.join("more.md"), "More\n").unwrap();
    k.commit_external().unwrap().expect("a commit");
    assert_eq!(
        newest(&k).1,
        ["projects/cloned/more.md", "projects/cloned/notes.md"]
    );
    assert_eq!(k.commit_external().unwrap(), None);
    // Its own history is as it was.
    assert_eq!(
        repo.head().unwrap().peel_to_commit().unwrap().message(),
        Ok("theirs")
    );
}

#[test]
fn what_changed_while_the_app_was_closed_is_one_entry_that_can_be_undone() {
    let (t, k) = open();
    assert_eq!(k.take_in_while_away(NOW).unwrap(), None);
    let before = fs::read_to_string(k.root().join(PAGE)).unwrap();
    drop(k);
    fs::write(t.vault.root().join(PAGE), "Written elsewhere\n").unwrap();
    fs::write(t.vault.root().join("library/new.md"), "New\n").unwrap();

    let k = Kasten::open(t.vault.root()).unwrap();
    let WhileAway { commit, files } = k.take_in_while_away(NOW).unwrap().expect("told");
    assert_eq!(files, 2);
    assert_eq!(k.while_away().unwrap().commit, commit);
    assert_eq!(k.activity(NOW.millis).away.unwrap().files, 2);
    let (said, paths) = newest(&k);
    assert!(said.starts_with("external: "), "{said}");
    assert_eq!(paths.len(), 2);
    let undone = k.undo_commit(&commit, NOW).unwrap();
    assert!(undone.conflict.is_none());
    assert_eq!(fs::read_to_string(k.root().join(PAGE)).unwrap(), before);
    assert!(!k.root().join("library/new.md").exists());
}

#[test]
fn a_program_that_never_stops_writing_keeps_no_change_out_of_history() {
    let (_t, k) = open();
    k.take_in_while_away(NOW).unwrap();
    fs::write(k.root().join("library/new.md"), "New\n").unwrap();
    k.outside_changes(&["library/new.md".into()], NOW.millis);
    let mut now = NOW.millis;
    let made = (0..40).find_map(|n| {
        now += QUIET_MS / 3;
        fs::write(k.root().join("library/log.md"), format!("Line {n}\n")).unwrap();
        k.outside_changes(&["library/log.md".into()], now);
        k.commit_tick(now).unwrap().external
    });
    assert!(made.is_some(), "nothing in {} s", (now - NOW.millis) / 1000);
    assert_eq!(newest(&k).1, ["library/log.md", "library/new.md"]);

    // What went in before a person's change does not hurry the next ones.
    fs::write(k.root().join("library/log.md"), "One more\n").unwrap();
    k.outside_changes(&["library/log.md".into()], now);
    let at = kasten_core::Instant { millis: now };
    k.set_tags(&Actor::Human, PAGE, &["kept".into()], &[], at)
        .unwrap();
    now += 60 * 60_000;
    k.outside_changes(&["library/log.md".into()], now);
    assert_eq!(k.commit_tick(now).unwrap().external, None);
}

#[test]
fn what_was_typed_before_a_crash_is_not_told_as_a_change_from_outside() {
    let (t, k) = open();
    let note = k.read(PAGE).unwrap();
    k.save_body(&Actor::Human, PAGE, "Typed.\n", &note.hash, NOW)
        .unwrap();
    // The program ends before the entry is made.
    drop(k);
    fs::write(t.vault.root().join("library/new.md"), "New\n").unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    let away = k.take_in_while_away(NOW).unwrap().expect("the other file");
    assert_eq!(away.files, 1);
    let log = k.log(None, 2).unwrap();
    assert!(log[0].summary.starts_with("external: library/new.md"));
    assert!(log[1].summary.starts_with("edit: "), "{}", log[1].summary);
    // Only once.
    drop(k);
    let k = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(k.take_in_while_away(NOW).unwrap(), None);
}

#[test]
fn without_a_watcher_changes_are_found_by_looking() {
    let (_t, k) = open();
    assert!(k.health(NOW.millis).watching);
    k.set_watching(false);
    assert!(!k.health(NOW.millis).watching);
    assert!(!k.look_outside(NOW.millis).unwrap(), "the first remembers");
    let revision = k.revision();
    assert!(!k.look_outside(NOW.millis).unwrap());
    assert_eq!(
        k.revision(),
        revision,
        "nothing is told when nothing changed"
    );

    fs::write(k.root().join("library/new.md"), "Unseen words\n").unwrap();
    fs::create_dir_all(k.root().join("assets")).unwrap();
    fs::write(k.root().join("assets/data.csv"), "a,b\n").unwrap();
    assert!(k.look_outside(NOW.millis).unwrap());
    assert_eq!(k.search("unseen", 5).unwrap().len(), 1);
    assert!(
        k.commit_tick(NOW.millis + QUIET_MS)
            .unwrap()
            .external
            .is_some()
    );
    assert_eq!(newest(&k).1, ["assets/data.csv", "library/new.md"]);
}

#[test]
fn back_up_now_says_when_the_newest_changes_could_not_go_into_history() {
    let (_t, k) = open();
    // Beside the vault, by the name a person would write: the vault's own may
    // start with the marks Windows also puts before a network share.
    let name = k.root().file_name().unwrap();
    let remote = std::env::temp_dir().join(name).with_extension("remote");
    git2::Repository::init_bare(&remote).unwrap();
    let url = remote.display().to_string();
    k.update_config(|config| {
        config.git.remote = Some(url.clone());
        Ok(())
    })
    .unwrap();
    k.confirm_remote(Some(&url));
    assert!(matches!(k.back_up_now(NOW.millis), BackUpNow::Done { .. }));
    assert_eq!(k.back_up_now(NOW.millis), BackUpNow::NothingToDo);

    fs::write(k.root().join("library/new.md"), "New\n").unwrap();
    // Nothing can be written into the history.
    let objects = k.root().join(".git/objects");
    let kept = k.root().join(".git/objects-kept");
    fs::rename(&objects, &kept).unwrap();
    fs::write(&objects, "").unwrap();
    let answer = k.back_up_now(NOW.millis);
    assert!(!answer.is_ok(), "{answer:?}");
    fs::remove_file(&objects).unwrap();
    fs::rename(&kept, &objects).unwrap();
    assert!(k.back_up_now(NOW.millis).is_ok());
    fs::remove_dir_all(remote).unwrap();
}

#[test]
fn undoing_a_change_never_takes_away_what_another_program_wrote_just_before() {
    let (_t, k) = open();
    let new = "library/from-outside.md";
    let (old, text) = (
        PAGE,
        "---\ntitle: From outside\ntags: [idea]\n---\nMy own words.\n",
    );
    let before = fs::read_to_string(k.root().join(old)).unwrap();
    let edited = format!("{before}\nA line written in another editor.\n");
    fs::write(k.root().join(new), text).unwrap();
    fs::write(k.root().join(old), &edited).unwrap();
    k.outside_changes(&[new.to_owned(), old.to_owned()], NOW.millis);

    // At once, long before the quiet spell of the outside change is over.
    let paths = [new.to_owned(), old.to_owned()];
    k.add_tag_to_many(&Actor::Human, &paths, "idea-two", NOW)
        .unwrap();
    let entry = k.log(None, 1).unwrap().remove(0);
    assert!(!entry.summary.starts_with("external"), "{}", entry.summary);
    let undone = k.undo_commit(&entry.id, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{:?}", undone.conflict);
    assert_eq!(fs::read_to_string(k.root().join(new)).unwrap(), text);
    assert_eq!(fs::read_to_string(k.root().join(old)).unwrap(), edited);

    // Nobody is told of changes: they are looked for before a change is made.
    k.set_watching(false);
    let quiet = "library/unseen.md";
    fs::write(k.root().join(quiet), text).unwrap();
    k.reindex().unwrap();
    k.add_tag_to_many(&Actor::Human, &[quiet.to_owned()], "idea-two", NOW)
        .unwrap();
    let entry = k.log(None, 1).unwrap().remove(0);
    k.undo_commit(&entry.id, NOW).unwrap();
    assert_eq!(fs::read_to_string(k.root().join(quiet)).unwrap(), text);
}

#[test]
fn typing_that_never_pauses_goes_into_history_after_a_while() {
    let (_t, k) = open();
    k.take_in_while_away(NOW).unwrap();
    let mut now = NOW.millis;
    let made = (0..40).find_map(|n| {
        now += QUIET_MS / 3;
        let page = k.read(PAGE).unwrap();
        let at = kasten_core::Instant { millis: now };
        k.save_body(&Actor::Human, PAGE, &format!("Word {n}\n"), &page.hash, at)
            .unwrap();
        k.commit_tick(now).unwrap().edits
    });
    assert!(made.is_some(), "nothing in {} s", (now - NOW.millis) / 1000);
    assert!(now - NOW.millis > 4 * 60_000, "and not at every word");
}
