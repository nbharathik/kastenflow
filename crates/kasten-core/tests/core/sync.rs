//! One sync with the backup: what each computer wrote and what the phone
//! captured meet, a push somebody was quicker than is made again, power lost
//! between two steps costs nothing, and nothing is ever forced.

use crate::backup_support::{
    Two, commit_page, head_of, two_computers, two_computers_with, with_backup,
};
use crate::common::NOW;

use std::fs;
use std::path::Path;

use kasten_core::backup::{BackupConfig, GetLatest, Held, SyncAnswer, Synced};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Saved, frontmatter};

const NOTE: &str = "library/zettelkasten-method.md";

fn at(seconds: u64) -> Instant {
    Instant {
        millis: NOW.millis + seconds * 1000,
    }
}

fn synced(k: &Kasten, seconds: u64) -> Synced {
    match k.sync(at(seconds), false, false).unwrap() {
        SyncAnswer::Synced(done) => done,
        other => panic!("not synced: {other:?}"),
    }
}

fn body(k: &Kasten, path: &str) -> String {
    frontmatter::split(&k.read(path).unwrap().text)
        .body
        .to_owned()
}

fn write(k: &Kasten, path: &str, body: &str, seconds: u64) {
    let note = k.read(path).unwrap();
    k.save_body(&Actor::Human, path, body, &note.hash, at(seconds))
        .unwrap();
}

/// The branch the vault is on, which is the backup's too.
fn branch(k: &Kasten) -> String {
    let repo = git2::Repository::open(k.root()).unwrap();
    let head = repo.head().unwrap();
    head.shorthand().unwrap().to_owned()
}

/// A commit on the backup itself, as the phone makes one through GitHub.
pub fn phone_adds(two: &Two, name: &str, text: &str) {
    let repo = two._remote.repo();
    let name_of = format!("refs/heads/{}", branch(&two.a));
    let tip = repo
        .find_commit(repo.refname_to_id(&name_of).unwrap())
        .unwrap();
    let mut index = git2::Index::new().unwrap();
    index.read_tree(&tip.tree().unwrap()).unwrap();
    let id = repo.blob(text.as_bytes()).unwrap();
    index
        .add(&git2::IndexEntry {
            ctime: git2::IndexTime::new(0, 0),
            mtime: git2::IndexTime::new(0, 0),
            dev: 0,
            ino: 0,
            mode: 0o100644,
            uid: 0,
            gid: 0,
            file_size: 0,
            id,
            flags: 0,
            flags_extended: 0,
            path: format!("inbox/web/{name}").into_bytes(),
        })
        .unwrap();
    let tree = repo.find_tree(index.write_tree_to(&repo).unwrap()).unwrap();
    let sig = git2::Signature::now("Phone", "phone@example.com").unwrap();
    repo.commit(
        Some(&name_of),
        &sig,
        &sig,
        "Add a note from the web",
        &tree,
        &[&tip],
    )
    .unwrap();
}

const ID: &str = "01K6Z3M0V7Q2N5W8R4T6Y9XBCD";

fn capture(id: &str, journal: Option<&str>, text: &str) -> (String, String) {
    let day = journal.map_or(String::new(), |day| format!("journal: {day}\n"));
    (
        format!("2026-10-07-184233-{id}.md"),
        format!(
            "---\nid: {id}\ntitle: From the phone\ntype: card\ncreated: 2026-10-07T18:42:33+02:00\nupdated: 2026-10-07T18:42:33+02:00\ncapture: web\n{day}---\n{text}\n"
        ),
    )
}

