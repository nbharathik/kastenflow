//! The histories here are made commit by commit: a phone's capture in the
//! base, and two computers that each take it in.

use std::collections::BTreeMap;
use std::path::PathBuf;

use git2::{Oid, Signature, Time};

use super::super::History;
use crate::captures::{TRAILER, added};

const DAY: &str = "journal/2026/2026-10-07.md";
const PAGE: &str = "---\nid: D1\nupdated: 2026-10-07T08:00:00Z\n---\nMorning.\n";
const WORDS: &str = "Call the harbour.";

type Files = BTreeMap<String, String>;

struct Repo {
    history: History,
    root: PathBuf,
}

impl Drop for Repo {
    fn drop(&mut self) {
        // The test's own folder under the system temp folder.
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

impl Repo {
    fn new(name: &str) -> Repo {
        let root = std::env::temp_dir().join(format!("kasten-twice-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let history = History::init(&root, "Test").unwrap();
        Repo { history, root }
    }

    fn commit(&self, files: &Files, message: &str, parents: &[&str]) -> String {
        let empty = {
            let repo = self.history.repo();
            repo.treebuilder(None).unwrap().write().unwrap().to_string()
        };
        let all: Vec<(String, Vec<u8>)> = files
            .iter()
            .map(|(path, text)| (path.clone(), text.clone().into_bytes()))
            .collect();
        let tree = self.history.replace_in_tree(&empty, &all).unwrap();
        let repo = self.history.repo();
        let by = Signature::new("Test", "test@localhost", &Time::new(1_790_000_000, 0)).unwrap();
        let parents: Vec<_> = parents
            .iter()
            .map(|p| repo.find_commit(Oid::from_str(p).unwrap()).unwrap())
            .collect();
        let tree = repo.find_tree(Oid::from_str(&tree).unwrap()).unwrap();
        let parents: Vec<_> = parents.iter().collect();
        repo.commit(None, &by, &by, message, &tree, &parents)
            .unwrap()
            .to_string()
    }

    /// The files after joining, and the copies made.
    fn join(&self, ours: &str, theirs: &str) -> (Files, Vec<String>) {
        let joined = self
            .history
            .join(ours, theirs, "other", &mut || "NEW".into())
            .unwrap();
        let repo = self.history.repo();
        let tree = repo
            .find_tree(Oid::from_str(&joined.tree).unwrap())
            .unwrap();
        let mut index = git2::Index::new().unwrap();
        index.read_tree(&tree).unwrap();
        let files = index
            .iter()
            .map(|e| {
                let text = repo.find_blob(e.id).unwrap().content().to_vec();
                (
                    String::from_utf8(e.path).unwrap(),
                    String::from_utf8(text).unwrap(),
                )
            })
            .collect();
        (files, joined.copies)
    }
}

fn inbox(id: &str) -> String {
    format!("inbox/web/2026-10-07-184233-{id}.md")
}

fn capture(id: &str, words: &str) -> String {
    format!(
        "---\nid: {id}\ntitle: x\ntype: card\ncreated: 2026-10-07T18:42:33+02:00\ncapture: web\njournal: 2026-10-07\n---\n{words}\n"
    )
}

/// The vault with the capture in the inbox, and `day` as its journal page.
fn base(day: Option<&str>) -> Files {
    let mut files = Files::from([(inbox("C1"), capture("C1", WORDS))]);
    files.extend(day.map(|text| (DAY.to_owned(), text.to_owned())));
    files
}

/// `files` with the capture taken in at `when`.
fn taken(files: &Files, when: &str) -> Files {
    let mut out = files.clone();
    let file = out.remove(&inbox("C1")).unwrap();
    out.insert(format!(".trash/{when}/{}", inbox("C1")), file);
    let page = out.get(DAY).map_or(PAGE, String::as_str);
    let page = added(page, WORDS).replace("T08:00", &format!("T{}:30", &when[9..11]));
    out.insert(DAY.to_owned(), page);
    out
}

fn message() -> String {
    format!("captures: 1 line into the journal\n\nKasten-Op: captures\n{TRAILER}: C1")
}

const HERE: &str = "20261007T190000Z";
const THERE: &str = "20261007T200000Z";

fn count(files: &Files) -> usize {
    files[DAY].matches(WORDS).count()
}

fn trashed(files: &Files) -> Vec<&String> {
    files.keys().filter(|p| p.starts_with(".trash/")).collect()
}

#[test]
fn a_capture_both_took_in_stands_once() {
    for (name, day) in [("page", Some(PAGE)), ("no-page", None)] {
        let r = Repo::new(name);
        let start = base(day);
        let b = r.commit(&start, "base", &[]);
        let mut mine = taken(&start, HERE);
        mine.insert(DAY.into(), added(&mine[DAY], "Mine."));
        let o = r.commit(&mine, &message(), &[&b]);
        let t = r.commit(&taken(&start, THERE), &message(), &[&b]);
        for (a, b) in [(&o, &t), (&t, &o)] {
            let (files, copies) = r.join(a, b);
            assert_eq!(count(&files), 1, "{}", files[DAY]);
            assert!(files[DAY].contains("Morning."), "{}", files[DAY]);
            assert!(files[DAY].contains("Mine."), "{}", files[DAY]);
            assert_eq!(trashed(&files).len(), 1, "{files:?}");
            assert!(copies.is_empty(), "{copies:?}");
            assert!(!files.contains_key(&inbox("C1")));
        }
    }
}

#[test]
fn a_capture_git_joins_twice_without_a_clash_stands_once_too() {
    let r = Repo::new("clean");
    let page = "Top.\n\nOne.\n\nTwo.\n\nThree.\n\nEnd.\n";
    let start = base(Some(page));
    let b = r.commit(&start, "base", &[]);
    let mine = taken(&start, HERE);
    // The other computer's person moved the line to another place.
    let mut other = taken(&start, THERE);
    other.insert(
        DAY.into(),
        page.replace("Top.\n", &format!("Top.\n\n{WORDS}\n")),
    );
    let o = r.commit(&mine, &message(), &[&b]);
    let t = r.commit(&other, &message(), &[&b]);
    // Left to git, the day has it twice, and nothing clashes there.
    {
        let repo = r.history.repo();
        let tree = |id: &str| {
            let commit = repo.find_commit(Oid::from_str(id).unwrap()).unwrap();
            commit.tree().unwrap()
        };
        let index = repo
            .merge_trees(&tree(&b), &tree(&o), &tree(&t), None)
            .unwrap();
        let day = index.get_path(std::path::Path::new(DAY), 0).unwrap();
        let text = repo.find_blob(day.id).unwrap().content().to_vec();
        let text = String::from_utf8(text).unwrap();
        assert_eq!(text.matches(WORDS).count(), 2, "{text}");
    }
    let (files, _) = r.join(&o, &t);
    assert_eq!(count(&files), 1, "{}", files[DAY]);
}

#[test]
fn the_same_words_the_person_wrote_themselves_stay() {
    let r = Repo::new("own");
    let start = base(Some(&added(PAGE, WORDS)));
    let b = r.commit(&start, "base", &[]);
    let o = r.commit(&taken(&start, HERE), &message(), &[&b]);
    let t = r.commit(&taken(&start, THERE), &message(), &[&b]);
    let (files, _) = r.join(&o, &t);
    assert_eq!(count(&files), 2, "{}", files[DAY]);
}

#[test]
fn a_capture_undone_or_written_on_there_is_not_lost() {
    let r = Repo::new("undone");
    let start = base(Some(PAGE));
    let b = r.commit(&start, "base", &[]);
    let took = r.commit(&taken(&start, HERE), &message(), &[&b]);
    let undone = r.commit(&start, "undo: captures", &[&took]);
    let t = r.commit(&taken(&start, THERE), &message(), &[&b]);
    for (a, b) in [(&undone, &t), (&t, &undone)] {
        let (files, _) = r.join(a, b);
        assert_eq!(count(&files), 1, "{}", files[DAY]);
    }
    // Written on in one of them: that is the one that stays.
    let mut more = taken(&start, THERE);
    more.insert(
        DAY.into(),
        more[DAY].replace(WORDS, "Call the harbour at five."),
    );
    let more = r.commit(&more, &message(), &[&b]);
    for (a, b) in [(&took, &more), (&more, &took)] {
        let (files, copies) = r.join(a, b);
        assert!(files[DAY].contains("Call the harbour at five."));
        assert_eq!(count(&files), 0, "{}", files[DAY]);
        assert!(copies.is_empty());
    }
}

#[test]
fn a_capture_only_one_side_took_in_is_left_alone() {
    let r = Repo::new("one");
    let start = base(Some(PAGE));
    let b = r.commit(&start, "base", &[]);
    let o = r.commit(&taken(&start, HERE), &message(), &[&b]);
    let mut other = start.clone();
    other.insert(DAY.into(), added(PAGE, WORDS));
    let t = r.commit(&other, "journal: typed", &[&b]);
    let (files, _) = r.join(&o, &t);
    assert!(count(&files) >= 1);
}

#[test]
fn a_key_added_at_two_places_does_not_break_the_note() {
    let r = Repo::new("keys");
    let note = "---\nid: A1\na: 1\nb: 2\nc: 3\nd: 4\ne: 5\n---\nText\n";
    let file = |text: &str| Files::from([("library/a.md".to_owned(), text.to_owned())]);
    let b = r.commit(&file(note), "base", &[]);
    let o = r.commit(&file(&note.replace("id: A1", "x: 9\nid: A1")), "o", &[&b]);
    let t = r.commit(&file(&note.replace("e: 5", "e: 5\nx: 9")), "t", &[&b]);
    let (files, _) = r.join(&o, &t);
    assert_eq!(files["library/a.md"].matches("x: 9").count(), 1);
}
