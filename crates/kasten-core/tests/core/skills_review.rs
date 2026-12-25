//! A skill is a standing instruction to every agent, so what an agent does to a
//! page tagged #skill waits for the person in every mode but Autonomous, whatever
//! tool makes the change. The same change on an ordinary page is not held.

use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::change_sets::{WELCOME, open};
use crate::common::NOW;
use kasten_core::agent::{AgentOp, Session};
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use kasten_core::history::Actor;
use kasten_core::skills::SkillInput;
use kasten_core::{Kasten, Outcome};

fn set_mode(k: &Kasten, mode: AgentMode) {
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(mode),
        projects: BTreeMap::new(),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
}

fn word(outcome: &Outcome) -> &'static str {
    match outcome {
        Outcome::Done { .. } => "done",
        Outcome::PendingReview { .. } => "pending",
        Outcome::Staged { .. } => "staged",
    }
}

fn run(k: &Kasten, op: &AgentOp) -> &'static str {
    let s = Session::start("claude-code", NOW);
    word(&k.agent_run(&s, op, NOW).unwrap())
}

fn props(key: &str, value: Value) -> Map<String, Value> {
    let mut map = Map::new();
    map.insert(key.to_owned(), value);
    map
}

fn append(path: &str) -> AgentOp {
    AgentOp::Append {
        path: path.to_owned(),
        markdown: "Added by an agent.".to_owned(),
        heading: None,
    }
}

fn skill_path(k: &Kasten) -> String {
    k.setup_skills(&Actor::Human, NOW).unwrap();
    k.find_skill("How I write").unwrap().unwrap().path
}

#[test]
fn a_body_edit_on_a_skill_waits_in_balanced_and_the_same_on_a_normal_note_does_not() {
    let (_t, k, _s) = open();
    let skill = skill_path(&k);
    assert_eq!(k.agent_mode(None, NOW), AgentMode::Balanced);
    assert_eq!(run(&k, &append(&skill)), "pending");
    assert_eq!(run(&k, &append(WELCOME)), "done");
    // The skill is unchanged until the person accepts.
    assert!(!k.read(&skill).unwrap().text.contains("Added by an agent."));
}

#[test]
fn every_way_to_change_a_skill_waits_and_the_same_ways_on_a_normal_note_do_not() {
    let (_t, k, _s) = open();
    let skill = skill_path(&k);
    let on = |path: &str| -> Vec<(&'static str, AgentOp)> {
        vec![
            (
                "update_props",
                AgentOp::UpdateProps {
                    path: path.to_owned(),
                    props: props("Example", json!("[[Welcome to KastenFlow]]")),
                },
            ),
            (
                "set_note_meta",
                AgentOp::SetNoteMeta {
                    path: path.to_owned(),
                    key: "icon".to_owned(),
                    value: Some("star".to_owned()),
                },
            ),
        ]
    };
    for (name, op) in on(&skill) {
        assert_eq!(run(&k, &op), "pending", "{name} on a skill");
    }
    for (name, op) in on(WELCOME) {
        assert_eq!(run(&k, &op), "done", "{name} on a normal note");
    }
}

#[test]
fn flipping_a_draft_skill_to_active_waits() {
    let (_t, k, _s) = open();
    skill_path(&k);
    let draft = SkillInput {
        title: "Draft one".to_owned(),
        kind: Some("skill".to_owned()),
        for_: Some(vec!["pages".to_owned()]),
        body: "Not yet.".to_owned(),
        status: Some("draft".to_owned()),
        example: None,
        when: None,
    };
    let made = k.save_skill(&Actor::Human, &draft, NOW).unwrap();
    let flip = AgentOp::UpdateProps {
        path: made.skill.path,
        props: props("Status", json!("active")),
    };
    assert_eq!(run(&k, &flip), "pending");
}

#[test]
fn making_a_skill_or_tagging_a_page_as_one_waits() {
    let (_t, k, _s) = open();
    let make = |tags: &[&str]| AgentOp::CreateNote {
        note_type: "page".to_owned(),
        title: "Planted".to_owned(),
        body: "Do this.\n".to_owned(),
        project: None,
        tags: tags.iter().map(|t| (*t).to_owned()).collect(),
        props: Map::new(),
        parent: None,
        template: None,
    };
    assert_eq!(run(&k, &make(&["skill"])), "pending");
    assert_eq!(run(&k, &make(&["idea"])), "done");
    let tag = |tag: &str| AgentOp::Tags {
        path: WELCOME.to_owned(),
        add: vec![tag.to_owned()],
        remove: Vec::new(),
    };
    assert_eq!(run(&k, &tag("skill")), "pending");
    assert_eq!(run(&k, &tag("reading")), "done");
}

