//! A program ended in the middle of an agent's change, by force: the change is
//! put back whole, so nothing is half made, nothing goes into History as made
//! outside the app, and ending the server is no way round the limits.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

use crate::common::{TempVault, dev_vault};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::{Actor, History};
use kasten_core::{Instant, Kasten, Outcome};

/// Under the limit of 25 notes in ten minutes, once.
const NOTES: usize = 24;
const ADDED: &str = "Added by the agent.";

fn note(n: usize) -> String {
    format!("library/n{n:02}.md")
}

fn batch() -> AgentOp {
    AgentOp::Batch {
        ops: (0..NOTES)
            .map(|n| AgentOp::Append {
                path: note(n),
                markdown: ADDED.into(),
                heading: None,
            })
            .collect(),
        reason: None,
    }
}

fn rename() -> AgentOp {
    AgentOp::Rename {
        path: "library/hub.md".into(),
        title: "Centre".into(),
    }
}

fn session() -> Session {
    Session::named("claude-code", Instant::now())
}

/// The dev vault with notes that link to a hub, all in History.
fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let root = t.vault.root();
    fs::write(
        root.join("library/hub.md"),
        "---\ntitle: Hub\ntype: page\n---\nThe hub.\n",
    )
    .unwrap();
    for n in 0..NOTES {
        // A rename may change this many notes at once.
        let about = if n < 20 { "[[Hub]]" } else { "nothing" };
        let text = format!("---\ntitle: N{n:02}\ntype: page\n---\nMine, about {about}.\n");
        fs::write(root.join(note(n)), text).unwrap();
    }
    let k = Kasten::open(root).unwrap();
    k.start_history().unwrap();
    (t, k)
}

/// Every file under `library/`, with what it holds.
fn library(root: &Path) -> Vec<(PathBuf, String)> {
    let mut files: Vec<_> = fs::read_dir(root.join("library"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        // A half written file of Kasten's own goes when the vault is next tidied.
        .filter(|path| path.extension().is_some_and(|ext| ext == "md"))
        .map(|path| {
            (
                path.clone(),
                String::from_utf8_lossy(&fs::read(&path).unwrap()).into_owned(),
            )
        })
        .collect();
    files.sort();
    files
}

/// An agent's server: makes the change it is told, and is gone the moment
/// `KASTEN_TEST_SIGN` (a file, and a text it holds) shows how far it came.
#[test]
#[ignore = "a child process of the tests beside it"]
fn ended_child() {
    let Ok(vault) = std::env::var("KASTEN_TEST_VAULT") else {
        return;
    };
    let sign = std::env::var("KASTEN_TEST_SIGN").unwrap();
    let (file, text) = sign.split_once('|').unwrap();
    let (file, text) = (Path::new(&vault).join(file), text.to_owned());
    let k = Kasten::open(&vault).unwrap();
    std::thread::spawn(move || {
        loop {
            if fs::read_to_string(&file).is_ok_and(|now| now.contains(&text)) {
                // No unwinding and nothing tidied, as when it is ended by force.
                std::process::abort();
            }
        }
    });
    let op = match std::env::var("KASTEN_TEST_OP").unwrap().as_str() {
        "rename" => rename(),
        "project" => {
            let _ = k.page_to_project("library/hub.md", Instant::now());
            return std::thread::sleep(Duration::from_secs(60));
        }
        _ => batch(),
    };
    let _ = k.agent_run(&session(), &op, Instant::now());
    std::thread::sleep(Duration::from_secs(60));
}

fn ended_in_the_middle(root: &Path, op: &str, file: &str, text: &str) {
    let ended = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "cut_short::ended_child",
            "--ignored",
            "--nocapture",
        ])
        .env("KASTEN_TEST_VAULT", root)
        .env("KASTEN_TEST_OP", op)
        .env("KASTEN_TEST_SIGN", format!("{file}|{text}"))
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    assert!(!ended.success(), "it was to be ended");
}

