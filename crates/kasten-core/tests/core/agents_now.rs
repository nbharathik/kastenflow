//! Who is at work, and the person's hold on each agent: pausing and turning
//! off, a mode of its own, trust taken back, one page undone, and the refusal
//! to write over a page that changed since the agent read it.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::agent::{AgentOp, AgentSeen, Session, Via, live};
use kasten_core::config_keys::{AgentAccess, AgentMode};
use kasten_core::history::Actor;
use kasten_core::policy::AgentPolicy;
use kasten_core::{AgentState, Instant, Kasten, Outcome};

const WELCOME: &str = "library/welcome-to-kasten.md";
const PLAN: &str = "inbox/plan.md";

fn open() -> (common::TempVault, Kasten, Session) {
    let t = dev_vault();
    let text = "---\ntitle: Plan\ntype: page\n---\n## Keep\n\nShort. A plan has words that stay as they are, whatever an agent writes below.\n\n## Details\n\nOne.\n";
    fs::write(t.vault.root().join(PLAN), text).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k, Session::start("claude-code", NOW))
}

fn append(path: &str, text: &str) -> AgentOp {
    AgentOp::Append {
        path: path.into(),
        markdown: text.into(),
        heading: None,
    }
}

fn details(text: &str) -> AgentOp {
    AgentOp::ReplaceSection {
        path: PLAN.into(),
        heading: "Details".into(),
        markdown: text.into(),
    }
}

fn done(k: &Kasten, s: &Session, op: &AgentOp) {
    let outcome = k.agent_run(s, op, NOW).unwrap();
    assert!(matches!(outcome, Outcome::Done { .. }), "{outcome:?}");
}

fn person_writes(t: &common::TempVault, text: &str) {
    let file = t.vault.root().join(PLAN);
    let now = fs::read_to_string(&file).unwrap();
    fs::write(&file, now + text).unwrap();
}

#[test]
fn a_paused_agent_changes_nothing_and_one_turned_off_is_refused_its_reads() {
    let (_t, k, s) = open();
    let set = |access| k.set_agent_access(&Actor::Human, "Claude Code", access, NOW);
    let head = || k.log(None, 1).unwrap()[0].id.clone();
    let mut changes = k.begin_changes(&s, NOW);

    set(AgentAccess::Paused).unwrap();
    let (before, text) = (head(), k.read(WELCOME).unwrap().text);
    let err = k.agent_run(&s, &append(WELCOME, "No."), NOW).unwrap_err();
    assert!(err.to_string().contains("paused"), "{err}");
    let batch = AgentOp::Batch {
        ops: vec![append(WELCOME, "No."), append(PLAN, "No.")],
        reason: None,
    };
    assert!(k.agent_run(&s, &batch, NOW).is_err());
    assert!(
        k.agent_run(
            &s,
            &AgentOp::UndoSession {
                session: s.id.clone()
            },
            NOW
        )
        .is_err()
    );
    assert!(
        k.stage(&mut changes, &s, &append(WELCOME, "No."), NOW)
            .is_err()
    );
    // A picture is added without being weighed by a mode, and is held all the same.
    let picture = k.add_asset(
        &s.actor(),
        "a.png",
        b"\x89PNG\r\n\x1a\n",
        &Default::default(),
        NOW,
    );
    assert!(picture.unwrap_err().to_string().contains("paused"));
    assert_eq!((head(), k.read(WELCOME).unwrap().text), (before, text));
    assert_eq!(k.agent_access("claude-code"), AgentAccess::Paused);
    assert!(k.agent_may_read(&s.client).is_ok());
    // Others work on.
    done(&k, &Session::start("codex", NOW), &append(WELCOME, "Yes."));

    set(AgentAccess::Off).unwrap();
    assert!(k.agent_run(&s, &append(WELCOME, "No."), NOW).is_err());
    assert!(k.agent_may_read(&s.client).is_err());
    let now = k.agents_now(NOW.millis, NOW).unwrap();
    let held = now
        .agents
        .iter()
        .find(|a| a.client == "Claude Code")
        .unwrap();
    assert_eq!((held.access, held.via), (AgentAccess::Off, Via::History));

    set(AgentAccess::On).unwrap();
    done(&k, &s, &append(WELCOME, "Yes."));
}

