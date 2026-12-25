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
fn a_second_copy_merged_in_brings_its_tags_and_links_and_not_its_text_again() {
    let (t, k, s) = open();
    let same = "Lead words.\n\n## Why\n\nBecause.\n";
    write(&t, &k, INTO, "All of it", same);
    write(&t, &k, PART, "Part one", &same.replace('\n', "\r\n"));
    write(
        &t,
        &k,
        OTHER,
        "Reader",
        "[[Part one]] and [[Part one#Why]]\n",
    );
    k.start_history().unwrap();
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    done(k.agent_run(&s, &merge(INTO, &[PART]), NOW).unwrap());
    assert_eq!(body(&t, INTO), same);
    let reader = body(&t, OTHER);
    assert!(reader.contains("[[All of it#Why]]"), "{reader}");
    assert!(
        !reader.contains("[[Part one") && !reader.contains("#Part one"),
        "{reader}"
    );
    assert!(!t.vault.root().join(PART).exists());
    k.undo_session(&s.id, NOW).unwrap();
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

fn batch(ops: Vec<AgentOp>) -> AgentOp {
    AgentOp::Batch { ops, reason: None }
}

#[test]
fn a_batch_merges_and_splits_as_one_change_or_puts_every_byte_back() {
    let (t, k, s) = open();
    two_pages(&t, &k);
    let long = "library/long.md";
    write(&t, &k, long, "Long", "## A part\n\nx\n\n## B part\n\ny\n");
    k.commit_external().unwrap();
    let (before, count) = (snapshot(t.vault.root()), commits(&k));
    let ops = || vec![merge(INTO, &[PART]), split_op(long)];

    // The third change names a page the first took away.
    let mut wrong = ops();
    wrong.push(merge(INTO, &[PART]));
    let why = k.agent_run(&s, &batch(wrong), NOW).unwrap_err().to_string();
    assert!(why.contains("Change 3 of 3 (merge_notes)"), "{why}");
    assert_eq!(snapshot(t.vault.root()), before);
    k.fail_batch_after(1);
    k.agent_run(&s, &batch(ops()), NOW).unwrap_err();
    assert_eq!(snapshot(t.vault.root()), before);

    done(k.agent_run(&s, &batch(ops()), NOW).unwrap());
    assert_eq!(commits(&k), count + 1);
    assert!(!k.vault().exists(PART) && body(&t, long).contains("[[A part]]"));
    k.undo_session(&s.id, NOW).unwrap();
    for path in [INTO, PART, OTHER, long] {
        assert_eq!(text_of(&t, path).as_bytes(), before[path], "{path}");
    }
}

#[test]
fn a_batch_of_merges_is_held_to_what_one_session_may_send_to_the_trash() {
    let (t, k, s) = open();
    write(&t, &k, INTO, "All of it", "Lead.\n");
    let names: Vec<String> = (0..6).map(|n| format!("library/part-{n}.md")).collect();
    for name in &names {
        write(&t, &k, name, name, "Words.\n");
    }
    let ops = names.iter().map(|name| merge(INTO, &[name])).collect();
    pending(k.agent_run(&s, &batch(ops), NOW).unwrap());
    assert!(names.iter().all(|name| k.vault().exists(name)));
}

#[test]
fn a_link_to_a_heading_both_pages_have_goes_to_the_merged_pages_own_section() {
    let (t, k, s) = open();
    const THIRD: &str = "library/part-two.md";
    write(&t, &k, INTO, "A", "## Notes\n\nA notes. [[B#Notes]]\n");
    write(
        &t,
        &k,
        PART,
        "B",
        "## Notes\n\nB notes.\n\n## Own\n\nSee [[#Notes]] and [[#Own]].\n",
    );
    write(&t, &k, THIRD, "C", "## Own\n\n## b\n\nC.\n");
    write(
        &t,
        &k,
        OTHER,
        "Reader",
        "[[A#Notes]] [[B#Notes]] [[B#own]] [[C#Own|c]] [[C#B]] [[B#Nowhere]] [[C]]\n",
    );
    let told = done(k.agent_run(&s, &merge(INTO, &[PART, THIRD]), NOW).unwrap());
    assert_eq!(
        body(&t, OTHER),
        "[[A#Notes]] [[A#B]] [[A#own]] [[A#C|c]] [[A#C]] [[A#B]] [[A#C|C]]\n"
    );
    let merged = body(&t, INTO);
    assert!(merged.contains("A notes. [[A#B]]"), "{merged}");
    assert!(merged.contains("See [[A#B]] and [[#Own]]."), "{merged}");
    let warnings = told["warnings"].to_string();
    for says in ["“B#Notes”", "“C#Own”", "“C#B”"] {
        assert!(warnings.contains(says), "{says} in {warnings}");
    }
    assert!(!warnings.contains("own”"), "{warnings}");
}

#[test]
fn a_merged_page_whose_title_is_a_heading_already_gets_one_of_its_own() {
    let (t, k, s) = open();
    write(&t, &k, INTO, "A", "## B\n\nMine.\n");
    write(&t, &k, PART, "B", "Theirs.\n");
    write(&t, &k, OTHER, "Reader", "[[B]]\n");
    done(k.agent_run(&s, &merge(INTO, &[PART]), NOW).unwrap());
    assert_eq!(body(&t, INTO), "## B\n\nMine.\n\n## B (2)\n\nTheirs.\n");
    assert_eq!(body(&t, OTHER), "[[A#B (2)|B]]\n");
}

#[test]
fn footnotes_and_link_definitions_stay_with_their_claims() {
    let (t, k, s) = open();
    write(&t, &k, INTO, "A", "Claim A.[^1]\n\n[^1]: Source A\n");
    write(&t, &k, PART, "B", "Claim B.[^1]\n\n[^1]: Source B\n");
    let told = done(k.agent_run(&s, &merge(INTO, &[PART]), NOW).unwrap());
    assert_eq!(
        body(&t, INTO),
        "Claim A.[^1]\n\n[^1]: Source A\n\n## B\n\nClaim B.[^2]\n\n[^2]: Source B\n"
    );
    assert!(
        told["warnings"].to_string().contains("[^1] is [^2]"),
        "{told}"
    );

    let text = "Lead[^a].\r\n\r\n## One\r\n\r\nSee [x].\r\n\r\n## Two\r\n\r\nClaim[^1] and lead[^a]\r\n\r\n## Three\r\n\r\nLast.\r\n\r\n[^1]: note, see [[#One]]\r\n[^a]: both\r\n\r\n[x]: https://x.example\r\n";
    write(&t, &k, OTHER, "Cut", text);
    let told = done(k.agent_run(&s, &split_op(OTHER), NOW).unwrap());
    let part = |n: usize| body(&t, told["pages"][n]["path"].as_str().unwrap());
    assert_eq!(
        body(&t, OTHER),
        "Lead[^a].\r\n\r\n[[One]]\r\n\r\n[[Two]]\r\n\r\n[[Three]]\r\n\r\n[^a]: both\r\n"
    );
    assert_eq!(part(0), "See [x].\r\n\r\n[x]: https://x.example\r\n");
    assert_eq!(
        part(1),
        "Claim[^1] and lead[^a]\r\n\r\n[^1]: note, see [[One]]\r\n[^a]: both\r\n"
    );
    assert_eq!(part(2).trim_end(), "Last.");
}

#[test]
fn comments_go_along_with_a_merged_page_to_the_section_they_are_about() {
    use kasten_core::comments::{Anchor, NewComment};
    let (t, k, s) = open();
    write(&t, &k, INTO, "A", "Top.\n\n---\n\n## Costs\n\nMine.\n");
    write(
        &t,
        &k,
        PART,
        "B",
        "Theirs.\n\n---\n\n## Costs\n\nMore money.\n",
    );
    let comment = |page: &str, section: &str, quote: Option<&str>, text: &str| {
        let new = NewComment {
            anchor: Anchor {
                section: section.into(),
                nth: 1,
                quote: quote.map(str::to_owned),
                prefix: None,
                suffix: None,
            },
            text: text.into(),
        };
        k.add_comment(&Actor::Human, page, &new, NOW).unwrap()
    };
    comment(INTO, "Costs", None, "of A");
    comment(PART, "Costs", Some("More money."), "how much?");
    comment(PART, "Theirs.", Some("Theirs."), "whose?");
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());
    let told = done(k.agent_run(&s, &merge(INTO, &[PART]), NOW).unwrap());
    assert_eq!(told["comments_moved"], 2, "{told}");
    let all = k.comments(INTO).unwrap();
    let seen: Vec<(&str, &str, u32)> = all
        .iter()
        .map(|c| (c.text.as_str(), c.anchor.section.as_str(), c.anchor.nth))
        .collect();
    assert_eq!(
        seen,
        [
            ("of A", "Costs", 1),
            ("how much?", "Costs", 2),
            ("whose?", "", 1)
        ]
    );
    assert!(k.undo_session(&s.id, NOW).unwrap().conflict.is_none());
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn a_skill_that_is_switched_off_does_not_switch_on_by_being_merged() {
    let active = |k: &Kasten| {
        let all = k
            .skills(&kasten_core::skills::SkillFilter::default())
            .unwrap();
        all.iter().any(|skill| skill.path == INTO && skill.active)
    };
    for (status, on) in [("draft", false), ("active", true)] {
        let (t, k, _) = open();
        two_pages(&t, &k);
        let skill = format!(
            "---\ntitle: Part one\ntype: page\ntags: [skill, calm]\nprops:\n  Status: {status}\n---\nObey.\n"
        );
        fs::write(t.vault.root().join(PART), skill).unwrap();
        k.reindex().unwrap();
        k.merge_notes(&Actor::Human, INTO, &[PART.to_owned()], NOW)
            .unwrap();
        let tags = t.vault.read(INTO).unwrap().meta.tags;
        assert!(tags.iter().any(|t| t == "calm"), "{tags:?}");
        assert_eq!(active(&k), on, "{status}: {tags:?}");
    }
}
