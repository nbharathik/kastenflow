//! Blocks moved to another page: the text keeps its bytes, links, files,
//! footnotes and comments go along, a failure leaves nothing behind, and one
//! undo brings back every byte.

use std::collections::BTreeMap;
use std::fs;

use crate::change_sets::{open, snapshot};
use crate::common::{NOW, TempVault};
use crate::structure::{commits, done, pending, text_of};
use crate::structure_agent::set_mode;
use kasten_core::agent::AgentOp;
use kasten_core::comments::{Anchor, NewComment};
use kasten_core::config_keys::AgentMode;
use kasten_core::frontmatter::split;
use kasten_core::history::Actor;
use kasten_core::pages::{BlockRef, blocks_of};
use kasten_core::{Kasten, MoveTo, MoveWhat, MovedBlocks, Result};

const FROM: &str = "library/long-page.md";
const GOAL: &str = "projects/photo-organiser/pages/goal.md";
const READER: &str = "library/reader.md";

fn write(t: &TempVault, k: &Kasten, path: &str, title: &str, body: &str) {
    let text = format!("---\ntitle: {title}\ntype: page\nx-own: [1,  2]\n---\n{body}");
    let file = t.vault.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
    k.reindex().unwrap();
}

fn body(t: &TempVault, path: &str) -> String {
    split(&text_of(t, path)).body.to_owned()
}

fn page(path: &str) -> MoveTo {
    MoveTo::Page { path: path.into() }
}

fn new(title: &str) -> MoveTo {
    MoveTo::New {
        title: title.into(),
    }
}

fn shift(k: &Kasten, path: &str, (from, to): (usize, usize), goal: &MoveTo) -> Result<MovedBlocks> {
    let base = k.read(path).unwrap().hash;
    let what = MoveWhat::Lines { from, to };
    k.move_blocks(&Actor::Human, path, Some(&base), &what, goal, NOW)
}

