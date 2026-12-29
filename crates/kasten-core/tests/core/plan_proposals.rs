//! An agent's plan always waits for the person, in every mode, and what is
//! made of it is what they ticked.

use std::collections::BTreeMap;

use kasten_core::agent::{AgentOp, ChangeSet};
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome};
use serde_json::json;

use crate::batch_person::commits;
use crate::change_sets::snapshot;
use crate::common::{NOW, TempVault};
use crate::plan_apply::{at, everything, garden, ids, plan, text};
use crate::structure_agent::set_mode;

fn waiting(k: &Kasten) -> usize {
    k.proposals().unwrap().len()
}

#[test]
fn a_plan_waits_in_every_mode_whichever_way_it_comes() {
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        let (t, k, s) = garden();
        set_mode(&k, mode);
        let before = pages(&t);
        let told = k.propose_plan(&s, plan(everything()), NOW).unwrap();
        assert!(!told.checked.plan.seen.is_empty());
        let op = AgentOp::Organise {
            plan: plan(everything()),
        };
        let Outcome::PendingReview { .. } = k.agent_run(&s, &op, NOW).unwrap() else {
            panic!("a plan was made at once in {mode:?}");
        };
        assert_eq!(waiting(&k), 2);
        assert_eq!(pages(&t), before);
        // Kept as it was checked: with the hash of every page it names.
        for kept in k.proposals().unwrap() {
            let AgentOp::Organise { plan } = kept.op else {
                panic!("not a plan");
            };
            assert!(plan.seen.contains_key(&at("seeds")));
            assert!(kept.diff.contains("Errands"), "{}", kept.diff);
        }
    }
}

#[test]
fn an_agent_never_applies_a_plan_itself() {
    let (_t, k, s) = garden();
    let checked = k.check_plan(&plan(everything())).unwrap();
    let actor = Actor::Agent {
        client: s.client.clone(),
        session: s.id.clone(),
    };
    assert!(
        k.apply_plan(&actor, &checked.plan, &ids(&["tag"]), NOW)
            .is_err()
    );
}

#[test]
fn accepting_makes_what_was_ticked_and_decides_the_proposal() {
    let (t, k, s) = garden();
    let before = text(&t, &at("seeds"));
    let id = k
        .propose_plan(&s, plan(everything()), NOW)
        .unwrap()
        .proposal;
    let done = k
        .accept_plan(&id, &ids(&["tag", "name"]), "Owner", NOW)
        .unwrap();
    assert_eq!(done.made, ids(&["name", "tag"]));
    assert_eq!(waiting(&k), 0);
    assert_eq!(text(&t, &at("seeds")), before);
    let commit = done.commit.unwrap();
    let log = k.log(None, 5).unwrap();
    let made = log.iter().find(|c| c.id == commit).unwrap();
    assert!(
        made.message.contains("Approved-by: Owner"),
        "{}",
        made.message
    );
    assert!(k.accept_plan(&id, &ids(&["tag"]), "Owner", NOW).is_err());
    let undone = k.undo_commit(&commit, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
}

/// The project's pages, which only a plan that was ticked may change.
fn pages(t: &TempVault) -> BTreeMap<String, Vec<u8>> {
    let mut all = snapshot(t.vault.root());
    all.retain(|path, _| !path.starts_with(".kasten/"));
    all
}

#[test]
fn only_accepting_with_ticks_makes_a_plan() {
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        let (t, k, s) = garden();
        set_mode(&k, mode);
        let before = pages(&t);
        let id = k
            .propose_plan(&s, plan(everything()), NOW)
            .unwrap()
            .proposal;
        let err = k.accept_proposal(&id, "Owner", NOW).unwrap_err();
        assert!(err.to_string().contains("ticked in the app"), "{err}");
        assert!(k.accept_proposal_hunks(&id, "Owner", "", NOW).is_err());
        assert_eq!(waiting(&k), 1, "it still waits");
        assert_eq!(pages(&t), before);
    }
}

#[test]
fn a_batch_or_a_set_of_changes_never_carries_a_plan_through() {
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        let (t, k, s) = garden();
        set_mode(&k, mode);
        let before = pages(&t);
        let plan = k.check_plan(&plan(everything())).unwrap().plan;
        let op = AgentOp::Organise { plan };
        assert!(
            k.batch_as_person(std::slice::from_ref(&op), None, NOW)
                .is_err()
        );
        let batch = AgentOp::Batch {
            ops: vec![op.clone()],
            reason: None,
        };
        let _ = k.agent_run(&s, &batch, NOW);
        let mut set = ChangeSet::new("SET".to_owned(), &s.id, &s.client, NOW.millis);
        let _ = k.stage(&mut set, &s, &op, NOW);
        // Whatever of that was kept for the person cannot be accepted either.
        for kept in k.proposals().unwrap() {
            assert!(k.accept_proposal(&kept.id, "Owner", NOW).is_err());
        }
        assert_eq!(pages(&t), before, "{mode:?}");
    }
}

#[test]
fn a_plan_nothing_can_be_made_of_still_waits() {
    let (t, k, s) = garden();
    let one = plan(json!([{"id": "a", "do": "tag", "path": at("seeds"), "add": ["x"]}]));
    let id = k.propose_plan(&s, one, NOW).unwrap().proposal;
    let file = t.vault.root().join(at("seeds"));
    std::fs::write(&file, text(&t, &at("seeds")) + "Typed since.\n").unwrap();
    k.reindex().unwrap();
    let count = commits(&k);
    let done = k.accept_plan(&id, &ids(&["a"]), "Owner", NOW).unwrap();
    assert!(done.made.is_empty() && done.left.len() == 1, "{done:?}");
    assert_eq!(waiting(&k), 1);
    assert!(
        commits(&k) <= count + 1,
        "at most what was typed is committed"
    );
    k.reject_proposal(&id, "Owner", NOW).unwrap();
    assert_eq!(waiting(&k), 0);
}

#[test]
fn a_plan_of_nothing_but_nonsense_is_not_kept() {
    let (_t, k, s) = garden();
    let bad = plan(json!([{"do": "trash", "path": at("ghost")}]));
    let err = k.propose_plan(&s, bad.clone(), NOW).unwrap_err();
    assert!(err.to_string().contains("no page"), "{err}");
    assert!(
        k.agent_run(&s, &AgentOp::Organise { plan: bad }, NOW)
            .is_err()
    );
    assert!(k.propose_plan(&s, plan(json!([])), NOW).is_err());
    assert_eq!(waiting(&k), 0);
}