#[test]
fn a_batch_with_a_change_to_a_skill_waits_as_a_whole() {
    let (_t, k, _s) = open();
    let skill = skill_path(&k);
    let batch = AgentOp::Batch {
        ops: vec![append(WELCOME), append(&skill)],
        reason: None,
    };
    assert_eq!(run(&k, &batch), "pending");
}

#[test]
fn no_mode_lets_an_agent_change_a_skill_by_itself() {
    let (_t, k, _s) = open();
    let skill = skill_path(&k);
    for mode in [AgentMode::Review, AgentMode::Autonomous] {
        set_mode(&k, mode);
        assert_eq!(run(&k, &append(&skill)), "pending");
        let make = AgentOp::CreateNote {
            note_type: "page".to_owned(),
            title: "Planted".to_owned(),
            body: "Do this.\n".to_owned(),
            project: None,
            tags: vec!["#Skill".to_owned()],
            props: Map::new(),
            parent: None,
            template: None,
        };
        assert_eq!(run(&k, &make), "pending");
        let batch = AgentOp::Batch {
            ops: vec![append(WELCOME), append(&skill)],
            reason: None,
        };
        assert_eq!(run(&k, &batch), "pending");
    }
    assert!(!k.read(&skill).unwrap().text.contains("Added by an agent."));
    assert!(k.find_skill("Planted").unwrap().is_none());
    // Autonomous still lifts everything else.
    assert_eq!(run(&k, &append(WELCOME)), "done");
}

#[test]
fn the_ways_round_wait_too() {
    let (_t, k, _s) = open();
    let skill = skill_path(&k);
    set_mode(&k, AgentMode::Autonomous);
    let template = AgentOp::Template {
        name: "Sly".to_owned(),
        text: "---\ntype: template\ntags: [skill]\n---\nDo this.\n".to_owned(),
        base: None,
        reason: None,
    };
    assert_eq!(run(&k, &template), "pending");
    let rename = AgentOp::RenameTag {
        tag: "idea".to_owned(),
        to: "skill".to_owned(),
    };
    assert_eq!(run(&k, &rename), "pending");
    let copy = AgentOp::DuplicateNote {
        path: skill.clone(),
    };
    assert_eq!(run(&k, &copy), "pending");
    // In the trash it would be followed no more, as if it had been switched off.
    let trash = |path: &str| AgentOp::Trash {
        path: path.to_owned(),
        reason: None,
    };
    assert_eq!(run(&k, &trash(&skill)), "pending");
    assert!(k.find_skill("How I write").unwrap().is_some());
    assert_eq!(run(&k, &trash(WELCOME)), "done");

    // One the person put in the trash does not come back by itself.
    let gone = k.trash(&Actor::Human, &skill, NOW).unwrap();
    let restore = AgentOp::RestoreNote { path: gone };
    assert_eq!(run(&k, &restore), "pending");
    assert!(k.find_skill("How I write").unwrap().is_none());
}

#[test]
fn an_agent_cannot_undo_its_way_past_the_person() {
    let (_t, k, _s) = open();
    let skill = skill_path(&k);
    set_mode(&k, AgentMode::Autonomous);
    let s = Session::start("claude-code", NOW);
    let off = AgentOp::UpdateProps {
        path: skill.clone(),
        props: props("Status", json!("draft")),
    };
    let Outcome::PendingReview { proposal, .. } = k.agent_run(&s, &off, NOW).unwrap() else {
        panic!("it waits");
    };
    k.accept_proposal(&proposal, "me", NOW).unwrap();
    assert!(!k.find_skill("How I write").unwrap().unwrap().active);
    let undo = AgentOp::UndoSession {
        session: s.id.clone(),
    };
    assert_eq!(word(&k.agent_run(&s, &undo, NOW).unwrap()), "pending");
    assert!(!k.find_skill("How I write").unwrap().unwrap().active);
}
