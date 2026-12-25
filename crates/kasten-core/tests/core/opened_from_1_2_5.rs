//! A vault that version 1.2.5 made and used, opened by this version: nothing in
//! it is written, moved or lost by opening, closing and looking through it, and
//! what it holds can still be used, undone, brought back and answered.
//!
//! `fixtures/vault-1.2.5` is that vault with its history, its settings and its
//! trash. Git takes no `.git` inside a repository, so their folders are kept
//! as `dot-git`, `dot-kasten` and `dot-trash`.

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use common::NOW;
use kasten_core::history::Actor;
use kasten_core::{Kasten, ulid_at};
use serde_json::json;

/// A copy of the vault under the names it had on its own disk.
struct Old(PathBuf);

impl Drop for Old {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn old_vault() -> Old {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/vault-1.2.5");
    let dir = std::env::temp_dir().join(format!("kasten-125-{}", ulid_at(NOW.millis)));
    copy(&from, &dir);
    // Git keeps no empty folder, and a repository without this one is none.
    fs::create_dir_all(dir.join(".git/refs/heads")).unwrap();
    #[cfg(unix)]
    let dir = kasten_core::local_paths::resolve_root(&dir).unwrap();
    Old(dir)
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let name = entry.file_name().into_string().unwrap();
        let target = match name.strip_prefix("dot-") {
            Some(hidden) => to.join(format!(".{hidden}")),
            None => to.join(&name),
        };
        if entry.file_type().unwrap().is_dir() {
            copy(&entry.path(), &target);
        } else {
            fs::write(target, fs::read(entry.path()).unwrap()).unwrap();
        }
    }
}

/// Every file of the vault with its bytes, but for what each computer makes for itself.
fn files(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.strip_prefix(root).unwrap().to_string_lossy();
            let name = name.replace('\\', "/");
            if matches!(
                name.as_str(),
                ".git" | ".kasten/cache" | ".kasten/write.lock"
            ) {
                continue;
            }
            if path.is_dir() {
                walk(root, &path, out);
            } else {
                out.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, root, &mut out);
    out
}

/// The files that differ, so a failure names them and not their bytes.
fn differing(before: &BTreeMap<String, Vec<u8>>, after: &BTreeMap<String, Vec<u8>>) -> Vec<String> {
    let mut names: Vec<&String> = before.keys().chain(after.keys()).collect();
    names.sort();
    names.dedup();
    let differ = names
        .into_iter()
        .filter(|n| before.get(*n) != after.get(*n));
    differ.cloned().collect()
}

const RIDGE: &str = "projects/ridge-walk/pages/ridge.md";
const NONE: Vec<String> = Vec::new();

#[test]
fn opening_and_looking_through_it_writes_nothing() {
    let old = old_vault();
    let before = files(&old.0);
    for _ in 0..2 {
        let k = Kasten::open(&old.0).unwrap();
        let commits = k.log(None, 500).unwrap().len();
        k.verify().unwrap();
        for note in k.list().unwrap() {
            k.read(&note.path).unwrap();
            k.comments(&note.path).unwrap();
            k.log(Some(&note.path), 50).unwrap();
        }
        k.tag_schemas().unwrap();
        k.collections().unwrap();
        for board in k.boards().unwrap() {
            k.board(&board.path).unwrap();
        }
        for deck in k.decks().unwrap() {
            k.deck(&deck.path).unwrap();
        }
        k.diagrams().unwrap();
        k.smart_templates().unwrap();
        k.references().unwrap();
        k.project_summaries("2026-10-07").unwrap();
        k.proposals().unwrap();
        k.sessions(50).unwrap();
        k.list_trash().unwrap();
        assert_eq!(k.log(None, 500).unwrap().len(), commits);
    }
    assert_eq!(differing(&before, &files(&old.0)), NONE);
}

