//! Two computers and a phone, writing at random and syncing when they like:
//! once everybody has synced, all hold the same, and every line anybody wrote
//! and nobody took out again is in the notes and in the history.

use crate::backup_support::{head_of, two_computers};
use crate::common::NOW;
use crate::sync::phone_adds;

use std::collections::BTreeSet;
use std::path::Path;

use proptest::prelude::*;

use kasten_core::backup::SyncAnswer;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote, frontmatter};

const NOTE: &str = "library/zettelkasten-method.md";
const DAY: &str = "2026-10-07";

#[derive(Debug, Clone)]
enum Step {
    /// A computer writes a line somewhere in the shared page.
    Write {
        desk: bool,
        line: usize,
    },
    /// A computer writes at the end of the day's page.
    Journal {
        desk: bool,
    },
    /// The phone sends a note, or a line for the day.
    Phone {
        journal: bool,
    },
    Sync {
        desk: bool,
    },
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        3 => (any::<bool>(), 0..6usize).prop_map(|(desk, line)| Step::Write { desk, line }),
        2 => any::<bool>().prop_map(|desk| Step::Journal { desk }),
        2 => any::<bool>().prop_map(|journal| Step::Phone { journal }),
        2 => any::<bool>().prop_map(|desk| Step::Sync { desk }),
    ]
}

fn write(k: &Kasten, path: &str, now: Instant, change: impl FnOnce(&mut Vec<String>)) {
    let note = k.read(path).unwrap();
    let mut lines: Vec<String> = frontmatter::split(&note.text)
        .body
        .lines()
        .map(str::to_owned)
        .collect();
    change(&mut lines);
    let body = lines.join("\n") + "\n";
    k.save_body(&Actor::Human, path, &body, &note.hash, now)
        .unwrap();
}

/// Every text file of the vault but the trash and the app's own.
fn all_text(k: &Kasten) -> String {
    let mut out = String::new();
    let mut folders = vec![k.root().to_owned()];
    while let Some(folder) = folders.pop() {
        for entry in std::fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let hidden = path
                .file_name()
                .is_some_and(|name| name.to_string_lossy().starts_with('.'));
            if hidden {
                continue;
            }
            if path.is_dir() {
                folders.push(path);
            } else if path.extension().is_some_and(|e| e == "md") {
                out.push_str(&std::fs::read_to_string(path).unwrap());
            }
        }
    }
    out
}

/// Every version of every note that the history holds, as one text.
fn all_history(root: &Path) -> String {
    let repo = git2::Repository::open(root).unwrap();
    let mut walk = repo.revwalk().unwrap();
    walk.push_head().unwrap();
    let (mut seen, mut out) = (BTreeSet::new(), String::new());
    for id in walk {
        let tree = repo.find_commit(id.unwrap()).unwrap().tree().unwrap();
        tree.walk(git2::TreeWalkMode::PreOrder, |_, entry| {
            if entry.kind() == Some(git2::ObjectType::Blob)
                && entry.name().is_ok_and(|name| name.ends_with(".md"))
                && seen.insert(entry.id())
            {
                let blob = repo.find_blob(entry.id()).unwrap();
                out.push_str(&String::from_utf8_lossy(blob.content()));
            }
            git2::TreeWalkResult::Ok
        })
        .unwrap();
    }
    out
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(8))]

    #[test]
    fn nothing_anybody_wrote_is_missing(steps in prop::collection::vec(step(), 4..14)) {
        let two = two_computers();
        let mut seconds = 0;
        let mut now = || {
            seconds += 40;
            Instant { millis: NOW.millis + seconds * 1000 }
        };
        let base: String = (0..6).map(|n| format!("base line {n}\n")).collect();
        write(&two.a, NOTE, now(), |lines| *lines = base.lines().map(str::to_owned).collect());
        let sync = |k: &Kasten, now| {
            assert!(matches!(k.sync(now, false, false).unwrap(), SyncAnswer::Synced(_)));
        };
        sync(&two.a, now());
        sync(&two.b, now());

        let mut wrote = Vec::new();
        for (n, step) in steps.iter().enumerate() {
            let mark = format!("mark-{n}-end");
            let of = |desk: bool| if desk { &two.a } else { &two.b };
            match *step {
                Step::Write { desk, line } => {
                    write(of(desk), NOTE, now(), |lines| {
                        // Its own words, never over somebody else's.
                        let line = line.min(lines.len());
                        lines.insert(line, mark.clone());
                    });
                }
                Step::Journal { desk } => {
                    let day = NewNote {
                        kind: Kind::Journal,
                        title: DAY.into(),
                        date: DAY.into(),
                        project: None,
                        parent: None,
                        template: None,
                        icon: None,
                    };
                    let path = format!("journal/2026/{DAY}.md");
                    if !of(desk).root().join(&path).is_file() {
                        of(desk).create(&Actor::Human, &day, now()).unwrap();
                    }
                    write(of(desk), &path, now(), |lines| lines.push(mark.clone()));
                }
                Step::Phone { journal } => {
                    let id = format!("01K6Z3M0V7Q2N5W8R4T6Y9{n:04}");
                    let day = if journal { format!("journal: {DAY}\n") } else { String::new() };
                    phone_adds(
                        &two,
                        &format!("{DAY}-18{n:02}33-{id}.md"),
                        &format!("---\nid: {id}\ntitle: Phone\ntype: card\ncreated: {DAY}T18:{n:02}:33+02:00\nupdated: {DAY}T18:{n:02}:33+02:00\ncapture: web\n{day}---\n{mark}\n"),
                    );
                }
                Step::Sync { desk } => {
                    sync(of(desk), now());
                    continue;
                }
            }
            wrote.push(mark);
        }
        for _ in 0..3 {
            sync(&two.a, now());
            sync(&two.b, now());
        }
        prop_assert_eq!(head_of(&two.a), head_of(&two.b));
        for k in [&two.a, &two.b] {
            let (notes, history) = (all_text(k), all_history(k.root()));
            for mark in &wrote {
                prop_assert!(notes.contains(mark), "{mark} is not in the notes");
                prop_assert!(history.contains(mark), "{mark} is not in the history");
            }
        }
        // A day's line from the phone stands there once.
        if let Ok(day) = std::fs::read_to_string(two.a.root().join(format!("journal/2026/{DAY}.md"))) {
            for (n, step) in steps.iter().enumerate() {
                if matches!(step, Step::Phone { journal: true }) {
                    let mark = format!("mark-{n}-end");
                    prop_assert_eq!(day.matches(&mark).count(), 1, "{}", day);
                }
            }
        }
    }
}
