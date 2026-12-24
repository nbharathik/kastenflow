//! Whole projects in the trash, the rest of the rules: an agent only asks for
//! one to go there, what goes is counted for the person, a file kept out of
//! history stays out of it, and coming back never lets agents do more.

use crate::common;

use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::config_keys::{AgentMode, AgentsConfig, ProjectAgents};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote, Outcome, ProjectContents};

const PAGE: &str = "projects/photo-organiser/_project.md";
const ROADMAP: &str = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const H: Actor = Actor::Human;

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn later(minutes: u64) -> Instant {
    Instant {
        millis: NOW.millis + minutes * 60_000,
    }
}

/// Agents in the mode `vault` everywhere, and in the project of that folder name in its own.
fn set_modes(k: &Kasten, vault: AgentMode, project: (&str, AgentMode)) {
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(vault),
        projects: [(
            project.0.to_owned(),
            ProjectAgents {
                mode: Some(project.1),
                ..ProjectAgents::default()
            },
        )]
        .into(),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
}

fn new_note(title: &str, kind: Kind, project: Option<&str>) -> NewNote {
    NewNote {
        kind,
        title: title.to_owned(),
        date: "2026-09-24".to_owned(),
        project: project.map(str::to_owned),
        parent: None,
        template: None,
        icon: None,
    }
}

fn put(root: &Path, path: &str, text: &str) {
    let file = root.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

#[test]
fn what_goes_is_counted_before_and_in_the_trash() {
    let (_t, k) = open();
    let all = ProjectContents {
        pages: 3,
        boards: 1,
        ..ProjectContents::default()
    };
    assert_eq!(k.project_contents(PAGE).unwrap(), all);
    assert_eq!(all.words(), "3 pages and 1 board");
    assert!(k.project_contents(ROADMAP).is_err(), "not a project");

    k.trash(&H, PAGE, NOW).unwrap();

    let row = &k.list_trash().unwrap()[0];
    assert_eq!((row.project, row.inside), (Some(all), 3));
    let last = &k.log(None, 1).unwrap()[0];
    assert_eq!(
        last.summary,
        "trash: Photo organiser with 3 pages and 1 board"
    );
}

#[test]
fn an_agents_request_waits_in_every_mode_and_says_all_that_would_go() {
    let (t, k) = open();
    let op = AgentOp::Trash {
        path: PAGE.to_owned(),
        reason: Some("It is done".into()),
    };
    let mut last = String::new();
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        set_modes(&k, mode, ("photo-organiser", mode));
        let session = Session::start("claude-code", NOW);
        k.trust_session(&session.id, later(60).millis).unwrap();
        let outcome = k.agent_run(&session, &op, NOW).unwrap();
        let Outcome::PendingReview { proposal, reason } = outcome else {
            panic!("{mode:?}: {outcome:?}")
        };
        assert!(reason.contains("3 pages and 1 board"), "{reason}");
        assert!(t.vault.exists(PAGE), "{mode:?}");
        last = proposal;
    }
    let waiting = k.proposals().unwrap();
    let words = &waiting.iter().find(|p| p.id == last).unwrap().diff;
    assert!(
        words.contains("Move the project “Photo organiser” to the trash")
            && words.contains("3 pages and 1 board"),
        "{words}"
    );

    k.accept_proposal(&last, "me", NOW).unwrap();

    assert!(!t.vault.root().join("projects/photo-organiser").exists());
    let commit = &k.log(None, 1).unwrap()[0];
    assert!(commit.agent);
    assert_eq!(commit.approved_by.as_deref(), Some("me"));
}

#[test]
fn a_locked_page_anywhere_in_it_keeps_the_project_from_an_agent() {
    let (t, k) = open();
    let file = t.vault.root().join(ROADMAP);
    let text = fs::read_to_string(&file).unwrap();
    fs::write(&file, text.replacen("---\n", "---\nlocked: true\n", 1)).unwrap();
    k.reindex().unwrap();
    let op = AgentOp::Trash {
        path: PAGE.to_owned(),
        reason: None,
    };

    let refused = k
        .agent_run(&Session::start("claude-code", NOW), &op, NOW)
        .unwrap_err();

    assert!(refused.to_string().contains("locked"), "{refused}");
    assert!(t.vault.exists(PAGE));
    assert!(k.proposals().unwrap().is_empty());
}

