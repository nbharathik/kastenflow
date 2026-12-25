//! Deciding proposals: what is accepted is the change the reviewer saw,
//! merged with edits made since, and each proposal is decided once.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::frontmatter::split;
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome, ProposalPart};

const PLAN: &str = "library/plan.md";

fn open() -> (common::TempVault, Kasten, Session) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let long: String = (0..30)
        .map(|n| format!("Line {n} of the plan with some words.\n"))
        .collect();
    let text = format!("---\ntitle: Plan\n---\n## Keep\n\nShort.\n\n## Details\n\n{long}");
    fs::write(t.vault.path_of(PLAN).unwrap(), text).unwrap();
    k.reindex().unwrap();
    (t, k, Session::start("claude-code", NOW))
}

fn proposed(k: &Kasten, s: &Session, op: &AgentOp) -> String {
    match k.agent_run(s, op, NOW).unwrap() {
        Outcome::PendingReview { proposal, .. } => proposal,
        other => panic!("expected a proposal, got {other:?}"),
    }
}

/// The person's own edit to the plan: `change` applied to its body.
fn edit(k: &Kasten, change: impl Fn(&str) -> String) {
    let note = k.read(PLAN).unwrap();
    let body = change(split(&note.text).body);
    k.save_body(&Actor::Human, PLAN, &body, &note.hash, NOW)
        .unwrap();
    k.commit_edits().unwrap();
}

#[test]
fn accepting_a_section_change_never_takes_what_was_written_since() {
    let (_t, k, s) = open();
    let wipe = AgentOp::ReplaceSection {
        path: PLAN.into(),
        heading: "Details".into(),
        markdown: "Gone.".into(),
    };
    let id = proposed(&k, &s, &wipe);
    // The person adds to the section the proposal takes out.
    edit(&k, |body| {
        body.replace(
            "Line 29 of the plan with some words.\n",
            "Line 29 of the plan with some words.\nA line I just wrote.\n",
        )
    });
    let _ = k.accept_proposal(&id, "me", NOW);
    let text = k.read(PLAN).unwrap().text;
    assert!(text.contains("A line I just wrote."), "{text}");
}

#[test]
fn accepting_a_section_change_merges_with_edits_elsewhere() {
    let (_t, k, s) = open();
    let wipe = AgentOp::ReplaceSection {
        path: PLAN.into(),
        heading: "Details".into(),
        markdown: "Gone.".into(),
    };
    let id = proposed(&k, &s, &wipe);
    edit(&k, |body| body.replace("Short.", "Short, and edited."));
    k.accept_proposal(&id, "me", NOW).unwrap();
    let text = k.read(PLAN).unwrap().text;
    assert!(text.contains("Short, and edited."), "{text}");
    assert!(text.contains("## Details\n\nGone.\n"), "{text}");
    assert!(!text.contains("Line 3 of"), "{text}");
}

/// A full rewrite with two separate changes: its text, and the body it was written against.
fn rewrite_with_two_changes(k: &Kasten, s: &Session) -> (String, String) {
    let body = split(&k.read(PLAN).unwrap().text).body.to_owned();
    let whole = body.replace("Short.", "Short, rewritten.").replace(
        "Line 29 of the plan with some words.",
        "Line 29, rewritten.",
    );
    let rewrite = AgentOp::Edit {
        path: PLAN.into(),
        body: whole,
        base: body.clone(),
        reason: None,
    };
    (proposed(k, s, &rewrite), body)
}

#[test]
fn some_of_a_rewrites_changes_can_be_kept_and_the_rest_left_out() {
    let (_t, k, s) = open();
    let (id, body) = rewrite_with_two_changes(&k, &s);
    // The person keeps the first change and undoes the second.
    let kept = body.replace("Short.", "Short, rewritten.");
    k.accept_proposal_hunks(&id, "me", &kept, NOW).unwrap();
    let text = k.read(PLAN).unwrap().text;
    assert!(text.contains("Short, rewritten."), "{text}");
    assert!(
        text.contains("Line 29 of the plan with some words."),
        "{text}"
    );
    assert!(!text.contains("Line 29, rewritten."), "{text}");
    assert!(k.proposals().unwrap().is_empty());
}

