//! One project back to an earlier day: only its own files change, a page that
//! moved since is there once, and undo gives every byte back.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::thread::sleep;
use std::time::Duration;

use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote};

const PROJECT: &str = "photo-organiser";
const HOME: &str = "projects/photo-organiser/";

fn files(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let rel = path
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            if rel == ".git" || rel == ".trash" || rel.starts_with(".kasten") {
                continue;
            }
            if path.is_dir() {
                walk(root, &path, out);
            } else {
                out.insert(rel, fs::read(&path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, root, &mut out);
    out
}

fn page(k: &Kasten, title: &str, project: Option<&str>) -> String {
    let new = NewNote {
        kind: Kind::Page,
        title: title.into(),
        date: "2026-09-24".into(),
        project: project.map(str::to_owned),
        parent: None,
        template: None,
        icon: None,
    };
    k.create(&Actor::Human, &new, NOW).unwrap().meta.path
}

fn save(k: &Kasten, path: &str, body: &str) {
    let was = k.read(path).unwrap();
    k.save_body(&Actor::Human, path, body, &was.hash, NOW)
        .unwrap();
    k.commit_edits().unwrap();
}

/// History has whole seconds: the next change is made in another one.
fn a_day_passes() -> u64 {
    sleep(Duration::from_millis(1100));
    let day = Instant::now().millis;
    sleep(Duration::from_millis(1100));
    day
}

fn vault() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

#[test]
fn only_the_project_goes_back_and_undo_gives_every_byte_back() {
    let (t, k) = vault();
    let root = t.vault.root();
    let kept = page(&k, "Kept words", Some(PROJECT));
    let gone = page(&k, "Trashed since", Some(PROJECT));
    save(&k, &kept, "First.\n");
    let then = files(root);
    let day = a_day_passes();

    save(&k, &kept, "Second.\n");
    k.trash(&Actor::Human, &gone, NOW).unwrap();
    let new = page(&k, "Made since", Some(PROJECT));
    save(&k, "library/zettelkasten-method.md", "Changed elsewhere.\n");
    let now = files(root);

    let back = k.project_back(PROJECT, day).unwrap();
    assert_eq!(files(root), now, "a look changes nothing");
    assert_eq!(back.changed, [kept.as_str()]);
    assert_eq!(back.returning, [gone.as_str()]);
    assert_eq!(back.away, [new.as_str()]);
    assert_eq!(back.staying, Vec::<String>::new());

    let done = k
        .restore_project_to(&Actor::Human, PROJECT, day, Instant::now())
        .unwrap();
    let after = files(root);
    for (path, bytes) in &after {
        let right = if path.starts_with(HOME) { &then } else { &now };
        assert_eq!(Some(bytes), right.get(path), "{path}");
    }
    assert_eq!(
        then.keys().filter(|p| p.starts_with(HOME)).count(),
        after.keys().filter(|p| p.starts_with(HOME)).count()
    );
    k.undo_commit(&done.commit.unwrap(), Instant::now())
        .unwrap();
    assert_eq!(files(root), now);
}

#[test]
fn a_page_that_moved_since_stays_where_it_is_and_is_there_once() {
    let (_t, k) = vault();
    let left = page(&k, "Went away", Some(PROJECT));
    let came = page(&k, "Came in", None);
    let day = a_day_passes();
    let left_at = k
        .move_note(&Actor::Human, &left, Some("note-taking-study"))
        .unwrap()
        .meta
        .path;
    let came_at = k
        .move_note(&Actor::Human, &came, Some(PROJECT))
        .unwrap()
        .meta
        .path;

    let back = k.project_back(PROJECT, day).unwrap();
    assert!(
        back.returning.is_empty() && back.away.is_empty(),
        "{back:?}"
    );
    let mut stay = [left_at.clone(), came_at.clone()];
    stay.sort();
    assert_eq!(back.staying, stay);
    k.restore_project_to(&Actor::Human, PROJECT, day, Instant::now())
        .unwrap();
    assert!(k.vault().exists(&left_at) && k.vault().exists(&came_at));
    assert!(!k.vault().exists(&left));
}

#[test]
fn a_day_before_the_history_or_the_project_is_said() {
    let (_t, k) = vault();
    let err = k.project_back(PROJECT, 1000).unwrap_err().to_string();
    assert!(err.contains("does not go back that far"), "{err}");
    let err = k
        .project_back("never-there", Instant::now().millis)
        .unwrap_err()
        .to_string();
    assert!(err.contains("was not there yet"), "{err}");
}
