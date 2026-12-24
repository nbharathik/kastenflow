//! The index holds only what the notes say. Whatever happens to its file, the
//! vault opens, everything in it is found, and no program takes the file away
//! from another that has it open.

use crate::common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Barrier;
use std::time::Duration;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;
use rusqlite::Connection;

fn index_file(t: &TempVault) -> PathBuf {
    t.vault.root().join(".kasten/cache/index.sqlite")
}

/// How many notes, words, links and to-dos a person is shown.
fn seen(k: &Kasten) -> [usize; 4] {
    [
        k.list().unwrap().len(),
        k.search("zettelkasten", 50).unwrap().len(),
        k.backlinks("projects/photo-organiser/cards/duplicate-score-for-photos.md")
            .unwrap()
            .len(),
        k.tasks().unwrap().len(),
    ]
}

/// A vault that was open before and is closed now, and what was seen in it.
fn closed() -> (TempVault, [usize; 4]) {
    let t = dev_vault();
    let before = seen(&Kasten::open(t.vault.root()).unwrap());
    assert!(before.iter().all(|&n| n > 0), "{before:?}");
    (t, before)
}

/// Whether a note written now is found, and the file is sound.
fn goes_on_working(t: &TempVault, k: &Kasten) {
    k.capture(&Actor::Human, "Written afterwards", &[], NOW)
        .unwrap();
    assert_eq!(k.search("\"Written afterwards\"", 5).unwrap().len(), 1);
    let found: String = Connection::open(index_file(t))
        .unwrap()
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .unwrap();
    assert_eq!(found, "ok");
}

/// Overwrites the first page of `table` and of each of its indexes.
fn damage(file: &Path, table: &str) {
    let conn = Connection::open(file).unwrap();
    let size: u32 = conn
        .query_row("PRAGMA page_size", [], |r| r.get(0))
        .unwrap();
    let pages: Vec<u32> = conn
        .prepare("SELECT rootpage FROM sqlite_schema WHERE tbl_name = ?1 AND rootpage > 1")
        .unwrap()
        .query_map([table], |r| r.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    drop(conn);
    assert!(!pages.is_empty(), "{table}");
    let mut bytes = fs::read(file).unwrap();
    for page in pages {
        let from = ((page - 1) * size) as usize;
        bytes[from..from + size as usize].fill(0xa5);
    }
    fs::write(file, bytes).unwrap();
}

/// Something that happens to a file: its bytes, changed.
type Harm = fn(&mut Vec<u8>);

#[test]
fn a_vault_opens_whatever_happened_to_its_index() {
    let ways: [(&str, Harm); 4] = [
        ("not an index at all", |bytes| bytes.fill(b'x')),
        ("cut off half-way", |bytes| bytes.truncate(bytes.len() / 2)),
        ("overwritten in the middle", |bytes| {
            let size = bytes.len();
            bytes[size / 4..size * 3 / 4].fill(0xa5);
        }),
        ("empty", Vec::clear),
    ];
    for (way, change) in ways {
        let (t, before) = closed();
        let mut bytes = fs::read(index_file(&t)).unwrap();
        change(&mut bytes);
        fs::write(index_file(&t), bytes).unwrap();

        let k = Kasten::open(t.vault.root()).unwrap_or_else(|err| panic!("{way}: {err}"));

        assert_eq!(seen(&k), before, "{way}");
        goes_on_working(&t, &k);
        let told = k.notices().pop();
        assert_eq!(told.is_some(), way != "empty", "{way}: {told:?}");
    }
}

/// Opening a vault reads the list of notes, not every page of the file: the
/// rest is met by whoever asks first.
#[test]
fn damage_met_while_a_vault_is_open_is_mended() {
    for table in ["notes", "links", "tasks", "fts_data"] {
        let (t, before) = closed();
        damage(&index_file(&t), table);

        let k = Kasten::open(t.vault.root()).unwrap_or_else(|err| panic!("{table}: {err}"));

        assert_eq!(seen(&k), before, "{table}");
        goes_on_working(&t, &k);
        let told = k.notices().pop().unwrap();
        assert!(told.contains("made again from your notes"), "{told}");
    }
}

/// A folder in the file's place stands for a disk that is full or that may
/// not be written: the index has to be somewhere else.
#[test]
fn a_vault_opens_when_the_index_cannot_be_kept_on_the_disk() {
    let (t, before) = closed();
    fs::remove_file(index_file(&t)).unwrap();
    fs::create_dir(index_file(&t)).unwrap();

    let k = Kasten::open(t.vault.root()).unwrap();

    assert_eq!(seen(&k), before);
    k.capture(&Actor::Human, "Written afterwards", &[], NOW)
        .unwrap();
    assert_eq!(k.search("\"Written afterwards\"", 5).unwrap().len(), 1);
    let told = k.notices().pop().unwrap();
    assert!(told.contains("kept in memory"), "{told}");
    // No other program can tell it of a note that program wrote.
    fs::write(t.vault.root().join("inbox/from-outside.md"), "Outside\n").unwrap();
    std::thread::sleep(Duration::from_millis(2_100));
    assert_eq!(k.list().unwrap().len(), before[0] + 2);
}

/// Another version of the app has its own tables in the file, and puts them
/// there when it opens the vault.
#[test]
fn another_version_at_work_on_the_index_does_not_stop_this_one() {
    let (t, before) = closed();
    let k = Kasten::open(t.vault.root()).unwrap();
    let other = Connection::open(index_file(&t)).unwrap();
    other
        .execute_batch(
            "BEGIN IMMEDIATE;
             DROP TABLE notes; DROP TABLE links; DROP TABLE tasks; DROP TABLE tags; DROP TABLE fts;
             CREATE TABLE notes (path TEXT, colour TEXT);
             UPDATE meta SET value = '99' WHERE key = 'schema';
             COMMIT;",
        )
        .unwrap();

    assert_eq!(seen(&k), before);
    k.capture(&Actor::Human, "Written afterwards", &[], NOW)
        .unwrap();
    assert_eq!(k.search("\"Written afterwards\"", 5).unwrap().len(), 1);
    let told = k.notices().pop().unwrap();
    assert!(told.contains("another version"), "{told}");
    let version: String = other
        .query_row("SELECT value FROM meta WHERE key = 'schema'", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(version, "99", "the file is left to the other");
}

/// The app and the MCP server share one index: neither may start it again
/// while the other has it open, or it never hears of the other's notes.
#[test]
fn programs_that_open_a_new_vault_together_share_one_index() {
    for round in 0..6 {
        let t = dev_vault();
        let start = Barrier::new(4);
        let open = || {
            start.wait();
            Kasten::open(t.vault.root()).unwrap_or_else(|err| panic!("round {round}: {err}"))
        };
        let programs: Vec<Kasten> = std::thread::scope(|scope| {
            let running: Vec<_> = (0..4).map(|_| scope.spawn(open)).collect();
            running.into_iter().map(|run| run.join().unwrap()).collect()
        });
        let new = programs[0]
            .capture(&Actor::Human, "Written by one", &[], NOW)
            .unwrap();
        for k in &programs {
            assert!(
                k.list().unwrap().iter().any(|n| n.path == new.meta.path),
                "round {round}: found by all"
            );
            assert!(k.notices().is_empty());
        }
    }
}