/// Undoes the one commit of `moved` and holds the vault to what it was.
fn undone(t: &TempVault, k: &Kasten, moved: &MovedBlocks, before: &Files) {
    let commit = moved.commit.as_deref().expect("one commit");
    let undone = k.undo_commit(commit, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    same(t, before);
}

type Files = BTreeMap<String, Vec<u8>>;

fn same(t: &TempVault, before: &Files) {
    assert!(
        *before == snapshot(t.vault.root()),
        "the vault is not as it was"
    );
}

#[test]
fn blocks_become_a_sub_page_and_one_undo_brings_every_byte_back() {
    let (t, k, _s) = open();
    write(
        &t,
        &k,
        FROM,
        "Long page",
        "Lead [[#Plan]], [[#^k1]].\n\n## Plan\n\nWords  kept, [[#Rest]] ^k1\n\n## Rest\n\nEnd.\n",
    );
    write(
        &t,
        &k,
        READER,
        "Reader",
        "[[Long page]] [[Long page#plan]] [[Long page#^k1|here]] [[Long page#Rest]]\n",
    );
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let count = commits(&k);
    let moved = shift(&k, FROM, (2, 4), &new("The plan")).unwrap();
    assert_eq!(commits(&k), count + 1);
    assert_eq!(
        body(&t, FROM),
        "Lead [[The plan#Plan]], [[The plan#^k1]].\n\n[[The plan]]\n\n## Rest\n\nEnd.\n"
    );
    assert_eq!(
        body(&t, &moved.page.path),
        "## Plan\n\nWords  kept, [[Long page#Rest]] ^k1\n"
    );
    assert_eq!(
        body(&t, READER),
        "[[Long page]] [[The plan#plan]] [[The plan#^k1|here]] [[Long page#Rest]]\n"
    );
    assert_eq!(moved.relinked, [READER]);
    assert!(text_of(&t, FROM).contains("x-own: [1,  2]\n"));
    assert_eq!(moved.page.parent, moved.note.meta.id);
    assert!(moved.page.parent.is_some());
    undone(&t, &k, &moved, &before);
}

#[test]
fn the_end_of_another_page_gets_the_text_with_its_line_ends_names_files_and_footnotes() {
    let (t, k, _s) = open();
    write(
        &t,
        &k,
        FROM,
        "Long page",
        "One\n\n![p](../assets/x.png) said[^1] ^a\n\nTwo[^1] and [[#^a]]\n\n[^1]: Ours\n",
    );
    let goal = "Goal ^A\r\n\r\nTheirs[^1]\r\n\r\n[^1]: Theirs\r\n";
    write(&t, &k, GOAL, "Goal", goal);
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let moved = shift(&k, FROM, (2, 2), &page(GOAL)).unwrap();
    assert_eq!(
        body(&t, GOAL),
        format!("{goal}\r\n![p](../../../assets/x.png) said[^1-2] ^a-2\r\n\r\n[^1-2]: Ours\r\n")
    );
    assert_eq!(
        body(&t, FROM),
        "One\n\n[[Goal]]\n\nTwo[^1] and [[Goal#^a-2]]\n\n[^1]: Ours\n"
    );
    undone(&t, &k, &moved, &before);
    // Moving the footnote's words away leaves the page that uses them a copy.
    shift(&k, FROM, (6, 6), &page(GOAL)).unwrap();
    assert!(body(&t, FROM).ends_with("[[Goal]]\n\n[^1]: Ours\n"));
}

#[test]
fn a_page_with_windows_line_ends_keeps_them() {
    let (t, k, _s) = open();
    write(
        &t,
        &k,
        FROM,
        "Long page",
        "One\r\nTwo\r\n# Head\r\nThree\r\n",
    );
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let moved = shift(&k, FROM, (2, 2), &new("Head")).unwrap();
    assert_eq!(
        body(&t, FROM),
        "One\r\nTwo\r\n\r\n[[Head]]\r\n\r\nThree\r\n"
    );
    undone(&t, &k, &moved, &before);
}

#[test]
fn items_of_a_list_leave_an_item_with_the_link() {
    let (t, k, _s) = open();
    let list = "- [ ] a\n  1. b\n     - deep\n  2. c\n- d\n";
    write(&t, &k, FROM, "Long page", list);
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let moved = shift(&k, FROM, (1, 2), &new("B")).unwrap();
    assert_eq!(body(&t, FROM), "- [ ] a\n  1. [[B]]\n  2. c\n- d\n");
    assert_eq!(body(&t, &moved.page.path), "1. b\n   - deep\n");
    undone(&t, &k, &moved, &before);
    assert!(shift(&k, FROM, (0, 1), &new("B")).is_err());
    same(&t, &before);
}

#[test]
fn a_step_that_fails_after_the_other_page_was_written_leaves_nothing_changed() {
    let (t, k, _s) = open();
    write(&t, &k, FROM, "Long page", "One\n\n## Two\n\nThree\n");
    write(&t, &k, GOAL, "Goal", "Goal\n");
    write(&t, &k, READER, "Reader", "[[Long page#Two]]\n");
    k.commit_external().unwrap();
    // The page that links there is known, and cannot be read when its turn comes.
    fs::remove_file(t.vault.root().join(READER)).unwrap();
    fs::create_dir(t.vault.root().join(READER)).unwrap();
    let before = snapshot(t.vault.root());
    for goal in [page(GOAL), new("Two")] {
        assert!(shift(&k, FROM, (2, 2), &goal).is_err());
        same(&t, &before);
    }
}

#[test]
fn a_page_that_changed_itself_and_an_open_fence_are_refused_with_nothing_written() {
    let (t, k, _s) = open();
    write(&t, &k, FROM, "Long page", "One\n\nTwo\n");
    write(&t, &k, GOAL, "Goal", "```\nnot closed\n");
    let base = k.read(FROM).unwrap().hash;
    write(&t, &k, FROM, "Long page", "Zero\n\nOne\n\nTwo\n");
    let before = snapshot(t.vault.root());
    let what = MoveWhat::Lines { from: 0, to: 0 };
    let run = |base: &str, goal: &MoveTo| {
        k.move_blocks(&Actor::Human, FROM, Some(base), &what, goal, NOW)
            .unwrap_err()
            .to_string()
    };
    assert!(run(&base, &new("Two")).contains("changed since"));
    let now = k.read(FROM).unwrap().hash;
    assert!(run(&now, &page(FROM)).contains("already"));
    assert!(run(&now, &page(GOAL)).contains("not closed"));
    assert!(run(&now, &new("  ")).contains("title"));
    same(&t, &before);
}

#[test]
fn comments_on_the_moved_words_go_along_in_the_same_change() {
    let (t, k, _s) = open();
    write(
        &t,
        &k,
        FROM,
        "Long page",
        "Stays here\n\nGoes *over* there\n",
    );
    write(&t, &k, GOAL, "Goal", "Goal\n");
    for quote in ["Stays", "Goes over"] {
        let new = NewComment {
            anchor: Anchor {
                section: String::new(),
                nth: 1,
                quote: Some(quote.into()),
                prefix: None,
                suffix: None,
            },
            text: quote.into(),
        };
        k.add_comment(&Actor::Human, FROM, &new, NOW).unwrap();
    }
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let moved = shift(&k, FROM, (2, 2), &page(GOAL)).unwrap();
    let texts = |path: &str| -> Vec<String> {
        let all = k.comments(path).unwrap();
        all.into_iter().map(|c| c.text).collect()
    };
    assert_eq!(texts(FROM), ["Stays"]);
    assert_eq!(texts(GOAL), ["Goes over"]);
    undone(&t, &k, &moved, &before);
}

#[test]
fn what_a_card_or_a_journal_day_gives_becomes_a_page_of_its_own() {
    let (_t, k, _s) = open();
    let day = "journal/2026/2026-09-23.md";
    let moved = shift(&k, day, (0, 0), &new("From a day"));
    let moved = moved.or_else(|_| shift(&k, day, (1, 1), &new("From a day")));
    let page = moved.unwrap().page;
    assert_eq!(page.path, "library/from-a-day.md");
    assert_eq!(page.parent, None);
}

/// The agent's op for the blocks `which` (from 0) of the page.
fn op(t: &TempVault, which: &[usize], title: Option<&str>, into: Option<&str>) -> AgentOp {
    let all = blocks_of(&text_of(t, FROM));
    AgentOp::SplitPage {
        path: FROM.into(),
        headings: vec![],
        level: None,
        blocks: which
            .iter()
            .map(|n| BlockRef {
                block: all[*n].id.clone(),
                hash: all[*n].hash.clone(),
            })
            .collect(),
        title: title.map(str::to_owned),
        into: into.map(str::to_owned),
    }
}

#[test]
fn an_agent_moves_blocks_by_their_hashes_and_is_held_to_locks_and_review() {
    let (t, k, s) = open();
    write(&t, &k, FROM, "Long page", "One\n\nTwo\n\nThree\n");
    write(&t, &k, GOAL, "Goal", "Goal\n");
    let refused = |op: &AgentOp, says: &str| {
        let err = k.agent_run(&s, op, NOW).unwrap_err().to_string();
        assert!(err.contains(says), "{err}");
    };
    refused(&op(&t, &[1], None, None), "where the blocks go");
    refused(&op(&t, &[1], Some("T"), Some(GOAL)), "where the blocks go");
    refused(&op(&t, &[0, 2], Some("T"), None), "next to each other");
    refused(&op(&t, &[1], None, Some(FROM)), "already");
    refused(&op(&t, &[], Some("T"), None), "name the blocks");
    let locked = text_of(&t, GOAL).replacen("---\n", "---\nlocked: true\n", 1);
    fs::write(t.vault.root().join(GOAL), &locked).unwrap();
    k.reindex().unwrap();
    refused(&op(&t, &[1], None, Some(GOAL)), "locked");
    fs::write(
        t.vault.root().join(GOAL),
        locked.replace("locked: true\n", ""),
    )
    .unwrap();
    k.reindex().unwrap();

    let stale = op(&t, &[1], None, Some(GOAL));
    write(&t, &k, FROM, "Long page", "One\n\nTwo!\n\nThree\n");
    refused(&stale, "changed since you read it");

    set_mode(&k, AgentMode::Review);
    let id = pending(
        k.agent_run(&s, &op(&t, &[1], None, Some(GOAL)), NOW)
            .unwrap(),
    );
    assert_eq!(body(&t, GOAL), "Goal\n");
    k.accept_proposal(&id, "me", NOW).unwrap();
    assert_eq!(body(&t, GOAL), "Goal\n\nTwo!\n");
    set_mode(&k, AgentMode::Balanced);
    let told = done(
        k.agent_run(&s, &op(&t, &[2], Some("Third"), None), NOW)
            .unwrap(),
    );
    let made = told["pages"][0]["path"].as_str().unwrap();
    assert_eq!(body(&t, made), "Three\n");
    assert_eq!(body(&t, FROM), "One\n\n[[Goal]]\n\n[[Third]]\n");
}

#[test]
fn a_saved_split_from_before_is_read_as_it_was() {
    let old = r#"{"kind":"split_page","path":"library/a.md","headings":["One"],"level":null}"#;
    let op: AgentOp = serde_json::from_str(old).unwrap();
    assert_eq!(serde_json::to_string(&op).unwrap(), old);
}

#[test]
fn a_merge_keeps_files_footnotes_and_names_right_and_says_its_commit() {
    let (t, k, _s) = open();
    write(&t, &k, GOAL, "Goal", "Goal[^1] ^a\n\n[^1]: Theirs\n");
    write(
        &t,
        &k,
        FROM,
        "Long page",
        "![](../assets/x.png)[^1] ^a\n\n[^1]: Ours\n",
    );
    write(&t, &k, READER, "Reader", "[[Long page#^a]]\n");
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let merged = k
        .merge_notes(&Actor::Human, GOAL, &[FROM.to_owned()], NOW)
        .unwrap();
    assert!(
        body(&t, GOAL).ends_with("![](../../../assets/x.png)[^1-2] ^a-2\n\n[^1-2]: Ours\n"),
        "{}",
        body(&t, GOAL)
    );
    assert_eq!(body(&t, READER), "[[Goal#^a-2]]\n");
    let commit = merged.commit.expect("one commit");
    assert!(k.undo_commit(&commit, NOW).unwrap().conflict.is_none());
    same(&t, &before);
}