#[test]
fn both_computers_get_what_the_other_wrote() {
    let two = two_computers();
    commit_page(&two.a, "Written at the desk", 1);
    commit_page(&two.b, "Written on the laptop", 2);
    assert!(synced(&two.a, 10).sent >= 1);
    let laptop = synced(&two.b, 20);
    assert!(laptop.brought >= 1 && laptop.sent >= 1, "{laptop:?}");
    assert!(laptop.copies.is_empty());
    assert!(synced(&two.a, 30).brought >= 1);
    assert_eq!(head_of(&two.a), head_of(&two.b));
    for k in [&two.a, &two.b] {
        assert!(!k.search("desk", 10).unwrap().is_empty());
        assert!(!k.search("laptop", 10).unwrap().is_empty());
        let status = k.backup_status(at(31).millis);
        assert!(!status.waiting && !status.behind && !status.offline);
    }
    // Nothing new: nothing is made, no empty entry either.
    let before = head_of(&two.a);
    assert_eq!(synced(&two.a, 40), Synced::default());
    assert_eq!(head_of(&two.a), before);
}

#[test]
fn a_refused_push_wants_a_sync_which_joins_and_sends() {
    let two = two_computers();
    synced(&two.a, 1);
    commit_page(&two.b, "Quicker on the laptop", 2);
    synced(&two.b, 3);
    commit_page(&two.a, "Written at the desk", 4);
    assert!(matches!(two.a.push_if_due(at(5).millis), Some(Err(_))));
    assert!(two.a.backup_status(at(5).millis).behind);
    assert!(
        two.a.fetch_due(at(6).millis),
        "at once, not in five minutes"
    );
    let done = synced(&two.a, 6);
    assert!(done.brought >= 1 && done.sent >= 1, "{done:?}");
    assert!(!two.a.backup_status(at(7).millis).behind);
    assert_eq!(two._remote.tip(&branch(&two.a)), Some(head_of(&two.a)));
}

#[test]
fn the_same_lines_keep_the_other_version_beside_ours() {
    let two = two_computers();
    write(&two.a, NOTE, "Written at the desk.\n", 1);
    write(&two.b, NOTE, "Written on the laptop.\n", 2);
    synced(&two.b, 3);
    let done = synced(&two.a, 4);
    assert_eq!(done.copies.len(), 1);
    assert_eq!(body(&two.a, NOTE), "Written at the desk.\n");
    assert_eq!(body(&two.a, &done.copies[0]), "Written on the laptop.\n");
    // The other computer sees both too, and nothing more is made of it.
    assert!(synced(&two.b, 5).copies.is_empty());
    assert_eq!(body(&two.b, &done.copies[0]), "Written on the laptop.\n");
    assert_eq!(head_of(&two.a), head_of(&two.b));
}

/// Typing the app did not know of when the sync began (a key pressed while it
/// ran): saved on the version it was typed on, it is joined or kept beside.
#[test]
fn words_typed_while_it_ran_are_kept_by_the_save_after_it() {
    for (theirs, typed, copies) in [
        (
            "One, laptop\n\nTwo\n\nThree\n",
            "One\n\nTwo\n\nThree, desk\n",
            false,
        ),
        (
            "One, laptop\n\nTwo\n\nThree\n",
            "One, desk\n\nTwo\n\nThree\n",
            true,
        ),
    ] {
        let two = two_computers();
        write(&two.a, NOTE, "One\n\nTwo\n\nThree\n", 1);
        synced(&two.a, 2);
        synced(&two.b, 3);
        let base = two.a.read(NOTE).unwrap().hash;
        write(&two.b, NOTE, theirs, 4);
        synced(&two.b, 5);
        assert!(synced(&two.a, 6).copies.is_empty());
        let saved = two
            .a
            .save_body(&Actor::Human, NOTE, typed, &base, at(7))
            .unwrap();
        match saved {
            Saved::Conflict { copy, .. } if copies => {
                assert_eq!(body(&two.a, &copy), typed);
                assert_eq!(body(&two.a, NOTE), theirs);
            }
            Saved::Merged { .. } if !copies => {
                assert_eq!(body(&two.a, NOTE), "One, laptop\n\nTwo\n\nThree, desk\n");
            }
            other => panic!("{other:?}"),
        }
    }
}

