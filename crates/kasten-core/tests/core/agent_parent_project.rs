//! A new note with both a `project` and a `parent` is judged by the stricter of
//! the two projects, because the file goes into the parent's folder.

use crate::common;

use std::collections::BTreeMap;
use std::fs;

use common::{NOW, dev_vault};
use kasten_core::agent::{AgentOp, Session, SmartNewFile};
use kasten_core::config_keys::{AgentMode, AgentsConfig, ProjectAgents};
use kasten_core::history::Actor;
use kasten_core::policy::Decision;
use kasten_core::{Kasten, Outcome};

const PARENT: &str = "projects/note-taking-study/pages/p.md";
const PARENT_TEXT: &str = "---\ntitle: Parent\ntype: page\n---\nBody.\n";

/// Vault mode Balanced, the project `note-taking-study` in Review, and a
/// parent page in that project with no `id:` yet.
fn open() -> (common::TempVault, Kasten, Session) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    k.set_plugin_enabled(&Actor::Human, "smart", true, NOW)
        .unwrap();
    fs::write(t.vault.root().join(PARENT), PARENT_TEXT).unwrap();
    k.reindex().unwrap();
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(AgentMode::Balanced),
        projects: BTreeMap::from([(
            "note-taking-study".to_owned(),
            ProjectAgents {
                mode: Some(AgentMode::Review),
                ..ProjectAgents::default()
            },
        )]),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
    (t, k, Session::start("claude-code", NOW))
}

fn create_note(project: Option<&str>) -> AgentOp {
    AgentOp::CreateNote {
        note_type: "page".into(),
        title: "Child".into(),
        body: "Text.".into(),
        project: project.map(str::to_owned),
        tags: Vec::new(),
        props: Default::default(),
        parent: Some(PARENT.into()),
        template: None,
    }
}

#[test]
fn a_new_page_under_a_review_parent_waits_whatever_project_it_names() {
    let (t, k, s) = open();
    let outcome = k.agent_run(&s, &create_note(Some("other")), NOW).unwrap();
    assert!(
        matches!(outcome, Outcome::PendingReview { .. }),
        "{outcome:?}"
    );
    // The parent was not given an id, and no child was made.
    let text = fs::read_to_string(t.vault.root().join(PARENT)).unwrap();
    assert_eq!(text, PARENT_TEXT);
    assert!(
        !t.vault
            .root()
            .join("projects/note-taking-study/pages/child.md")
            .exists()
    );
}

#[test]
fn a_new_page_under_a_review_parent_with_no_project_still_waits() {
    let (_t, k, s) = open();
    let outcome = k.agent_run(&s, &create_note(None), NOW).unwrap();
    assert!(matches!(outcome, Outcome::PendingReview { .. }));
}

#[test]
fn a_smart_page_under_a_review_parent_waits_whatever_project_it_names() {
    let (_t, k, s) = open();
    let op = AgentOp::SmartCreate {
        title: "Tool".into(),
        project: Some("other".into()),
        parent: Some(PARENT.into()),
        files: vec![SmartNewFile {
            path: "index.html".into(),
            content: "<p>Hi</p>".into(),
        }],
        reason: None,
        into: None,
        after: None,
    };
    let decision = k.decide(&s, &op, NOW).unwrap();
    assert!(matches!(decision, Decision::Propose(_)), "{decision:?}");
}