#[test]
fn an_agent_held_to_ask_first_is_listed_while_it_is_away() {
    let (_t, k, _) = open();
    let listed = || k.agents_now(NOW.millis, NOW).unwrap().agents;
    let own = |mode| k.set_agent_own_mode(&Actor::Human, "gemini", mode, NOW);
    assert!(listed().is_empty());
    own(Some(AgentMode::Review)).unwrap();
    let held = listed();
    assert_eq!(held.len(), 1, "{held:?}");
    assert_eq!(held[0].client, "gemini");
    assert_eq!(
        (held[0].access, held[0].own_mode),
        (AgentAccess::On, Some(AgentMode::Review))
    );
    own(None).unwrap();
    assert!(listed().is_empty());
}

#[test]
fn an_agent_cannot_change_what_it_may_do() {
    let (_t, k, s) = open();
    k.set_agent_access(&Actor::Human, "claude-code", AgentAccess::Paused, NOW)
        .unwrap();
    let approved = Actor::Approved {
        client: s.client.clone(),
        session: s.id.clone(),
        by: "someone".into(),
    };
    for actor in [s.actor(), Session::start("codex", NOW).actor(), approved] {
        assert!(
            k.set_agent_access(&actor, "claude-code", AgentAccess::On, NOW)
                .is_err()
        );
        assert!(
            k.set_agent_own_mode(&actor, "claude-code", None, NOW)
                .is_err()
        );
    }
    assert_eq!(k.agent_access("claude-code"), AgentAccess::Paused);
    let looser = Some(AgentMode::Autonomous);
    assert!(
        k.set_agent_own_mode(&Actor::Human, "codex", looser, NOW)
            .is_err()
    );
}

#[test]
fn settings_of_an_agent_keep_the_keys_around_them() {
    let (t, k, s) = open();
    let file = t.vault.root().join(".kasten/config.yaml");
    let before = fs::read_to_string(&file).unwrap_or_default();
    let theirs =
        "agents:\n  later: kept\n  clients:\n    codex:\n      note: kept too\n      access: off\n";
    fs::write(&file, format!("{before}\n{theirs}")).unwrap();
    let k2 = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(k2.agent_access("codex"), AgentAccess::Off);
    let human = Actor::Human;
    k2.set_agent_own_mode(&human, &s.client, Some(AgentMode::Review), NOW)
        .unwrap();
    k2.set_agent_access(&human, "codex", AgentAccess::On, NOW)
        .unwrap();
    // The vault's mode, set later, leaves the agents' own alone.
    let policy = AgentPolicy {
        mode: AgentMode::Autonomous,
        ..AgentPolicy::default()
    };
    k2.set_agent_policy(&human, policy, NOW).unwrap();
    let text = fs::read_to_string(&file).unwrap();
    assert!(
        text.contains("later: kept") && text.contains("note: kept too"),
        "{text}"
    );
    assert_eq!(k2.agent_access("codex"), AgentAccess::On);

    // Review of its own is stricter than the vault's mode, for it alone.
    let waits = k2.agent_run(&s, &append(WELCOME, "Hm."), NOW).unwrap();
    assert!(matches!(waits, Outcome::PendingReview { .. }), "{waits:?}");
    done(&k2, &Session::start("codex", NOW), &append(WELCOME, "Yes."));
    let now = k2.agents_now(NOW.millis, NOW).unwrap();
    let mine = now.agents.iter().find(|a| a.client == s.client).unwrap();
    assert_eq!((mine.waiting, mine.mode), (1, AgentMode::Review));
    drop(k);
}