#[test]
fn unsaved_edits_and_the_settings_hold_it_back() {
    let two = two_computers();
    commit_page(&two.b, "Written on the laptop", 1);
    two.b.push(at(1).millis).unwrap();
    let before = head_of(&two.a);
    assert_eq!(
        two.a.sync(at(2), true, true).unwrap(),
        SyncAnswer::Held {
            why: Held::UnsavedEdits
        }
    );
    assert_eq!(head_of(&two.a), before);

    for (mode, answer) in [
        (GetLatest::Ask, SyncAnswer::Available),
        (GetLatest::Manual, SyncAnswer::Held { why: Held::Manual }),
    ] {
        let two = two_computers_with(move |config| {
            config.backup = Some(BackupConfig {
                get_latest: Some(mode),
                ..BackupConfig::default()
            });
        });
        commit_page(&two.b, "Written on the laptop", 1);
        two.b.push(at(1).millis).unwrap();
        let before = head_of(&two.a);
        assert_eq!(two.a.sync(at(2), false, false).unwrap(), answer);
        assert_eq!(head_of(&two.a), before);
        // Asked for, it is done.
        assert!(matches!(
            two.a.sync(at(3), false, true).unwrap(),
            SyncAnswer::Synced(done) if done.brought >= 1
        ));
    }
}

#[test]
fn a_backup_that_cannot_be_reached_changes_nothing_here() {
    let (_t, k, remote) = with_backup();
    k.commit_external().unwrap();
    let before = head_of(&k);
    fs::rename(&remote.0, remote.0.with_extension("away")).unwrap();
    assert!(k.sync(at(1), false, false).is_err());
    assert_eq!(head_of(&k), before);
    assert!(k.backup_status(at(2).millis).waiting);
    fs::rename(remote.0.with_extension("away"), &remote.0).unwrap();
    assert!(synced(&k, 3).sent >= 1);
}

#[test]
fn power_lost_between_the_files_and_the_branch_is_made_good() {
    let two = two_computers();
    commit_page(&two.b, "Written on the laptop", 1);
    synced(&two.b, 2);
    commit_page(&two.a, "Written at the desk", 3);
    two.a.stop_get_latest_before_the_branch_moves();
    assert!(two.a.sync(at(4), false, false).is_err());
    let root = two.a.root().to_owned();
    let Two { a, b, _remote, .. } = two;
    drop(a);
    let a = Kasten::open(&root).unwrap();
    a.confirm_remote(Some(&_remote.url()));
    synced(&a, 5);
    synced(&b, 6);
    assert_eq!(head_of(&a), head_of(&b));
    assert!(!a.search("laptop", 10).unwrap().is_empty());
    assert!(!a.search("desk", 10).unwrap().is_empty());
}

#[test]
fn what_the_phone_captured_comes_in_once_on_two_computers() {
    let two = two_computers();
    let (note, text) = capture(ID, None, "Ask at the harbour.");
    phone_adds(&two, &note, &text);
    let (line, words) = capture(
        "01K6Z3M0V7Q2N5W8R4T6Y9XBCE",
        Some("2026-10-07"),
        "The boat goes back at six.",
    );
    phone_adds(&two, &line, &words);
    commit_page(&two.a, "Written at the desk", 1);

    let first = synced(&two.a, 2);
    assert_eq!((first.captured.notes, first.captured.lines), (1, 1));
    assert!(first.captured.commit.is_some());
    synced(&two.b, 3);
    synced(&two.a, 4);
    synced(&two.b, 5);
    for k in [&two.a, &two.b] {
        let day = body(k, "journal/2026/2026-10-07.md");
        assert_eq!(
            day.matches("The boat goes back at six.").count(),
            1,
            "{day}"
        );
        assert!(k.root().join("inbox/web").join(&note).is_file());
        assert!(!k.root().join("inbox/web").join(&line).exists());
    }
    assert_eq!(head_of(&two.a), head_of(&two.b));
}