#[test]
fn keeping_part_of_a_change_still_stops_at_a_locked_note() {
    let (t, k, s) = open();
    let (id, body) = rewrite_with_two_changes(&k, &s);
    let path = t.vault.path_of(PLAN).unwrap();
    let text =
        fs::read_to_string(&path)
            .unwrap()
            .replacen("title: Plan", "title: Plan\nlocked: true", 1);
    fs::write(&path, text).unwrap();
    k.reindex().unwrap();
    let kept = body.replace("Short.", "Short, rewritten.");
    let err = k.accept_proposal_hunks(&id, "me", &kept, NOW).unwrap_err();
    assert!(err.to_string().contains("locked"), "{err}");
    assert!(!fs::read_to_string(&path).unwrap().contains("rewritten"));
    assert_eq!(k.proposals().unwrap().len(), 1);
}

#[test]
fn keeping_part_of_a_change_never_overwrites_what_was_written_on_the_same_lines_since() {
    let (_t, k, s) = open();
    let (id, body) = rewrite_with_two_changes(&k, &s);
    edit(&k, |b| b.replace("Short.", "Short, and mine."));
    let kept = body.replace("Short.", "Short, rewritten.");
    let err = k.accept_proposal_hunks(&id, "me", &kept, NOW).unwrap_err();
    assert!(err.to_string().contains("same lines"), "{err}");
    let text = k.read(PLAN).unwrap().text;
    assert!(text.contains("Short, and mine."), "{text}");
    assert_eq!(k.proposals().unwrap().len(), 1, "it still waits");
}

#[test]
fn only_a_change_to_a_pages_text_can_be_kept_in_part() {
    let (_t, k, s) = open();
    // A schema always waits for review, and is not text of a page.
    let schema = AgentOp::TagSchema {
        tag: "trip".into(),
        schema: serde_json::json!({"properties": [{"key": "stage", "type": "select", "options": ["Idea"]}]}),
    };
    let id = proposed(&k, &s, &schema);
    let err = k
        .accept_proposal_hunks(&id, "me", "anything", NOW)
        .unwrap_err();
    assert!(err.to_string().contains("text of a page"), "{err}");
    assert_eq!(k.proposals().unwrap().len(), 1);
}

#[test]
fn a_proposal_accepted_twice_at_once_is_applied_once() {
    let (_t, k, s) = open();
    let mut config = k.config();
    config.guardrails.max_notes_per_session_10min = 0;
    k.set_config(config).unwrap();
    let add = AgentOp::Append {
        path: PLAN.into(),
        markdown: "Added once.".into(),
        heading: None,
    };
    let id = proposed(&k, &s, &add);
    let start = std::sync::Barrier::new(2);
    let accepted: Vec<bool> = std::thread::scope(|scope| {
        let runs: Vec<_> = (0..2)
            .map(|_| {
                let (k, id, start) = (&k, &id, &start);
                scope.spawn(move || {
                    start.wait();
                    k.accept_proposal(id, "me", NOW).is_ok()
                })
            })
            .collect();
        runs.into_iter().map(|run| run.join().unwrap()).collect()
    });
    assert_eq!(accepted.iter().filter(|ok| **ok).count(), 1);
    let text = k.read(PLAN).unwrap().text;
    assert_eq!(text.matches("Added once.").count(), 1, "{text}");
}

const THREE: &str = "First.\n\nSecond.\n\nThird.\n\nLast.\n";
const PROPOSED: &str = "First, better.\n\nSecond, better.\n\nThird, better.\n\nLast.\n";

/// A page of short paragraphs with three separate changes proposed to it.
fn three_changes(k: &Kasten, s: &Session) -> String {
    edit(k, |_| THREE.to_owned());
    let rewrite = AgentOp::Edit {
        path: PLAN.into(),
        body: PROPOSED.into(),
        base: THREE.into(),
        reason: Some("Plainer words".into()),
    };
    proposed(k, s, &rewrite)
}

fn body_of(k: &Kasten) -> String {
    split(&k.read(PLAN).unwrap().text).body.to_owned()
}

/// What still waits: the text the proposal is against, and the text it asks for.
fn waiting(k: &Kasten) -> (String, String) {
    let list = k.proposals().unwrap();
    assert_eq!(list.len(), 1);
    let AgentOp::Edit { body, base, .. } = &list[0].op else {
        panic!("a text change");
    };
    // The op is what the command line and a whole acceptance run: it says the same.
    assert_eq!(Some(body), list[0].after.as_ref());
    assert_eq!(Some(base), list[0].before.as_ref());
    (base.clone(), body.clone())
}

