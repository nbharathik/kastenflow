//! `^name` on a block: given by one commit that undo takes back, refused when
//! the page moved on, and checked where links go to it.

use std::fs;

use crate::common;

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const PAGE: &str = "library/named.md";
const TEXT: &str = "---\ntitle: Named\n---\nFirst words.\n\n- one\n  - two\n\n> A quote\n";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    fs::write(t.vault.root().join(PAGE), TEXT).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn on_disk(t: &TempVault) -> String {
    fs::read_to_string(t.vault.root().join(PAGE)).unwrap()
}

/// The page without the line that says when it changed.
fn words(text: &str) -> String {
    text.lines()
        .filter(|l| !l.starts_with("updated:"))
        .map(|l| format!("{l}\n"))
        .collect()
}

#[test]
fn a_block_is_named_in_one_commit_and_undo_takes_the_name_back() {
    let (t, k) = open();
    let base = k.read(PAGE).unwrap().hash;
    let done = k.name_block(&Actor::Human, PAGE, &base, 3, NOW).unwrap();
    assert_eq!(done.name.len(), 6);
    assert!(
        done.name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    );
    assert_eq!(
        words(&on_disk(&t)),
        TEXT.replace("- two", &format!("- two ^{}", done.name))
    );
    assert_eq!(done.note.text, on_disk(&t));

    // Asked again, the name it has is the answer, and nothing is written.
    let commits = k.log(None, 50).unwrap().len();
    let again = k
        .name_block(&Actor::Human, PAGE, &done.note.hash, 3, NOW)
        .unwrap();
    assert_eq!(again.name, done.name);
    assert_eq!(k.log(None, 50).unwrap().len(), commits);

    let commit = k.log(Some(PAGE), 1).unwrap()[0].id.clone();
    k.undo_commit(&commit, NOW).unwrap();
    assert_eq!(words(&on_disk(&t)), TEXT);
}

#[test]
fn a_page_that_changed_or_is_locked_is_left_as_it_is() {
    let (t, k) = open();
    let base = k.read(PAGE).unwrap().hash;
    let changed = TEXT.replace("First", "Other");
    fs::write(t.vault.root().join(PAGE), &changed).unwrap();
    let refused = k.name_block(&Actor::Human, PAGE, &base, 0, NOW);
    assert!(refused.unwrap_err().to_string().contains("changed since"));
    assert_eq!(on_disk(&t), changed);

    let locked = TEXT.replace("title: Named\n", "title: Named\nlocked: true\n");
    fs::write(t.vault.root().join(PAGE), &locked).unwrap();
    let base = k.read(PAGE).unwrap().hash;
    let refused = k.name_block(&Actor::Human, PAGE, &base, 0, NOW);
    assert!(refused.unwrap_err().to_string().contains("locked"));
    assert_eq!(on_disk(&t), locked);
}

#[test]
fn a_link_to_a_name_is_checked_by_the_name() {
    let t = dev_vault();
    let write = |path: &str, text: &str| fs::write(t.vault.root().join(path), text).unwrap();
    write(
        PAGE,
        "---\ntitle: Named\n---\nWords ^here\n\nSee [[#^here]] and [[#^away]].\n",
    );
    write(
        "library/from.md",
        "---\ntitle: From\n---\n[[Named#^here]] ![[Named#^HERE]] [[Named#^gone|x]] `[[Named#^code]]` [[Named#Head]]\n",
    );
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let mut found: Vec<String> = k
        .block_link_problems()
        .unwrap()
        .into_iter()
        .map(|p| p.detail)
        .collect();
    found.sort();
    assert_eq!(
        found,
        [
            "[[#^away]] points to no block of “Named”",
            "[[Named#^gone|x]] points to no block of “Named”"
        ]
    );
}

#[test]
fn a_name_is_no_word_of_the_page() {
    let read = kasten_core::extract::extract(
        "## Plan ^p1\n\nSome words ^abc\n\n- [ ] Call [[Ann]] ^t1\n\n^end\n",
    );
    assert_eq!(read.headings[0].text, "Plan");
    assert_eq!(read.tasks[0].text, "Call Ann");
    assert_eq!(read.links[0].context, "Call Ann");
    assert_eq!(read.excerpt, "Plan Some words Call Ann");
}