#[test]
fn captured_lines_taken_back_stay_back_on_both_computers() {
    let two = two_computers();
    let (line, words) = capture(ID, Some("2026-10-07"), "The boat goes back at six.");
    phone_adds(&two, &line, &words);
    let commit = synced(&two.a, 2).captured.commit.unwrap();
    assert!(
        two.a
            .undo_commit(&commit, at(3))
            .unwrap()
            .conflict
            .is_none()
    );
    for seconds in 4..7 {
        synced(&two.a, seconds * 10);
        synced(&two.b, seconds * 10 + 5);
    }
    assert_eq!(head_of(&two.a), head_of(&two.b));
    for k in [&two.a, &two.b] {
        // The capture is in the inbox again, and its day's page has no such line.
        assert!(k.root().join("inbox/web").join(&line).is_file());
        let day = std::fs::read_to_string(k.root().join("journal/2026/2026-10-07.md"));
        assert!(!day.is_ok_and(|text| text.contains("The boat goes back")));
    }
}

#[test]
fn both_computers_taking_the_same_line_in_keep_it_once() {
    let two = two_computers();
    let (line, words) = capture(ID, Some("2026-10-07"), "The boat goes back at six.");
    phone_adds(&two, &line, &words);
    // Both have it and took it in before either sent anything.
    for (k, seconds) in [(&two.a, 1), (&two.b, 2)] {
        k.get_latest(at(seconds)).unwrap();
        assert_eq!(k.take_in_captures(at(seconds + 2)).unwrap().lines, 1);
    }
    for seconds in 5..8 {
        synced(&two.a, seconds * 10);
        synced(&two.b, seconds * 10 + 5);
    }
    assert_eq!(head_of(&two.a), head_of(&two.b));
    let day = body(&two.a, "journal/2026/2026-10-07.md");
    assert_eq!(
        day.matches("The boat goes back at six.").count(),
        1,
        "{day}"
    );
    let copies = fs::read_dir(two.a.root().join("journal/2026"))
        .unwrap()
        .filter(|e| {
            let name = e.as_ref().unwrap().file_name();
            Path::new(&name)
                .to_string_lossy()
                .contains("other computer")
        })
        .count();
    assert_eq!(copies, 0, "no copy of the day");
}

#[test]
fn a_page_that_was_left_goes_soon_but_not_more_than_every_half_minute() {
    let (_t, k, _remote) = with_backup();
    let mut config = k.config();
    config.git.push_delay_seconds = 3600;
    k.set_config(config).unwrap();
    synced(&k, 1);
    write(&k, NOTE, "Typed, then left.\n", 2);
    k.sync_soon(at(5).millis).unwrap();
    assert!(
        k.push_if_due(at(6).millis).is_none(),
        "a pause since the last"
    );
    assert!(matches!(k.push_if_due(at(31).millis), Some(Ok(()))));
    write(&k, NOTE, "Typed again.\n", 100);
    k.sync_soon(at(101).millis).unwrap();
    assert!(matches!(k.push_if_due(at(101).millis), Some(Ok(()))));
}

#[test]
fn a_page_both_changed_is_settled_once_for_both_computers() {
    use kasten_core::clashes::ClashSide;
    let two = two_computers();
    write(&two.a, NOTE, "Written at the desk.\n", 1);
    write(&two.b, NOTE, "Written on the laptop.\n", 2);
    synced(&two.b, 3);
    let copy = synced(&two.a, 4).copies.remove(0);
    synced(&two.b, 5);
    // Either computer shows it; the laptop settles it.
    assert_eq!(two.a.clashes().unwrap().len(), 1);
    assert_eq!(two.b.clashes().unwrap().len(), 1);
    let clash = two.b.clash(&copy).unwrap();
    let asked = clash.parts.len();
    assert_eq!(asked, 1, "only the text differs: {:?}", clash.parts);
    two.b
        .settle_clash(
            &Actor::Human,
            &copy,
            &clash.mine_hash,
            &clash.theirs_hash,
            &[ClashSide::Both],
            at(6),
        )
        .unwrap();
    synced(&two.b, 7);
    let desk = synced(&two.a, 8);
    assert!(desk.copies.is_empty());
    for k in [&two.a, &two.b] {
        assert_eq!(
            body(k, NOTE),
            "Written at the desk.\nWritten on the laptop.\n"
        );
        assert!(k.clashes().unwrap().is_empty());
        assert!(!k.root().join(&copy).exists());
    }
}
