//! Hidden from AI: the person's switch, the nearest choice, what an agent is
//! refused, and that the engine's own work never loses a hidden page.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use kasten_core::history::Actor;
use kasten_core::{Kasten, Kind, NewNote, Outcome};

const DECK: &str = "library/tool-use-in-language-models.deck";
const PROJECT: &str = "projects/note-taking-study";
const REPORT: &str = "projects/note-taking-study/pages/report-draft.md";
const WELCOME: &str = "library/welcome-to-kasten.md";

fn open() -> (common::TempVault, Kasten, Session) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k, Session::start("claude-code", NOW))
}

fn page(k: &Kasten, title: &str, parent: Option<&str>) -> String {
    let new = NewNote {
        kind: Kind::Page,
        title: title.to_owned(),
        date: "2026-09-24".to_owned(),
        project: None,
        parent: parent.map(str::to_owned),
        template: None,
        icon: None,
    };
    k.create(&Actor::Human, &new, NOW).unwrap().meta.path
}

fn hide(k: &Kasten, path: &str, hidden: Option<bool>) {
    k.set_hidden_from_ai(&Actor::Human, path, hidden, NOW)
        .unwrap();
}

fn hidden(k: &Kasten, path: &str) -> bool {
    k.hidden_from_ai().unwrap().paths.iter().any(|p| p == path)
}

fn append(path: &str, markdown: &str) -> AgentOp {
    AgentOp::Append {
        path: path.to_owned(),
        markdown: markdown.to_owned(),
        heading: None,
    }
}

#[test]
fn a_page_keeps_the_choice_in_its_header_and_one_undo_takes_it_back() {
    let (t, k, _) = open();
    let file = t.vault.path_of(WELCOME).unwrap();
    let before = fs::read_to_string(&file).unwrap();
    hide(&k, WELCOME, Some(true));
    let text = fs::read_to_string(&file).unwrap();
    assert!(text.contains("\nhidden_from_ai: true\n"), "{text}");
    assert_eq!(text.replace("hidden_from_ai: true\n", ""), before);
    assert!(hidden(&k, WELCOME));
    assert!(k.for_ai(|_| k.read(WELCOME)).is_err());
    assert!(k.read(WELCOME).is_ok(), "the person reads it as ever");
    hide(&k, WELCOME, None);
    assert_eq!(fs::read_to_string(&file).unwrap(), before);
    assert!(!hidden(&k, WELCOME));
    assert!(k.for_ai(|_| k.read(WELCOME)).is_ok());
}

#[test]
fn a_project_decides_for_what_is_in_it_and_the_nearest_choice_wins() {
    let (_t, k, _) = open();
    hide(&k, PROJECT, Some(true));
    assert!(hidden(&k, REPORT));
    assert!(hidden(&k, &format!("{PROJECT}/_project.md")));
    hide(&k, REPORT, Some(false));
    assert!(!hidden(&k, REPORT));
    k.for_ai(|_| {
        assert!(k.read(REPORT).is_ok());
        let paths: Vec<String> = k.list().unwrap().into_iter().map(|n| n.path).collect();
        assert!(paths.iter().any(|p| p == REPORT));
        assert!(
            !paths.contains(&format!("{PROJECT}/_project.md")),
            "{paths:?}"
        );
        // A page inside the one that is shown is shown with it.
        assert!(paths.contains(&format!("{PROJECT}/pages/related-work-notes.md")));
    });
    // A page hides the pages inside it.
    let parent = page(&k, "Field notes", None);
    let child = page(&k, "Sample one", Some(&parent));
    hide(&k, &parent, Some(true));
    assert!(hidden(&k, &child));
}