#[test]
fn an_undo_that_would_leave_a_new_page_without_its_project_stops() {
    let (t, k) = open();
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    k.restore_trashed(&H, &trashed).unwrap();
    let restored = k.log(None, 1).unwrap()[0].id.clone();
    let new = k
        .create(
            &H,
            &new_note("Written since", Kind::Page, Some("photo-organiser")),
            later(1),
        )
        .unwrap();

    let undone = k.undo_commit(&restored, later(2)).unwrap();

    let conflict = undone.conflict.unwrap();
    assert_eq!(conflict.path, new.meta.path);
    assert!(
        conflict
            .detail
            .contains("Move the project to the trash instead"),
        "{}",
        conflict.detail
    );
    assert!(t.vault.exists(PAGE) && t.vault.exists(&new.meta.path));
}

/// A rule for one folder of the project says nothing about the trash: without
/// one there, the next look at the vault would commit the file, and a backup
/// would send it.
#[test]
fn a_file_kept_out_of_history_stays_out_of_it_wherever_the_project_goes() {
    let (t, k) = open();
    let root = t.vault.root();
    let ignore = fs::read_to_string(root.join(".gitignore")).unwrap();
    put(
        root,
        ".gitignore",
        &format!("{ignore}/projects/photo-organiser/private/\n"),
    );
    let secret = "projects/photo-organiser/private/keys [old].txt";
    put(root, secret, "for nobody else\n");
    k.commit_external().unwrap();
    let in_history = |k: &Kasten| -> Vec<String> {
        k.commit_external().unwrap();
        k.log(None, 50)
            .unwrap()
            .iter()
            .flat_map(|c| k.commit_changes(&c.id).unwrap())
            .map(|c| c.path)
            .filter(|path| path.contains("keys"))
            .collect()
    };

    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    assert!(root.join(".trash/20260924T080000Z").join(secret).is_file());
    assert_eq!(in_history(&k), Vec::<String>::new());

    // Another project has the name, so it comes back under a new one.
    k.create(
        &H,
        &new_note("Photo organiser", Kind::Project, None),
        later(1),
    )
    .unwrap();
    k.restore_trashed(&H, &trashed).unwrap();
    assert!(
        root.join("projects/photo-organiser-2/private/keys [old].txt")
            .is_file()
    );
    assert_eq!(in_history(&k), Vec::<String>::new());
}

#[test]
fn a_project_that_comes_back_under_a_new_name_keeps_agents_as_careful() {
    let (_t, k) = open();
    set_modes(
        &k,
        AgentMode::Autonomous,
        ("photo-organiser", AgentMode::Review),
    );
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    k.create(
        &H,
        &new_note("Photo organiser", Kind::Project, None),
        later(1),
    )
    .unwrap();
    let mode = |k: &Kasten, name: &str| {
        k.config()
            .agents
            .unwrap()
            .projects
            .get(name)
            .and_then(|p| p.mode)
    };

    k.restore_trashed(&H, &trashed).unwrap();
    assert_eq!(mode(&k, "photo-organiser-2"), Some(AgentMode::Review));

    // One that let agents work alone is not carried over.
    let again = k
        .trash(&H, "projects/photo-organiser-2/_project.md", later(2))
        .unwrap();
    set_modes(
        &k,
        AgentMode::Balanced,
        ("photo-organiser-2", AgentMode::Autonomous),
    );
    k.create(
        &H,
        &new_note("Photo organiser 2", Kind::Project, None),
        later(3),
    )
    .unwrap();
    let back = k.restore_trashed(&H, &again).unwrap();
    assert_eq!(back.meta.path, "projects/photo-organiser-2-2/_project.md");
    assert_eq!(mode(&k, "photo-organiser-2-2"), None);
}