#[test]
fn everything_it_knew_is_there() {
    let old = old_vault();
    let k = Kasten::open(&old.0).unwrap();
    // 29 pages and 8 templates.
    assert_eq!(k.list().unwrap().len(), 37);
    assert_eq!(k.log(None, 500).unwrap().len(), 55);
    assert_eq!(k.sessions(50).unwrap().len(), 3);

    let proposals = k.proposals().unwrap();
    assert_eq!(proposals.len(), 3);
    assert!(proposals.iter().all(|p| p.client == "codex"));

    let trash: Vec<_> = k
        .list_trash()
        .unwrap()
        .into_iter()
        .map(|t| (t.title, t.inside))
        .collect();
    assert_eq!(
        trash,
        [
            ("Trashed parent".to_owned(), 1),
            ("Goes to the trash".to_owned(), 0)
        ]
    );

    let comments = k.comments(RIDGE).unwrap();
    assert_eq!(comments[0].text, "Is it really the car park?");
    assert!(comments[0].resolved.is_none());
    let answered = k
        .comments("projects/ridge-walk/pages/north-side.md")
        .unwrap();
    assert!(answered[0].resolved.is_some());

    let schemas = k.tag_schemas().unwrap();
    let specimen = schemas.iter().find(|s| s.name == "specimen").unwrap();
    assert_eq!(specimen.properties.len(), 8);
    assert_eq!(specimen.views.len(), 3);

    let names: Vec<_> = k
        .collections()
        .unwrap()
        .into_iter()
        .map(|c| c.name)
        .collect();
    assert_eq!(names, ["Found lately", "Open samples"]);
    assert_eq!(k.boards().unwrap().len(), 2);
    assert_eq!(k.decks().unwrap().len(), 3);
    assert_eq!(k.diagrams().unwrap().len(), 2);
    assert_eq!(
        k.smart_templates()
            .unwrap()
            .iter()
            .filter(|t| t.slug == "counter")
            .count(),
        1
    );
    assert!(
        !k.highlights("sources/zettelkasten-primer.pdf")
            .unwrap()
            .is_empty()
    );
    assert!(k.references().unwrap().contains("vale2025"));

    let projects = k.project_summaries("2026-10-07").unwrap();
    let projects = serde_json::to_value(projects).unwrap();
    let walk = projects
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["title"] == "Ridge walk")
        .unwrap();
    assert_eq!(
        (&walk["status"], &walk["health"]),
        (&json!("Paused"), &json!("At risk"))
    );

    // The settings a person wrote by hand, their own among them.
    let config = fs::read_to_string(old.0.join(".kasten/config.yaml")).unwrap();
    assert!(config.contains("# my own remark") && config.contains("my_key: [kept, as, written]"));
    assert_eq!(k.config().name, "Field notes");
}

#[test]
fn a_change_touches_its_own_file_and_undo_gives_the_old_bytes_back() {
    let old = old_vault();
    let k = Kasten::open(&old.0).unwrap();
    let me = Actor::Human;
    let before = files(&old.0);

    let tricky = [
        "library/odd-line-ends.md",
        "library/unknown-keys.md",
        "library/plain-file.md",
    ];
    for path in tricky {
        k.set_tags(&me, path, &["seen".to_owned()], &[], NOW)
            .unwrap();
        assert_eq!(differing(&before, &files(&old.0)), [path]);
        let last = k.log(None, 1).unwrap().remove(0).id;
        assert!(k.undo_commit(&last, NOW).unwrap().conflict.is_none());
        assert_eq!(differing(&before, &files(&old.0)), NONE);
    }

    // Keys nobody here knows, a comment and the order survive a change beside them.
    k.set_tags(&me, tricky[1], &["seen".to_owned()], &[], NOW)
        .unwrap();
    let text = fs::read_to_string(old.0.join(tricky[1])).unwrap();
    for kept in [
        "# kept by hand\n",
        "cssclass: wide\n",
        "  deep: {a: 1, b: [x, y]}\n",
        "  odd key: keep me\n",
    ] {
        assert!(text.contains(kept), "{kept:?} is gone");
    }
    let windows = fs::read_to_string(old.0.join(tricky[0])).unwrap();
    assert!(
        !windows.replace("\r\n", "").contains('\n'),
        "a line lost its Windows end"
    );
}

#[test]
fn its_trash_its_proposals_and_its_sessions_still_answer() {
    let old = old_vault();
    let k = Kasten::open(&old.0).unwrap();

    let gone = k.list_trash().unwrap().remove(0);
    k.restore_trashed(&Actor::Human, &gone.trashed).unwrap();
    assert!(k.read("library/trashed-parent.md").is_ok());
    assert!(k.read("library/trashed-child.md").is_ok());

    let append = k
        .proposals()
        .unwrap()
        .into_iter()
        .find(|p| p.diff.contains("More sun."))
        .unwrap();
    k.accept_proposal(&append.id, "Ana", NOW).unwrap();
    let south = k.read("projects/ridge-walk/pages/south-side.md").unwrap();
    assert!(south.text.contains("More sun."));
    assert_eq!(k.proposals().unwrap().len(), 2);

    // The agent's second visit: one page in the Skills project.
    let page = "projects/skills/pages/plain-words.md";
    let visit = k.log(Some(page), 1).unwrap().remove(0).session.unwrap();
    assert!(k.undo_session(&visit, NOW).unwrap().conflict.is_none());
    assert!(k.read(page).is_err());
}

#[test]
fn a_copy_that_arrives_without_gits_list_of_files_records_only_what_changed() {
    let old = old_vault();
    assert!(!old.0.join(".git/index").exists());
    let k = Kasten::open(&old.0).unwrap();
    k.set_tags(&Actor::Human, RIDGE, &["seen".to_owned()], &[], NOW)
        .unwrap();
    let last = k.log(None, 1).unwrap().remove(0).id;
    let changed: Vec<_> = k
        .commit_changes(&last)
        .unwrap()
        .into_iter()
        .map(|file| file.path)
        .collect();
    assert_eq!(changed, [RIDGE]);
}