#[test]
fn ending_the_server_in_a_batch_is_no_way_round_the_limit_and_leaves_nothing_half_made() {
    let (t, k) = open();
    let root = t.vault.root();
    let history = History::open(root).unwrap().unwrap();
    drop(k);
    let (before, head) = (library(root), history.head());
    for last in [0, 11, 20] {
        ended_in_the_middle(root, "batch", &note(last), ADDED);
        assert_ne!(library(root), before, "it was ended while it wrote");

        let k = Kasten::open(root).unwrap();
        assert_eq!(library(root), before, "ended after note {last}");
        assert_eq!(k.search("\"Added by the agent\"", 50).unwrap().len(), 0);
        k.commit_external().unwrap();
        assert_eq!(history.head(), head, "nothing of it is in History");
        assert!(k.dirty().unwrap().is_empty(), "{:?}", k.dirty());
        let left = fs::read_dir(root.join(".kasten/cache/underway")).unwrap();
        assert_eq!(left.count(), 0, "the notes of it are gone");
    }

    // Made whole, it is the agent's: counted, named and undone in one go.
    let k = Kasten::open(root).unwrap();
    let agent = session();
    let made = k.agent_run(&agent, &batch(), Instant::now()).unwrap();
    assert!(matches!(made, Outcome::Done { .. }), "{made:?}");
    let last = history.commit_info("HEAD").unwrap();
    assert_eq!(last.session.as_deref(), Some(agent.id.as_str()));
    assert_eq!(last.author, "agent:claude-code");
    let more = |words: &str| AgentOp::Capture {
        markdown: words.into(),
        tags: vec![],
    };
    k.agent_run(&session(), &more("The 25th"), Instant::now())
        .unwrap();
    match k
        .agent_run(&session(), &more("The 26th"), Instant::now())
        .unwrap()
    {
        Outcome::PendingReview { reason, .. } => {
            assert!(reason.contains("the limit is 25"), "{reason}");
        }
        other => panic!("expected it to wait, got {other:?}"),
    }
    k.undo_session(&agent.id, Instant::now()).unwrap();
    assert_eq!(library(root), before);
}

/// A person's page becomes a project with its sub-pages, and the computer goes
/// off in the middle: it is a page again, with all of them, as if never begun.
#[test]
fn a_page_that_was_becoming_a_project_is_a_page_again() {
    let (t, k) = open();
    let root = t.vault.root();
    fs::write(
        root.join("library/hub.md"),
        "---\nid: 01HUB\ntitle: Hub\ntype: page\n---\nThe hub.\n",
    )
    .unwrap();
    for n in 0..NOTES {
        let text =
            format!("---\ntitle: N{n:02}\ntype: page\nparent: 01HUB\n---\nOf [hub](hub.md).\n");
        fs::write(root.join(note(n)), text).unwrap();
    }
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let history = History::open(root).unwrap().unwrap();
    drop(k);
    let (before, head) = (library(root), history.head());
    // After the page alone, after some of the others, and as links are written.
    for (file, text) in [
        ("projects/hub/_project.md", "The hub."),
        ("projects/hub/pages/n11.md", "Of"),
        ("projects/hub/pages/n05.md", "_project.md"),
    ] {
        ended_in_the_middle(root, "project", file, text);
        assert_ne!(library(root), before, "it was ended while it moved");

        let k = Kasten::open(root).unwrap();
        assert_eq!(library(root), before, "ended after {file}");
        assert!(!root.join("projects/hub").exists(), "no folder is left");
        assert_eq!(k.resolve("Hub").unwrap(), "library/hub.md");
        k.commit_external().unwrap();
        assert_eq!(history.head(), head, "nothing of it is in History");
    }
    let k = Kasten::open(root).unwrap();
    let made = k.page_to_project("library/hub.md", Instant::now()).unwrap();
    assert_eq!(made.moves.len(), NOTES + 1);
    assert_eq!(made.note.meta.path, "projects/hub/_project.md");
}

/// One change can write many files too, and the app is open meanwhile: it puts
/// them back as soon as it hears that they changed, with no restart.
#[test]
fn an_open_app_puts_back_a_rename_that_was_cut_short() {
    let (t, k) = open();
    let root = t.vault.root();
    let history = History::open(root).unwrap().unwrap();
    let (before, head) = (library(root), history.head());
    let counted = k.revision().all;
    ended_in_the_middle(root, "rename", &note(9), "[[Centre]]");
    let after = library(root);
    assert_ne!(after, before, "it was ended while it wrote");

    k.outside_changes(&["library/hub.md".into(), note(0)], Instant::now().millis);
    assert_eq!(library(root), before);
    assert_eq!(k.resolve("Hub").unwrap(), "library/hub.md");
    assert!(k.resolve("Centre").is_err(), "the index went back with it");
    assert!(k.revision().all > counted, "and the views are told");
    k.commit_external().unwrap();
    assert_eq!(history.head(), head);
}

/// What a person writes over a half made change is theirs, and stays.
#[test]
fn what_a_person_wrote_since_stays_when_a_change_is_put_back() {
    let (t, k) = open();
    let root = t.vault.root();
    ended_in_the_middle(root, "batch", &note(12), ADDED);
    let mine = "---\ntitle: N03\ntype: page\n---\nTyped in another editor.\n";
    fs::write(root.join(note(3)), mine).unwrap();
    k.capture(&Actor::Human, "A thought", &[], Instant::now())
        .unwrap();
    assert_eq!(fs::read_to_string(root.join(note(3))).unwrap(), mine);
    for n in (0..NOTES).filter(|n| *n != 3) {
        let text = fs::read_to_string(root.join(note(n))).unwrap();
        assert!(!text.contains(ADDED), "{n}: {text}");
    }
}