fn part<'a>(base: &'a str, body: Option<&'a str>, rest: Option<&'a str>) -> ProposalPart<'a> {
    ProposalPart { base, body, rest }
}

fn archived(t: &common::TempVault, id: &str) -> serde_json::Value {
    let path = t
        .vault
        .root()
        .join(format!(".kasten/proposals/archive/{id}.json"));
    serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
}

#[test]
fn a_change_is_decided_one_part_after_another() {
    let (t, k, s) = open();
    let id = three_changes(&k, &s);
    // The first is kept.
    let one = THREE.replace("First.", "First, better.");
    let done = k
        .settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap();
    assert_eq!(body_of(&k), one);
    assert_eq!(waiting(&k), (one.clone(), PROPOSED.to_owned()));
    assert!(done.commit.is_some() && done.decision.is_some());
    assert_eq!(done.waits.unwrap().id, id);
    // The second is left out: the page is not written.
    let rest = PROPOSED.replace("Second, better.", "Second.");
    let done = k
        .settle_proposal_part(&id, "me", &part(&one, None, Some(&rest)), NOW)
        .unwrap();
    assert_eq!(body_of(&k), one);
    assert!(done.commit.is_none() && done.note.is_none());
    assert_eq!(waiting(&k), (one.clone(), rest.clone()));
    // The last is kept, and nothing is left.
    let done = k
        .settle_proposal_part(&id, "me", &part(&one, Some(&rest), None), NOW)
        .unwrap();
    assert_eq!(body_of(&k), rest);
    assert!(done.waits.is_none());
    assert!(k.proposals().unwrap().is_empty());
    assert_eq!(archived(&t, &id)["status"], "accepted");
    // It is decided: nothing more can be done with it.
    assert!(
        k.settle_proposal_part(&id, "me", &part(&rest, Some("Other.\n"), None), NOW)
            .is_err()
    );
    assert_eq!(body_of(&k), rest);
}

#[test]
fn a_proposal_counts_as_accepted_only_when_something_of_it_was_kept() {
    let (t, k, s) = open();
    let id = three_changes(&k, &s);
    let one = THREE.replace("First.", "First, better.");
    k.settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap();
    k.settle_proposal_part(&id, "me", &part(&one, None, None), NOW)
        .unwrap();
    assert_eq!(archived(&t, &id)["status"], "accepted");
    assert_eq!(body_of(&k), one);

    let (t, k, s) = open();
    let id = three_changes(&k, &s);
    k.settle_proposal_part(&id, "me", &part(THREE, None, None), NOW)
        .unwrap();
    assert_eq!(archived(&t, &id)["status"], "rejected");
    assert_eq!(body_of(&k), THREE);
}

#[test]
fn a_part_that_is_kept_goes_together_with_what_was_written_elsewhere_meanwhile() {
    let (_t, k, s) = open();
    let id = three_changes(&k, &s);
    edit(&k, |b| b.replace("Last.", "Last, and mine."));
    let one = THREE.replace("First.", "First, better.");
    k.settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap();
    let mine = one.replace("Last.", "Last, and mine.");
    assert_eq!(body_of(&k), mine);
    // What still waits knows of it too, so keeping the rest never takes it out.
    let rest = PROPOSED.replace("Last.", "Last, and mine.");
    assert_eq!(waiting(&k), (mine, rest.clone()));
    k.accept_proposal(&id, "me", NOW).unwrap();
    assert_eq!(body_of(&k), rest);
}

#[test]
fn a_part_is_refused_where_the_same_words_changed_meanwhile() {
    let (_t, k, s) = open();
    let id = three_changes(&k, &s);
    let mine = THREE.replace("First.", "First, and mine.");
    edit(&k, |_| mine.clone());
    let one = THREE.replace("First.", "First, better.");
    let err = k
        .settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap_err();
    assert!(err.to_string().contains("same lines"), "{err}");
    assert_eq!(body_of(&k), mine);
    assert_eq!(waiting(&k), (THREE.to_owned(), PROPOSED.to_owned()));
}