#[test]
fn a_deck_and_a_folder_keep_the_choice_in_the_settings_and_a_reopened_vault_knows_it() {
    let (t, k, _) = open();
    let deck = fs::read(t.vault.root().join(DECK)).unwrap();
    hide(&k, DECK, Some(true));
    hide(&k, "journal", Some(true));
    assert_eq!(fs::read(t.vault.root().join(DECK)).unwrap(), deck);
    drop(k);
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(hidden(&k, DECK) && hidden(&k, "journal/2026/2026-09-23.md"));
    assert!(
        k.for_ai(|_| k.decks().unwrap())
            .iter()
            .all(|d| d.path != DECK)
    );
    assert!(k.decks().unwrap().iter().any(|d| d.path == DECK));
    hide(&k, DECK, None);
    hide(&k, "journal", None);
    assert!(k.hidden_from_ai().unwrap().paths.is_empty());
    assert!(
        k.set_hidden_from_ai(&Actor::Human, "nowhere", Some(true), NOW)
            .is_err()
    );
    assert!(
        k.set_hidden_from_ai(&Actor::Human, "../outside", Some(true), NOW)
            .is_err()
    );
}

#[test]
fn a_damaged_settings_file_that_hid_something_shows_an_ai_nothing_until_it_is_fixed() {
    let t = dev_vault();
    let file = t.vault.root().join(".kasten/config.yaml");
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(&file, "agents:\n  hidden:\n    journal: true\n  mode: [\n").unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(k.for_ai(|_| k.list().unwrap()).is_empty());
    assert!(!k.list().unwrap().is_empty());
    fs::write(&file, "agents:\n  hidden:\n    journal: true\n").unwrap();
    std::thread::sleep(std::time::Duration::from_millis(150));
    let seen = k.for_ai(|_| k.list().unwrap());
    assert!(!seen.is_empty() && seen.iter().all(|n| !n.path.starts_with("journal/")));
}

#[test]
fn an_agent_can_neither_change_a_hidden_page_nor_show_it_in_any_mode() {
    let (t, k, s) = open();
    let parent = page(&k, "Field notes", None);
    let child = page(&k, "Sample one", Some(&parent));
    hide(&k, &child, Some(true));
    hide(&k, PROJECT, Some(true));
    hide(&k, "journal", Some(true));
    let meta = |path: &str, key: &str, value: Option<&str>| AgentOp::SetNoteMeta {
        path: path.to_owned(),
        key: key.to_owned(),
        value: value.map(str::to_owned),
    };
    let ops = vec![
        append(&child, "x"),
        append(REPORT, "x"),
        AgentOp::Rename {
            path: child.clone(),
            title: "Other".into(),
        },
        AgentOp::Move {
            path: child.clone(),
            project: None,
        },
        // Its parent would take it along.
        AgentOp::Move {
            path: parent.clone(),
            project: Some("photo-organiser".into()),
        },
        AgentOp::Trash {
            path: parent.clone(),
            reason: None,
        },
        AgentOp::Trash {
            path: child.clone(),
            reason: None,
        },
        AgentOp::DuplicateNote {
            path: child.clone(),
        },
        AgentOp::SetParent {
            path: parent.clone(),
            parent: Some(child.clone()),
        },
        AgentOp::JournalAppend {
            date: "2026-09-23".into(),
            markdown: "x".into(),
            heading: None,
            project: None,
        },
        AgentOp::CreateBoard {
            title: "Plan".into(),
            project: Some("note-taking-study".into()),
        },
        meta(&child, "icon", Some("🌱")),
        meta(&child, "hidden_from_ai", None),
        meta(&parent, "hidden_from_ai", Some("false")),
        AgentOp::Batch {
            ops: vec![append(WELCOME, "fine"), append(&child, "not")],
            reason: None,
        },
    ];
    let kept = |path: &str| fs::read(t.vault.root().join(path)).unwrap();
    let before = [kept(&child), kept(REPORT), kept(&parent), kept(WELCOME)];
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        let mut agents = k.config().agents.unwrap_or_default();
        agents = AgentsConfig {
            mode: Some(mode),
            ..agents
        };
        k.update_config(|config| {
            config.agents = Some(agents);
            Ok(())
        })
        .unwrap();
        for op in &ops {
            let done = k.agent_run(&s, op, NOW);
            assert!(done.is_err(), "{mode:?} {op:?}: {done:?}");
        }
    }
    assert_eq!(
        [kept(&child), kept(REPORT), kept(&parent), kept(WELCOME)],
        before
    );
    assert!(
        k.proposals().unwrap().is_empty(),
        "nothing waits for review either"
    );
    let asked = k.set_hidden_from_ai(&s.actor(), &child, Some(false), NOW);
    assert!(asked.is_err() && hidden(&k, &child));
}

