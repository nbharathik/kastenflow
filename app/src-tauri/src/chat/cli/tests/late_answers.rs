//! A question that waits longer than the quiet limit: the wait, and the run of
//! the tool that was allowed, are not the program going quiet. The limits here
//! have `quiet` shorter than `ask`, as the real ones do.

use std::collections::VecDeque;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::drive::quick;
use super::{CLAUDE_ASK, Seen, lines};
use crate::chat::cli::Agent;
use crate::chat::cli::approvals::Approvals;
use crate::chat::cli::drive::{Describe, Drive, Limits, Outcome, drive};
use crate::chat::cli::process::{Recv, Transport};
use crate::chat::summary::Described;
use crate::chat::turn::Ending;

/// A program whose lines come at set times after it starts, and whose person
/// answers at a set time (the closure is run when that time has come).
struct Timed {
    began: Instant,
    script: VecDeque<(Duration, Recv)>,
    answer: Option<(Duration, Box<dyn FnOnce()>)>,
    sent: Vec<String>,
    killed: bool,
}

impl Transport for Timed {
    fn send_line(&mut self, line: &str) -> Result<(), String> {
        self.sent.push(line.to_owned());
        Ok(())
    }
    fn close_input(&mut self) {}
    fn recv(&mut self, wait: Duration) -> Recv {
        if self.killed {
            return Recv::Ended(None);
        }
        let now = self.began.elapsed();
        if self.answer.as_ref().is_some_and(|(at, _)| now >= *at) {
            let (_, act) = self.answer.take().unwrap();
            act();
        }
        if self.script.front().is_some_and(|(at, _)| now >= *at) {
            return self.script.pop_front().unwrap().1;
        }
        std::thread::sleep(wait.min(Duration::from_millis(5)));
        Recv::Quiet
    }
    fn kill(&mut self) {
        self.killed = true;
    }
}

fn no_words(_: &str, _: &Value, _: &Result<Value, String>) -> Option<Described> {
    None
}

/// The question at once, and what comes after it `later` after the start.
fn timed(later: Duration, answer: Option<(Duration, Box<dyn FnOnce()>)>) -> Timed {
    let all = lines(CLAUDE_ASK);
    let mut script: VecDeque<(Duration, Recv)> = all[..3]
        .iter()
        .map(|l| (Duration::ZERO, Recv::Out(l.clone())))
        .collect();
    for l in &all[3..] {
        script.push_back((later, Recv::Out(l.clone())));
    }
    script.push_back((later + Duration::from_millis(10), Recv::Ended(Some(0))));
    Timed {
        began: Instant::now(),
        script,
        answer,
        sent: Vec::new(),
        killed: false,
    }
}

fn go(t: &mut Timed, approvals: &Approvals, limits: Limits) -> Outcome {
    let seen = Seen::default();
    let cancel = AtomicBool::new(false);
    let describe: Describe<'_> = &no_words;
    drive(
        t,
        &["the message".to_owned()],
        &Drive {
            agent: Agent::ClaudeCode,
            events: &seen,
            chat: "chat-1",
            turn: "turn-1",
            cancel: &cancel,
            approvals,
            limits,
            describe,
        },
    )
}

#[test]
fn a_question_answered_after_the_quiet_limit_does_not_end_the_program() {
    let approvals = Approvals::default();
    let person = approvals.clone();
    // The person is away for longer than `quiet` and then allows; the tool takes a moment.
    let mut t = timed(
        Duration::from_millis(650),
        Some((
            Duration::from_millis(500),
            Box::new(move || {
                assert!(person.answer("chat-1", "req_7_1a2b3c4d", true, None));
            }),
        )),
    );
    let limits = Limits {
        quiet: Duration::from_millis(300),
        ask: Duration::from_secs(30),
        ..quick()
    };
    let outcome = go(&mut t, &approvals, limits);
    assert!(!t.killed, "it was not ended while it waited for the person");
    assert_eq!(outcome.ending, Ending::Done { stopped: false });
    assert_eq!(outcome.text, "I could not run the tests.");
    let reply: Value = serde_json::from_str(&t.sent[1]).unwrap();
    assert_eq!(reply["response"]["response"]["behavior"], "allow");
}

#[test]
fn a_question_refused_for_lateness_after_the_quiet_limit_lets_the_program_go_on() {
    let approvals = Approvals::default();
    // Nobody answers: the refusal at `ask` is what moves the program on.
    let mut t = timed(Duration::from_millis(650), None);
    let limits = Limits {
        quiet: Duration::from_millis(300),
        ask: Duration::from_millis(500),
        ..quick()
    };
    let outcome = go(&mut t, &approvals, limits);
    assert!(!t.killed, "the refusal reaches it before any ending");
    assert_eq!(outcome.ending, Ending::Done { stopped: false });
    let reply: Value = serde_json::from_str(&t.sent[1]).unwrap();
    assert_eq!(reply["response"]["response"]["behavior"], "deny");
    assert!(
        reply["response"]["response"]["message"]
            .as_str()
            .unwrap()
            .contains("in time")
    );
}