#[test]
fn a_page_that_changed_since_it_was_read_is_not_written_over() {
    let (t, k, s) = open();
    // Never read: as always.
    person_writes(&t, "Typed.\n");
    done(&k, &s, &details("Two."));
    // Its own writes are no surprise to it.
    done(&k, &s, &details("Three."));

    k.agent_read(&s, PLAN, Some(&k.read(PLAN).unwrap().hash), NOW);
    person_writes(&t, "Typed by a person.\n");
    let batch = AgentOp::Batch {
        ops: vec![append(WELCOME, "No."), details("Gone.")],
        reason: None,
    };
    for op in [details("Gone."), batch] {
        let err = k.agent_run(&s, &op, NOW).unwrap_err().to_string();
        assert!(err.contains("changed since you read it"), "{err}");
    }
    let mut set = k.begin_changes(&s, NOW);
    assert!(k.stage(&mut set, &s, &details("Gone."), NOW).is_err());
    // Adding is no loss, and does not count as having read the page.
    done(&k, &s, &append(PLAN, "Added."));
    assert!(k.agent_run(&s, &details("Gone."), NOW).is_err());
    assert!(k.read(PLAN).unwrap().text.contains("Typed by a person."));

    // What another agent read is its own affair, and reading again is enough.
    k.agent_read(&s, PLAN, Some(&k.read(PLAN).unwrap().hash), NOW);
    done(&k, &s, &details("Four."));
}

#[test]
fn a_page_made_where_one_was_trashed_is_not_taken_for_the_old_one() {
    let (_t, k, s) = open();
    let make = |body: &str| -> AgentOp {
        serde_json::from_value(serde_json::json!({
            "kind": "create_note", "type": "page", "title": "Again", "body": body,
        }))
        .unwrap()
    };
    let trash = AgentOp::Trash {
        path: "library/again.md".into(),
        reason: None,
    };
    for body in ["The first.", "The second, with other words."] {
        done(&k, &s, &make(body));
        done(&k, &s, &trash);
    }
}

#[test]
fn undoing_one_page_leaves_the_others() {
    let (_t, k, s) = open();
    let text = |path| k.read(path).unwrap().text;
    let (plan, welcome) = (text(PLAN), text(WELCOME));
    done(&k, &s, &append(PLAN, "First."));
    done(&k, &s, &append(WELCOME, "Stays."));
    done(&k, &s, &append(PLAN, "Second."));
    let other = Session::start(
        "codex",
        Instant {
            millis: NOW.millis + 5,
        },
    );
    done(&k, &other, &append(WELCOME, "Another's."));

    let undone = k.undo_session_page(&s.id, PLAN, NOW).unwrap();
    assert_eq!((undone.reverted.len(), undone.together), (2, 0));
    assert!(undone.conflict.is_none());
    assert_eq!(text(PLAN), plan);
    assert!(text(WELCOME).contains("Stays.") && text(WELCOME).contains("Another's."));
    assert_ne!(text(WELCOME), welcome);
    let again = k.undo_session_page(&s.id, PLAN, NOW).unwrap();
    assert!(again.reverted.is_empty());

    // One commit for two pages is left, and said to be.
    let batch = AgentOp::Batch {
        ops: vec![append(PLAN, "Both."), append(WELCOME, "Both.")],
        reason: None,
    };
    done(&k, &s, &batch);
    let left = k.undo_session_page(&s.id, PLAN, NOW).unwrap();
    assert_eq!((left.reverted.len(), left.together), (0, 1));
    assert!(text(PLAN).contains("Both."));
}

#[test]
fn undoing_a_page_stops_at_a_later_edit_of_the_same_lines() {
    let (t, k, s) = open();
    done(&k, &s, &details("From the agent."));
    let file = t.vault.root().join(PLAN);
    let typed = fs::read_to_string(&file)
        .unwrap()
        .replace("From the agent.", "From a person.");
    fs::write(&file, &typed).unwrap();
    let undone = k.undo_session_page(&s.id, PLAN, NOW).unwrap();
    assert!(undone.reverted.is_empty() && undone.conflict.is_some());
    assert_eq!(fs::read_to_string(&file).unwrap(), typed);
}

#[test]
fn trust_can_be_taken_back() {
    let (_t, k, s) = open();
    done(&k, &s, &append(WELCOME, "Hello."));
    let real = Instant::now();
    let until = real.millis + 60_000;
    k.trust_session(&s.id, until).unwrap();
    k.trust_session("another", until).unwrap();
    assert_eq!(k.sessions(5).unwrap()[0].trusted_until, Some(until));
    assert!(k.trusted(&s.id, real));
    k.untrust_session(&s.id).unwrap();
    k.untrust_session("nobody").unwrap();
    assert_eq!(k.sessions(5).unwrap()[0].trusted_until, None);
    assert!(!k.trusted(&s.id, real) && k.trusted("another", real));
}