#[test]
fn a_session_that_changed_something_now_hidden_is_not_undone_by_an_agent() {
    let (_t, k, s) = open();
    assert!(matches!(
        k.agent_run(&s, &append(WELCOME, "from the agent"), NOW)
            .unwrap(),
        Outcome::Done { .. }
    ));
    hide(&k, WELCOME, Some(true));
    let undo = AgentOp::UndoSession {
        session: s.id.clone(),
    };
    assert!(k.agent_run(&s, &undo, NOW).is_err());
    assert!(k.read(WELCOME).unwrap().text.contains("from the agent"));
    // Its history is not told either.
    k.for_ai(|_| {
        let log = k.log(None, 100).unwrap();
        assert!(
            log.iter()
                .all(|c| !c.message.to_lowercase().contains("welcome")),
            "{log:?}"
        );
    });
}

#[test]
fn what_an_ai_reads_never_takes_a_hidden_page_out_of_the_index() {
    let (_t, k, s) = open();
    hide(&k, WELCOME, Some(true));
    let all = k.list().unwrap().len();
    k.for_ai(|_| {
        k.reindex().unwrap();
        assert_eq!(k.list().unwrap().len(), all - 1);
        k.agent_run(&s, &append("inbox/capture-ideas-here.md", "x"), NOW)
            .unwrap();
    });
    assert_eq!(k.list().unwrap().len(), all);
    assert!(
        k.search("welcome", 20)
            .unwrap()
            .iter()
            .any(|h| h.path == WELCOME)
    );
    assert!(
        k.for_ai(|_| k.search("welcome", 20).unwrap())
            .iter()
            .all(|h| h.path != WELCOME)
    );
}

#[test]
fn renaming_a_hidden_page_still_mends_the_links_to_it() {
    let (_t, k, s) = open();
    let secret = page(&k, "Quiet garden", None);
    k.agent_run(&s, &append(WELCOME, "See [[Quiet garden]]."), NOW)
        .unwrap();
    hide(&k, &secret, Some(true));
    // What an AI reads and writes back holds the person's link.
    let veil = k.veil();
    let shown = veil.clean_text(&k.read(WELCOME).unwrap().text, false);
    assert!(
        !shown.contains("Quiet garden") && shown.contains("[[hidden page "),
        "{shown}"
    );
    assert_eq!(veil.restore(&shown).unwrap(), k.read(WELCOME).unwrap().text);
    k.rename(&Actor::Human, &secret, "Loud garden", NOW)
        .unwrap();
    assert!(k.read(WELCOME).unwrap().text.contains("[[Loud garden]]"));
    assert!(
        k.for_ai(|_| k.vault().notes().unwrap())
            .iter()
            .all(|n| n.title != "Loud garden")
    );
}

#[test]
fn a_hidden_diagram_stays_hidden_when_it_is_moved_renamed_or_copied() {
    let (_t, k, _) = open();
    let made = k
        .create_diagram(&Actor::Human, "Rooms", None, None, NOW)
        .unwrap();
    hide(&k, &made, Some(true));
    let renamed = k
        .rename_diagram(&Actor::Human, &made, "Houses", NOW)
        .unwrap()
        .path;
    assert!(hidden(&k, &renamed));
    let moved = k
        .move_diagram(&Actor::Human, &renamed, Some("photo-organiser"), NOW)
        .unwrap()
        .path;
    assert!(hidden(&k, &moved));
    let copy = k.duplicate_diagram(&Actor::Human, &moved, NOW).unwrap();
    assert!(hidden(&k, &copy));
    let choices = k.hidden_from_ai().unwrap().choices;
    assert!(
        choices.keys().eq([&copy, &moved]),
        "nothing stale is left: {choices:?}"
    );
}
