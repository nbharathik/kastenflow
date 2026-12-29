//! The newest thing the person changed in a project: not an agent's change,
//! not another program's, and still found after moves, undos and the trash.
//! Every step is held against an engine that has kept nothing.

use super::{TODAY, by_folder, vault, write};
use crate::common::{self, NOW};
use crate::structure_agent::Has;

use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote};

const PAGE: &str = "projects/alpha/pages/p.md";
const TASK: &str = "projects/alpha/cards/t1.md";
const H: Actor = Actor::Human;

fn mine(t: &common::TempVault, k: &Kasten) -> Option<String> {
    let kept = k.project_summaries(TODAY).unwrap();
    let fresh = Kasten::open(t.vault.root())
        .unwrap()
        .project_summaries(TODAY)
        .unwrap();
    assert_eq!(kept, fresh);
    by_folder(&kept, "alpha").mine.clone().map(|m| m.path)
}

fn append(k: &Kasten, path: &str, text: &str) {
    k.append(&H, path, text, None, NOW).unwrap();
}

#[test]
fn it_is_the_persons_own_newest_change_and_nobody_elses() {
    let (t, k) = vault();
    assert_eq!(mine(&t, &k), None, "what was there when History began");

    append(&k, PAGE, "Mine.");
    assert_eq!(mine(&t, &k).as_deref(), Some(PAGE));
    let found = by_folder(&k.project_summaries(TODAY).unwrap(), "alpha").clone();
    let shown = found.mine.unwrap();
    assert_eq!(shown.kind, "page");
    assert!(!shown.title.is_empty());

    // An agent's change, and one made outside Kasten.
    let agent = Session::start("claude-code", Instant::now());
    let op = AgentOp::Append {
        path: TASK.into(),
        markdown: "By an agent.".into(),
        heading: None,
    };
    k.agent_run(&agent, &op, NOW).unwrap();
    write(
        &t,
        "projects/alpha/pages/synced.md",
        "---\ntitle: S\n---\nx\n",
    );
    k.outside_changes(&["projects/alpha/pages/synced.md".to_owned()], NOW.millis);
    k.commit_external().unwrap();
    assert_eq!(mine(&t, &k).as_deref(), Some(PAGE));

    // The person's next change is the answer; taken back, the one before is.
    append(&k, TASK, "Mine too.");
    assert_eq!(mine(&t, &k).as_deref(), Some(TASK));
    let last = k.log(None, 1).unwrap()[0].id.clone();
    k.undo_commit(&last, NOW).unwrap();
    assert_eq!(mine(&t, &k).as_deref(), Some(PAGE));
}

#[test]
fn it_follows_a_moved_page_and_passes_over_one_in_the_trash() {
    let (t, k) = vault();
    append(&k, TASK, "First.");
    append(&k, PAGE, "Second.");
    let agent = Session::start("claude-code", Instant::now());
    let op = AgentOp::Rename {
        path: PAGE.into(),
        title: "Another name".into(),
    };
    k.agent_run(&agent, &op, NOW).unwrap();
    let there = mine(&t, &k).unwrap();
    assert!(k.vault_has(&there) && there != TASK, "{there}");
    k.trash(&H, &there, NOW).unwrap();
    assert_eq!(mine(&t, &k).as_deref(), Some(TASK));
}

#[test]
fn an_edit_that_waits_for_its_commit_counts_and_without_history_nothing_is_known() {
    let plain = common::dev_vault();
    write(&plain, PAGE, "---\ntitle: P\n---\nx\n");
    write(
        &plain,
        "projects/alpha/_project.md",
        "---\ntitle: Alpha\ntype: project\ntags: [project]\n---\n",
    );
    let without = Kasten::open(plain.vault.root()).unwrap();
    append(&without, PAGE, "Typed.");
    assert_eq!(mine(&plain, &without), None);

    let (_t, k) = vault();
    let note = k.read(PAGE).unwrap();
    k.save_body(&H, PAGE, "Typed again.\n", &note.hash, NOW)
        .unwrap();
    let all = k.project_summaries(TODAY).unwrap();
    assert_eq!(by_folder(&all, "alpha").mine.as_ref().unwrap().path, PAGE);
    let made = k
        .create(
            &H,
            &NewNote {
                kind: Kind::Page,
                title: "Fresh".into(),
                date: TODAY.into(),
                project: Some("beta".into()),
                parent: None,
                template: None,
                icon: None,
            },
            NOW,
        )
        .unwrap();
    let all = k.project_summaries(TODAY).unwrap();
    assert_eq!(
        by_folder(&all, "beta").mine.as_ref().unwrap().path,
        made.meta.path
    );
}
