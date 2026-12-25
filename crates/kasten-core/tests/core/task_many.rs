//! Many to-dos changed as one: one commit that Undo takes back byte for byte,
//! nothing at all when one of them cannot be changed, and every other byte of
//! the pages as it was.

use std::fs;

use serde_json::json;

use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::{Error, Kasten, PageChange, TodoChange};

const ONE: &str = "library/one.md";
const TWO: &str = "library/two.md";
const TASK: &str = "library/ship-it.md";

const ONE_TEXT: &str = "---\r\nid: 01KDTASKMANY00000000000001\r\ntitle: One\r\ntype: page\r\nmood: [calm, \"odd\"]   # mine\r\n---\r\n\r\n- [ ] Milk\r\n- [ ] Bread @2026-12-01 9:00  \r\n\r\nText\r\n\r\n* [ ] Tea";
const TWO_TEXT: &str =
    "---\ntitle: Two\ntype: page\n---\n1. [x] Done before\n2. [ ] Ring Ann [[2026-12-01]]\n";
const TASK_TEXT: &str =
    "---\ntitle: Ship it\ntype: page\ntags: [task]\nprops:\n  status: Todo\n---\n- [ ] Pack\n";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    for (path, text) in [(ONE, ONE_TEXT), (TWO, TWO_TEXT), (TASK, TASK_TEXT)] {
        fs::write(t.vault.root().join(path), text).unwrap();
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn text_of(t: &TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

/// `text` without the line of its `updated` day.
fn undated(text: &str) -> String {
    text.split_inclusive('\n')
        .filter(|line| !line.starts_with("updated:"))
        .collect()
}

/// A to-do as the window sends it.
fn todo(k: &Kasten, path: &str, line: u32, change: serde_json::Value) -> TodoChange {
    let mut all = json!({ "path": path, "base": k.read(path).unwrap().hash, "line": line });
    let fields = change.as_object().unwrap().clone();
    all.as_object_mut().unwrap().extend(fields);
    serde_json::from_value(all).unwrap()
}

fn page(path: &str, props: serde_json::Value) -> PageChange {
    serde_json::from_value(json!({ "path": path, "props": props })).unwrap()
}

#[test]
fn two_pages_and_a_task_page_are_one_commit_that_undo_takes_back() {
    let (t, k) = open();
    let commits = k.log(None, 1000).unwrap().len();
    let done = k
        .change_tasks(
            &[
                todo(&k, ONE, 1, json!({ "done": true })),
                todo(&k, ONE, 2, json!({ "done": true, "day": null })),
                todo(&k, TWO, 1, json!({ "day": "2026-12-31" })),
                todo(&k, TASK, 0, json!({ "done": true })),
            ],
            &[page(TASK, json!({ "status": "Done", "due": "2026-12-31" }))],
            NOW,
        )
        .unwrap();
    assert_eq!(done.notes.len(), 3);
    assert!(done.next.is_empty());
    // Line ends, spaces, unknown keys and the missing last line end stay.
    let expected = ONE_TEXT
        .replace("- [ ] Milk", "- [x] Milk")
        .replace("- [ ] Bread @2026-12-01 9:00", "- [x] Bread");
    assert_eq!(undated(&text_of(&t, ONE)), expected);
    assert_eq!(
        undated(&text_of(&t, TWO)),
        TWO_TEXT.replace("2026-12-01", "2026-12-31")
    );
    let task = k.read(TASK).unwrap();
    assert_eq!(task.meta.props["status"], "Done");
    assert_eq!(task.meta.props["due"], "2026-12-31");
    assert!(task.text.ends_with("- [x] Pack\n"));

    let log = k.log(None, 1000).unwrap();
    assert_eq!(log.len(), commits + 1);
    assert_eq!(done.commit.as_deref(), Some(log[0].id.as_str()));
    k.undo_commit(&log[0].id, NOW).unwrap();
    for (path, was) in [(ONE, ONE_TEXT), (TWO, TWO_TEXT), (TASK, TASK_TEXT)] {
        assert_eq!(text_of(&t, path), was, "{path}");
    }
}

#[test]
fn one_that_cannot_be_changed_refuses_all_and_writes_nothing() {
    let (t, k) = open();
    let commits = k.log(None, 1000).unwrap().len();
    let good = todo(&k, ONE, 1, json!({ "done": true }));
    let mut stale = todo(&k, TWO, 1, json!({ "done": true }));
    stale.base = "0".repeat(stale.base.len());
    let refused = |todos: &[TodoChange], pages: &[PageChange]| {
        let err = k.change_tasks(todos, pages, NOW).unwrap_err();
        for (path, was) in [(ONE, ONE_TEXT), (TWO, TWO_TEXT), (TASK, TASK_TEXT)] {
            assert_eq!(text_of(&t, path), was, "{path}");
        }
        assert_eq!(k.log(None, 1000).unwrap().len(), commits);
        err
    };
    let said = refused(&[good.clone(), stale], &[]).to_string();
    assert!(said.contains("“Two” changed"), "{said}");
    let no_todo = todo(&k, ONE, 4, json!({ "done": true }));
    let said = refused(&[good.clone(), no_todo], &[]).to_string();
    assert!(said.contains("not a to-do"), "{said}");
    let no_day = todo(&k, TWO, 1, json!({ "day": "2026-02-30" }));
    refused(&[good.clone(), no_day], &[]);
    refused(&[good.clone(), good.clone()], &[]);
    let status = page(TASK, json!({ "status": "Nonsense" }));
    refused(std::slice::from_ref(&good), &[status]);
    let missing = page("library/nowhere.md", json!({ "status": "Done" }));
    let err = refused(std::slice::from_ref(&good), &[missing]);
    assert!(matches!(err, Error::NotFound(_)), "{err:?}");
    refused(&vec![good; 501], &[]);
    refused(&[], &[]);
}

#[test]
fn two_that_repeat_on_one_page_each_get_their_next_one() {
    let (t, k) = open();
    let head = "---\ntitle: Two\n---\n";
    let body = "- [ ] Water every day @2026-01-01\n  - [ ] Ferns\n- [ ] Milk\n- [ ] Stretch every day @2026-01-01\n- [ ] Tea\n";
    fs::write(t.vault.root().join(TWO), format!("{head}{body}")).unwrap();
    // Named in any order, by the lines as they were read.
    let todos: Vec<TodoChange> = [0, 4, 3]
        .map(|line| todo(&k, TWO, line, json!({ "done": true })))
        .into();
    let done = k.change_tasks(&todos, &[], NOW).unwrap();
    let day = &done.next[0].due;
    assert_eq!(done.next.len(), 2);
    assert_eq!(
        undated(&text_of(&t, TWO)),
        format!(
            "{head}- [x] Water every day @2026-01-01\n  - [ ] Ferns\n- [ ] Water every day @{day}\n  - [ ] Ferns\n- [ ] Milk\n- [x] Stretch every day @2026-01-01\n- [ ] Stretch every day @{day}\n- [x] Tea\n"
        )
    );
    // The page was written outside the app just before: Undo leaves that.
    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_eq!(text_of(&t, TWO), format!("{head}{body}"));
}

#[test]
fn what_is_so_already_is_left_alone() {
    let (t, k) = open();
    let same = todo(&k, TWO, 0, json!({ "done": true }));
    let status = page(TASK, json!({ "status": "Todo", "due": null }));
    let done = k.change_tasks(&[same], &[status], NOW).unwrap();
    assert!(done.notes.is_empty() && done.commit.is_none());
    assert_eq!(text_of(&t, TWO), TWO_TEXT);
    assert_eq!(text_of(&t, TASK), TASK_TEXT);
}