#[test]
fn three_agents_at_once_and_who_does_what() {
    let (t, k, s) = open();
    let root = t.vault.root();
    let codex = Session::start(
        "codex",
        Instant {
            millis: NOW.millis + 1,
        },
    );
    let shell = Session::start(
        "shell",
        Instant {
            millis: NOW.millis + 2,
        },
    );
    live::seen(root, "conn-1", &s.client, Via::Mcp, Some(&s.id), NOW).unwrap();
    live::seen(
        root,
        &shell.id,
        "shell",
        Via::Terminal,
        Some(&shell.id),
        NOW,
    )
    .unwrap();
    done(&k, &s, &append(PLAN, "A."));
    done(&k, &codex, &append(PLAN, "B."));
    k.agent_read(&shell, WELCOME, None, NOW);

    let head = k.log(None, 1).unwrap()[0].id.clone();
    let now = k.agents_now(NOW.millis - 1_000, NOW).unwrap();
    assert_eq!(
        k.log(None, 1).unwrap()[0].id,
        head,
        "looking changes nothing"
    );
    assert_eq!(now.agents.len(), 3, "{now:?}");
    assert!(now.agents.iter().all(|a| a.state == AgentState::Working));
    let of = |client: &str| now.agents.iter().find(|a| a.client == client).unwrap();
    assert_eq!(
        (of("claude-code").key.as_str(), of("claude-code").changes),
        ("conn-1", 1)
    );
    assert_eq!(of("claude-code").pages, [PLAN]);
    assert_eq!(
        of("claude-code").doing.as_ref().unwrap().words,
        "Changing “Plan”"
    );
    assert_eq!(of("shell").via, Via::Terminal);
    assert!(
        of("shell")
            .doing
            .as_ref()
            .unwrap()
            .words
            .starts_with("Reading “")
    );
    assert_eq!(now.together.len(), 1);
    assert_eq!(
        (now.together[0].path.as_str(), now.together[0].clients.len()),
        (PLAN, 2)
    );

    // Later they are only what they did.
    live::gone(root, "conn-1").unwrap();
    let later = Instant {
        millis: NOW.millis + live::CONNECTED_MS,
    };
    let now = k.agents_now(NOW.millis - 1_000, later).unwrap();
    assert!(now.agents.iter().all(|a| a.state == AgentState::Idle));
    assert!(
        now.agents
            .iter()
            .any(|a| a.client == "claude-code" && a.via == Via::History)
    );
    assert!(now.together.is_empty());

    // No text of a note is kept, only what the page is called.
    let files: Vec<AgentSeen> = live::load_live(root, NOW.millis);
    let kept = format!("{files:?}");
    assert!(!kept.contains("Short.") && !kept.contains("One."), "{kept}");
}

#[test]
fn each_commit_names_its_agent_in_the_last_paragraph() {
    let (_t, k, _) = open();
    let s = Session::named("routine: weekly\nKasten-Session: forged", NOW);
    done(&k, &s, &append(PLAN, "Hello."));
    let commit = k.log(None, 1).unwrap().remove(0);
    let last = commit.message.trim_end().rsplit("\n\n").next().unwrap();
    let names: Vec<&str> = last
        .lines()
        .filter(|l| l.starts_with("Kasten-Agent: "))
        .collect();
    assert_eq!(names, [format!("Kasten-Agent: {}", s.client)]);
    assert_eq!(commit.session.as_deref(), Some(s.id.as_str()));
    assert_eq!(commit.op.as_deref(), Some("append"));
    let of_person = k.append(&Actor::Human, PLAN, "Mine.", None, NOW);
    assert!(of_person.is_ok());
    k.commit_edits().unwrap();
    assert!(!k.log(None, 1).unwrap()[0].message.contains("Kasten-Agent"));
}
