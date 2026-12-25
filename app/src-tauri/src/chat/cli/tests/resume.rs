//! A thread whose saved CLI conversation is gone: the id is forgotten and the
//! turn runs once more without it, so the chat is not stuck on a dead id.

use super::drive::{Run, Script, Step, quick};
use crate::chat::cli::Agent;
use crate::chat::cli::drive::Outcome;
use crate::chat::cli::process::Recv;
use crate::chat::cli::resume::{conversation_gone, go_on};
use crate::chat::cli::sessions::Sessions;
use crate::chat::errors::FailKind;
use crate::chat::tests::Scratch;
use crate::chat::turn::Ending;

fn failed(said: &str) -> Outcome {
    Outcome {
        text: String::new(),
        session: None,
        used: None,
        ending: Ending::Error {
            message: "Claude Code stopped unexpectedly. Send the message again to go on."
                .to_owned(),
            detail: Some(said.to_owned()),
            kind: FailKind::Other,
        },
    }
}

fn gone() -> Outcome {
    failed("Exit code 1\nNo conversation found with session ID: old-1")
}

fn answered(session: &str) -> Outcome {
    Outcome {
        text: "Hello again.".to_owned(),
        session: Some(session.to_owned()),
        used: None,
        ending: Ending::Done { stopped: false },
    }
}

#[test]
fn a_conversation_that_is_gone_is_forgotten_and_the_turn_runs_again_without_it() {
    let sessions = Sessions::default();
    sessions.set("chat-1", Agent::ClaudeCode, "old-1");
    let mut asked: Vec<Option<String>> = Vec::new();
    let mut said: Vec<String> = Vec::new();
    let mut answers = vec![gone(), answered("new-2")].into_iter();
    let outcome = go_on(
        &sessions,
        "chat-1",
        Agent::ClaudeCode,
        |resume| {
            asked.push(resume.map(str::to_owned));
            answers.next().unwrap()
        },
        |note| said.push(note.to_owned()),
    );
    assert_eq!(asked, [Some("old-1".to_owned()), None]);
    assert_eq!(outcome.ending, Ending::Done { stopped: false });
    assert_eq!(outcome.text, "Hello again.");
    assert_eq!(
        sessions.get("chat-1", Agent::ClaudeCode).as_deref(),
        Some("new-2"),
        "the new conversation replaces the dead one"
    );
    assert_eq!(said.len(), 1);
    assert!(said[0].contains("Claude Code"), "{}", said[0]);
    assert!(said[0].contains("new one"), "{}", said[0]);
}

#[test]
fn a_dead_conversation_is_forgotten_even_when_the_second_run_also_fails() {
    let sessions = Sessions::default();
    sessions.set("chat-1", Agent::OpenCode, "ses_old");
    let mut runs = 0;
    let outcome = go_on(
        &sessions,
        "chat-1",
        Agent::OpenCode,
        |_| {
            runs += 1;
            failed("Session not found: ses_old")
        },
        |_| {},
    );
    assert_eq!(runs, 2, "once more, and no more than once");
    assert!(matches!(outcome.ending, Ending::Error { .. }));
    assert_eq!(sessions.get("chat-1", Agent::OpenCode), None);
}

#[test]
fn another_failure_keeps_the_saved_conversation_and_runs_once() {
    let sessions = Sessions::default();
    sessions.set("chat-1", Agent::ClaudeCode, "old-1");
    let mut runs = 0;
    let mut said = 0;
    let outcome = go_on(
        &sessions,
        "chat-1",
        Agent::ClaudeCode,
        |_| {
            runs += 1;
            failed("Rate limit reached. Try again later.")
        },
        |_| said += 1,
    );
    assert_eq!((runs, said), (1, 0));
    assert!(matches!(outcome.ending, Ending::Error { .. }));
    assert_eq!(
        sessions.get("chat-1", Agent::ClaudeCode).as_deref(),
        Some("old-1")
    );
}

#[test]
fn a_run_that_got_going_is_never_run_again_for_the_words_of_its_error() {
    let sessions = Sessions::default();
    sessions.set("chat-1", Agent::ClaudeCode, "old-1");
    let mut started = gone();
    started.session = Some("old-1".to_owned());
    assert!(!conversation_gone(&started), "it began (an init came)");
    let mut spoke = gone();
    spoke.text = "I was part way through.".to_owned();
    assert!(!conversation_gone(&spoke), "it had already answered");
    let mut runs = 0;
    go_on(
        &sessions,
        "chat-1",
        Agent::ClaudeCode,
        |_| {
            runs += 1;
            spoke_again()
        },
        |_| {},
    );
    assert_eq!(runs, 1);
}

fn spoke_again() -> Outcome {
    let mut outcome = gone();
    outcome.text = "Part of an answer.".to_owned();
    outcome
}

#[test]
fn a_turn_with_no_saved_conversation_is_not_run_again() {
    let sessions = Sessions::default();
    let mut runs = 0;
    go_on(
        &sessions,
        "chat-1",
        Agent::ClaudeCode,
        |resume| {
            assert!(resume.is_none());
            runs += 1;
            gone()
        },
        |_| {},
    );
    assert_eq!(runs, 1);
}

#[test]
fn the_words_the_clis_use_for_a_missing_conversation_are_known_from_a_real_turn() {
    for (agent, said) in [
        (
            Agent::ClaudeCode,
            "No conversation found with session ID: 3f1c2d4e",
        ),
        (Agent::OpenCode, "Error: Session not found"),
    ] {
        let run = Run::new();
        let mut script = Script::of(&[], Recv::Ended(Some(1)));
        script
            .steps
            .push_front(Step::Say(Recv::Err(said.to_owned())));
        let outcome = run.go(agent, &mut script, quick());
        assert!(conversation_gone(&outcome), "{said}");
    }
    let run = Run::new();
    let mut script = Script::of(&[], Recv::Ended(Some(1)));
    script
        .steps
        .push_front(Step::Say(Recv::Err("connection reset by peer".to_owned())));
    let outcome = run.go(Agent::ClaudeCode, &mut script, quick());
    assert!(!conversation_gone(&outcome), "a network fault keeps the id");
}

#[test]
fn forgetting_is_kept_for_the_next_run_of_the_app() {
    let data = Scratch::new();
    let sessions = Sessions::default();
    sessions.open(&data.0);
    sessions.set("chat-1", Agent::ClaudeCode, "old-1");
    sessions.set("chat-2", Agent::ClaudeCode, "other");
    sessions.forget("chat-1");
    let again = Sessions::default();
    again.open(&data.0);
    assert_eq!(again.get("chat-1", Agent::ClaudeCode), None);
    assert_eq!(
        again.get("chat-2", Agent::ClaudeCode).as_deref(),
        Some("other")
    );
}
