//! Merging pages and splitting one: the text keeps its bytes, links go along,
//! one undo takes it all back, and an agent is held to locks, modes and limits.

use std::fs;

use crate::change_sets::{open, snapshot};
use crate::common::{NOW, TempVault};
use crate::structure::{commits, done, page, pending, text_of};
use crate::structure_agent::set_mode;
use kasten_core::Kasten;
use kasten_core::agent::AgentOp;
use kasten_core::config_keys::AgentMode;
use kasten_core::frontmatter::split;
use kasten_core::history::Actor;

/// A note whose body is known to the byte.
fn write(t: &TempVault, k: &Kasten, path: &str, title: &str, body: &str) {
    let text = format!("---\ntitle: {title}\ntype: page\nx-own: [1,  2]\n---\n{body}");
    fs::write(t.vault.root().join(path), text).unwrap();
    k.reindex().unwrap();
}

fn body(t: &TempVault, path: &str) -> String {
    split(&text_of(t, path)).body.to_owned()
}

fn merge(into: &str, from: &[&str]) -> AgentOp {
    AgentOp::MergeNotes {
        into: into.into(),
        from: from.iter().map(|p| (*p).to_owned()).collect(),
    }
}

fn split_op(path: &str) -> AgentOp {
    AgentOp::SplitPage {
        path: path.into(),
        headings: vec![],
        level: None,
        blocks: vec![],
        title: None,
        into: None,
    }
}

const INTO: &str = "library/all-of-it.md";
const PART: &str = "library/part-one.md";
const OTHER: &str = "library/reader.md";

fn two_pages(t: &TempVault, k: &Kasten) {
    write(t, k, INTO, "All of it", "Lead, see [[Part one]].\n");
    write(
        t,
        k,
        PART,
        "Part one",
        "First  words.\n\n## Why\n\nSee [[#Why]] and [[All of it]].\n",
    );
    write(
        t,
        k,
        OTHER,
        "Reader",
        "[[Part one]], [[Part one#Why]], [[Part one|it]], ![[Part one]]\n\n| a |\n| --- |\n| [[Part one]] |\n\n`[[Part one]]`\n",
    );
}

