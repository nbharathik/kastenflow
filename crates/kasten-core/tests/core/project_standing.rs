//! How a project stands, in one sentence: a line under "Updates" on its page
//! and the health to match, in one commit; read back for the hub; and only
//! proposed by an agent.

use std::fs;

use crate::change_sets::open;
use crate::common::NOW;
use crate::structure::pending;
use crate::structure_agent::{batch, set_mode};
use kasten_core::agent::AgentOp;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Kasten, ProjectSummary, StandingInput};
use serde_json::Value;

const PAGE: &str = "projects/note-taking-study/_project.md";
const DAY: &str = "2026-10-08";
const HEAD: &str = "---\ntitle: Note-taking study\ntype: project\nodd:   kept  \n---\n";

fn cases() -> Value {
    let file = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../fixtures/projects/standing.json"
    );
    serde_json::from_str(&fs::read_to_string(file).unwrap()).unwrap()
}

fn list<'a>(cases: &'a Value, key: &str) -> &'a Vec<Value> {
    cases[key].as_array().unwrap()
}

fn say(state: &str, text: &str) -> StandingInput {
    StandingInput {
        state: state.into(),
        text: text.into(),
    }
}

/// Puts `text` on the project's page as another program would.
fn put(k: &Kasten, root: &std::path::Path, text: &str) {
    fs::write(root.join(PAGE), text).unwrap();
    k.rescan(NOW.millis).unwrap();
    k.commit_external().unwrap();
}

fn summary(k: &Kasten) -> ProjectSummary {
    k.project_summaries(DAY)
        .unwrap()
        .into_iter()
        .find(|p| p.path == PAGE)
        .unwrap()
}

#[test]
fn reads_the_newest_line_of_every_shared_case() {
    let (t, k, _) = open();
    for case in list(&cases(), "read") {
        let body = case["body"].as_str().unwrap();
        fs::write(t.vault.root().join(PAGE), format!("{HEAD}{body}")).unwrap();
        k.outside_changes(&[PAGE.to_owned()], NOW.millis);
        let found = serde_json::to_value(summary(&k).standing).unwrap();
        assert_eq!(found, case["standing"], "{}", case["why"]);
        // Kept rows and a full read say the same.
        let fresh = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(summary(&fresh), summary(&k), "{}", case["why"]);
    }
}

#[test]
fn adds_a_line_to_every_shared_page_and_undo_gives_the_page_back() {
    let (t, k, _) = open();
    let file = t.vault.root().join(PAGE);
    for case in list(&cases(), "add") {
        let why = &case["why"];
        let body = case["body"].as_str().unwrap();
        let eol = if body.contains("\r\n") { "\r\n" } else { "\n" };
        let before = format!("{}{body}", HEAD.replace('\n', eol));
        put(&k, t.vault.root(), &before);
        let input = say(
            case["state"].as_str().unwrap(),
            case["text"].as_str().unwrap(),
        );
        let count = k.log(None, 1000).unwrap().len();
        let done = k
            .project_standing(&Actor::Human, PAGE, &input, DAY, NOW)
            .unwrap();
        let after = fs::read_to_string(&file).unwrap();
        assert!(
            after.ends_with(case["after"].as_str().unwrap()),
            "{why}: {after}"
        );
        assert!(
            after.contains(&format!("{eol}odd:   kept  {eol}")),
            "{why}: {after}"
        );
        assert_eq!(k.log(None, 1000).unwrap().len(), count + 1, "{why}");
        k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), before, "{why}");
    }
}

#[test]
fn what_cannot_be_written_is_refused_and_nothing_changes() {
    let (t, k, _) = open();
    let file = t.vault.root().join(PAGE);
    for case in list(&cases(), "refused") {
        let before = format!("{HEAD}{}", case["body"].as_str().unwrap());
        put(&k, t.vault.root(), &before);
        let input = say(
            case["state"].as_str().unwrap(),
            case["text"].as_str().unwrap(),
        );
        let told = k.project_standing(&Actor::Human, PAGE, &input, DAY, NOW);
        assert!(told.is_err(), "{}", case["why"]);
        assert_eq!(fs::read_to_string(&file).unwrap(), before);
    }
    let fine = say("On track", "Yes");
    let long = say("On track", &"é".repeat(301));
    for (page, input, day) in [
        (PAGE, &long, DAY),
        (PAGE, &fine, "2026-02-30"),
        (
            "projects/note-taking-study/pages/report-draft.md",
            &fine,
            DAY,
        ),
    ] {
        assert!(
            k.project_standing(&Actor::Human, page, input, day, NOW)
                .is_err()
        );
    }
}

#[test]
fn the_health_follows_and_the_same_words_again_write_nothing() {
    let (_t, k, _) = open();
    for (state, health) in [
        ("On track", "On track"),
        ("At risk", "At risk"),
        ("Stuck", "Blocked"),
    ] {
        k.project_standing(&Actor::Human, PAGE, &say(state, "Because"), DAY, NOW)
            .unwrap();
        let now = summary(&k);
        assert_eq!(now.health.as_deref(), Some(health));
        assert_eq!(now.standing.unwrap().state.as_deref(), Some(state));
    }
    let count = k.log(None, 1000).unwrap().len();
    let again = k
        .project_standing(&Actor::Human, PAGE, &say("Stuck", "Because"), DAY, NOW)
        .unwrap();
    assert_eq!(again.commit, None);
    assert_eq!(k.log(None, 1000).unwrap().len(), count);
}

#[test]
fn an_agent_only_proposes_one() {
    let (t, k, s) = open();
    let file = t.vault.root().join(PAGE);
    let before = fs::read_to_string(&file).unwrap();
    let op = AgentOp::ProjectStanding {
        path: PAGE.into(),
        standing: say("Stuck", "No venue yet"),
        day: DAY.into(),
    };
    for mode in [AgentMode::Balanced, AgentMode::Review] {
        set_mode(&k, mode);
        let id = pending(k.agent_run(&s, &op, NOW).unwrap());
        assert_eq!(fs::read_to_string(&file).unwrap(), before, "{mode:?}");
        let held = k.proposals().unwrap().remove(0);
        assert!(
            held.diff.contains("stands: Stuck: No venue yet"),
            "{}",
            held.diff
        );
        k.reject_proposal(&id, "me", NOW).unwrap();
    }
    let id = pending(k.agent_run(&s, &op, NOW).unwrap());
    k.accept_proposal(&id, "me", NOW).unwrap();
    let standing = summary(&k).standing.unwrap();
    assert_eq!(standing.text, "No venue yet");
    // In a batch it makes the whole batch wait.
    let id = pending(k.agent_run(&s, &batch(vec![op.clone()]), NOW).unwrap());
    k.reject_proposal(&id, "me", NOW).unwrap();
    // What could never be written is refused at once, not queued; so is a locked page.
    let bad = AgentOp::ProjectStanding {
        path: PAGE.into(),
        standing: say("Fine", "Yes"),
        day: DAY.into(),
    };
    assert!(k.agent_run(&s, &bad, NOW).is_err());
    k.set_meta(&Actor::Human, PAGE, "locked", Some("true"), NOW)
        .unwrap();
    assert!(k.agent_run(&s, &op, NOW).is_err());
    assert!(k.proposals().unwrap().is_empty());
}