#[test]
fn a_part_kept_just_before_a_crash_is_not_put_in_twice() {
    let (_t, k, s) = open();
    let id = three_changes(&k, &s);
    // The page was written and the proposal was not: it is asked for again.
    let added = format!("New on top.\n\n{THREE}");
    let whole = format!("New on top.\n\n{PROPOSED}");
    edit(&k, |_| added.clone());
    k.settle_proposal_part(&id, "me", &part(THREE, Some(&added), Some(&whole)), NOW)
        .unwrap();
    assert_eq!(body_of(&k), added);
    assert_eq!(waiting(&k), (added, whole));
}

#[test]
fn a_kept_part_and_a_part_left_out_can_be_taken_back() {
    let (_t, k, s) = open();
    let id = three_changes(&k, &s);
    let before = k.read(PLAN).unwrap().text;
    let one = THREE.replace("First.", "First, better.");
    let kept = k
        .settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap();
    k.undo_commit(&kept.commit.unwrap(), NOW).unwrap();
    assert_eq!(k.read(PLAN).unwrap().text, before);
    // Its decision goes back too, and the change waits again as it did.
    k.undo_commit(&kept.decision.unwrap(), NOW).unwrap();
    assert_eq!(waiting(&k), (THREE.to_owned(), PROPOSED.to_owned()));
    // So does the last of it, from the archive.
    let gone = k
        .settle_proposal_part(&id, "me", &part(THREE, None, None), NOW)
        .unwrap();
    assert!(k.proposals().unwrap().is_empty());
    k.undo_commit(&gone.decision.unwrap(), NOW).unwrap();
    assert_eq!(waiting(&k), (THREE.to_owned(), PROPOSED.to_owned()));
}

#[test]
fn undoing_the_agents_session_takes_back_the_parts_kept_whatever_was_decided_since() {
    let (_t, k, s) = open();
    let id = three_changes(&k, &s);
    let one = THREE.replace("First.", "First, better.");
    let two = one.replace("Third.", "Third, better.");
    k.settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap();
    k.settle_proposal_part(&id, "me", &part(&one, Some(&two), Some(PROPOSED)), NOW)
        .unwrap();
    k.settle_proposal_part(&id, "me", &part(&two, None, None), NOW)
        .unwrap();
    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(body_of(&k), THREE);

    // With some of it still waiting, that goes too.
    let (_t, k, s) = open();
    let id = three_changes(&k, &s);
    k.settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap();
    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(body_of(&k), THREE);
    assert!(k.proposals().unwrap().is_empty());
}

#[test]
fn a_part_never_reaches_a_locked_page_and_only_a_pages_text_has_parts() {
    let (t, k, s) = open();
    let id = three_changes(&k, &s);
    let path = t.vault.path_of(PLAN).unwrap();
    let text =
        fs::read_to_string(&path)
            .unwrap()
            .replacen("title: Plan", "title: Plan\nlocked: true", 1);
    fs::write(&path, &text).unwrap();
    k.reindex().unwrap();
    let one = THREE.replace("First.", "First, better.");
    let err = k
        .settle_proposal_part(&id, "me", &part(THREE, Some(&one), Some(PROPOSED)), NOW)
        .unwrap_err();
    assert!(err.to_string().contains("locked"), "{err}");
    assert_eq!(fs::read_to_string(&path).unwrap(), text);
    assert_eq!(waiting(&k), (THREE.to_owned(), PROPOSED.to_owned()));

    let (_t, k, s) = open();
    let schema = AgentOp::TagSchema {
        tag: "trip".into(),
        schema: serde_json::json!({"properties": [{"key": "stage", "type": "select", "options": ["Idea"]}]}),
    };
    let deck = AgentOp::Trash {
        path: PLAN.into(),
        reason: None,
    };
    let mut config = k.config();
    config.guardrails.max_trash_per_session = 0;
    k.set_config(config).unwrap();
    for op in [schema, deck] {
        let id = proposed(&k, &s, &op);
        let err = k
            .settle_proposal_part(&id, "me", &part("", Some("anything"), None), NOW)
            .unwrap_err();
        assert!(err.to_string().contains("text of a page"), "{err}");
    }
    assert_eq!(k.proposals().unwrap().len(), 2);
}