#[test]
fn a_merge_keeps_the_text_moves_the_links_and_is_one_undo() {
    let (t, k, s) = open();
    two_pages(&t, &k);
    k.start_history().unwrap();
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let count = commits(&k);
    let told = done(k.agent_run(&s, &merge(INTO, &[PART]), NOW).unwrap());
    assert_eq!(
        body(&t, INTO),
        "Lead, see [[All of it#Part one|Part one]].\n\n# Part one\n\nFirst  words.\n\n## Why\n\nSee [[#Why]] and [[All of it]].\n"
    );
    assert_eq!(
        body(&t, OTHER),
        "[[All of it#Part one|Part one]], [[All of it#Why]], [[All of it#Part one|it]], ![[All of it#Part one]]\n\n| a |\n| --- |\n| [[All of it#Part one]] |\n\n`[[Part one]]`\n"
    );
    assert!(text_of(&t, INTO).contains("x-own: [1,  2]\n"));
    assert!(!t.vault.root().join(PART).exists());
    let trashed = told["trashed"][0].as_str().unwrap();
    assert!(t.vault.root().join(trashed).is_file());
    assert_eq!(told["relinked"][0], OTHER);
    assert_eq!(commits(&k), count + 1);
    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn a_split_makes_sub_pages_and_links_go_to_them() {
    let (t, k, s) = open();
    let text = "Lead, see [[#Second]] and [[#Deep]].\n\n## First\n\nA [[#Second]]\n\n### Deep\n\nB\n\n## Second\n\nC [[#First]]\n";
    write(&t, &k, INTO, "All of it", text);
    write(
        &t,
        &k,
        OTHER,
        "Reader",
        "[[All of it]] [[All of it#second]] [[All of it#Deep|d]]\n",
    );
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let told = done(k.agent_run(&s, &split_op(INTO), NOW).unwrap());
    let path = |n: usize| told["pages"][n]["path"].as_str().unwrap().to_owned();
    assert_eq!(
        body(&t, INTO),
        "Lead, see [[Second]] and [[First#Deep]].\n\n[[First]]\n\n[[Second]]\n"
    );
    assert_eq!(body(&t, &path(0)), "A [[Second]]\n\n### Deep\n\nB\n\n");
    assert_eq!(body(&t, &path(1)), "C [[First]]\n");
    assert_eq!(
        body(&t, OTHER),
        "[[All of it]] [[Second]] [[First#Deep|d]]\n"
    );
    let parent = k.read(INTO).unwrap().meta.id;
    assert!(parent.is_some());
    assert_eq!(k.read(&path(0)).unwrap().meta.parent, parent);
    assert!(k.undo_session(&s.id, NOW).unwrap().conflict.is_none());
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn locks_sub_pages_and_other_kinds_are_refused_whoever_asks() {
    let (t, k, s) = open();
    two_pages(&t, &k);
    let refused = |op: &AgentOp, says: &str| {
        let err = k.agent_run(&s, op, NOW).unwrap_err().to_string();
        assert!(err.contains(says), "{err}");
    };
    refused(&merge(INTO, &[]), "at least one");
    refused(&merge(INTO, &[INTO]), "into itself");
    refused(
        &merge(INTO, &["journal/2026/2026-09-23.md"]),
        "journal note",
    );
    refused(
        &merge("projects/photo-organiser/_project.md", &[PART]),
        "project note",
    );
    let child = page(&k, "Child", None, Some(PART));
    refused(&merge(INTO, &[PART]), "has sub-pages");
    k.trash(&Actor::Human, &child.meta.path, NOW).unwrap();
    // A locked page that links to what would move holds it where it is.
    let locked = text_of(&t, OTHER).replacen("---\n", "---\nlocked: true\n", 1);
    fs::write(t.vault.root().join(OTHER), locked).unwrap();
    k.reindex().unwrap();
    refused(&merge(INTO, &[PART]), "locked");
    refused(&merge(INTO, &[OTHER]), "locked");
    refused(&split_op(OTHER), "locked");
}

#[test]
fn review_mode_keeps_both_for_the_person_and_the_trash_limit_counts_a_merge() {
    let (t, k, s) = open();
    two_pages(&t, &k);
    set_mode(&k, AgentMode::Review);
    let id = pending(k.agent_run(&s, &merge(INTO, &[PART]), NOW).unwrap());
    assert!(t.vault.root().join(PART).exists());
    k.accept_proposal(&id, "me", NOW).unwrap();
    assert!(!t.vault.root().join(PART).exists());
    set_mode(&k, AgentMode::Balanced);
    let max = k.config().guardrails.max_trash_per_session as usize;
    let many: Vec<String> = (0..=max)
        .map(|n| {
            let path = format!("library/bit-{n}.md");
            write(&t, &k, &path, &format!("Bit {n}"), "x\n");
            path
        })
        .collect();
    let many: Vec<&str> = many.iter().map(String::as_str).collect();
    pending(k.agent_run(&s, &merge(INTO, &many), NOW).unwrap());
}

#[test]
fn notes_that_say_the_same_are_found_in_a_project_and_around_one_note() {
    let (t, k, _s) = open();
    let body = "The ferry leaves at nine from the old harbour, and the tickets are sold on board. Bring cash, a coat and something to read, as the crossing takes two hours when the sea is calm.\n";
    write(&t, &k, INTO, "Crossing", body);
    write(
        &t,
        &k,
        PART,
        "The ferry",
        &format!("{body}\nAsk about bikes.\n"),
    );
    write(&t, &k, OTHER, "Something else", "Nothing of that.\n");
    let ours = |a: &str| [INTO, PART].contains(&a);
    let all = k.duplicates(None, None).unwrap();
    assert!(all.iter().any(|f| ours(&f.a) && ours(&f.b)), "{all:?}");
    let near = k.duplicates(None, Some(INTO)).unwrap();
    assert!(near.iter().any(|f| f.a == PART || f.b == PART));
    assert!(!near.iter().any(|f| f.a == OTHER || f.b == OTHER));
    assert!(
        k.duplicates(Some("no-such-project"), None)
            .unwrap()
            .is_empty()
    );
}
