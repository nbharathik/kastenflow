//! The app's chat, with a model that answers from a script.

use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use kasten_core::Instant;
use kasten_core::automation::{Answer, Engine, Limits};
use serde_json::json;

use super::super::chat::ask;
use super::super::watch::Bounds;
use super::{Run, bounds, everything};
use crate::chat::model::{Message, Stop};
use crate::chat::tests::{Fake, Step, Vault, vault};

const WELCOME: &str = "library/welcome-to-kasten.md";

fn asked(v: &Vault, run: &Run, model: &Arc<Fake>, bounds: &Bounds) -> Answer {
    let job = run.job(&v.kasten, Engine::Chat, Limits::default());
    ask(model, (100_000, false), &v.kasten, &job, bounds)
}

#[test]
fn what_it_was_not_given_is_refused_and_nothing_changes() {
    let v = vault();
    let run = Run::new(&v.kasten);
    let before = everything(&v.dir);
    let model = Fake::new(vec![
        Step::Reply(
            "",
            vec![
                ("trash_note", json!({"note": WELCOME})),
                ("undo_session", json!({})),
                (
                    "use_tool",
                    json!({"name": "trash_note", "arguments": {"note": WELCOME}}),
                ),
                ("find_tools", json!({"query": "trash"})),
            ],
            Stop::Tools,
        ),
        Step::Reply("I could not.", vec![], Stop::End),
    ]);
    let answer = asked(&v, &run, &model, &bounds());
    assert_eq!(answer.problem, None);
    assert_eq!(answer.said, "I could not.");
    let sent = model.sent();
    let Some(Message::Results(results)) = sent[1].last() else {
        panic!("the calls had no results");
    };
    assert_eq!(results.len(), 4);
    for result in results {
        assert!(result.is_error, "{}", result.content);
        assert!(result.content.contains("a run nobody watches"));
    }
    assert!(everything(&v.dir) == before);
    let set = v
        .kasten
        .open_changes(&run.set.id, &run.session, Instant::now())
        .unwrap();
    assert!(set.is_empty());
    assert!(answer.proposals.is_empty());
}

#[test]
fn its_writes_are_in_the_runs_change_set_and_what_it_read_is_told() {
    let v = vault();
    let run = Run::new(&v.kasten);
    let note = std::fs::read(v.dir.join(WELCOME)).unwrap();
    let model = Fake::new(vec![
        Step::Reply(
            "",
            vec![
                ("read_note", json!({"note": WELCOME})),
                ("append", json!({"note": WELCOME, "markdown": "More."})),
                (
                    "move_note",
                    json!({"note": WELCOME, "project": "photo-organiser"}),
                ),
            ],
            Stop::Tools,
        ),
        Step::Reply("Added a line.", vec![], Stop::End),
    ]);
    let answer = asked(&v, &run, &model, &bounds());
    assert_eq!(answer.problem, None);
    assert_eq!(answer.said, "Added a line.");
    assert_eq!(answer.read, [WELCOME]);
    assert_eq!(answer.proposals.len(), 1);
    assert_eq!(answer.turns, 2);
    assert!(answer.tokens > 0 && answer.dollars.is_none());
    let set = v.kasten.load_changes(&run.set.id).unwrap();
    assert_eq!(set.paths(), [WELCOME]);
    // Neither added to nor moved.
    assert_eq!(std::fs::read(v.dir.join(WELCOME)).unwrap(), note);
}

#[test]
fn it_is_ended_at_each_limit() {
    let v = vault();
    let reads = || {
        (0..10)
            .map(|n| {
                Step::Reply(
                    "",
                    vec![("search", json!({"query": format!("word {n}")}))],
                    Stop::Tools,
                )
            })
            .collect::<Vec<_>>()
    };
    let model = Fake::new(reads());
    let few = Bounds {
        turns: 3,
        ..bounds()
    };
    let answer = asked(&v, &Run::new(&v.kasten), &model, &few);
    assert_eq!(model.sent().len(), 3);
    assert!(answer.problem.unwrap().contains("3 requests"));

    let model = Fake::new(reads());
    let small = Bounds {
        tokens: 1_000,
        ..bounds()
    };
    let answer = asked(&v, &Run::new(&v.kasten), &model, &small);
    assert!(model.sent().is_empty(), "not even the first request fits");
    assert!(answer.problem.unwrap().contains("1000 tokens"));

    let model = Fake::new(vec![Step::Hang("Thinking")]);
    let short = Bounds {
        time: Duration::from_millis(100),
        ..bounds()
    };
    let answer = asked(&v, &Run::new(&v.kasten), &model, &short);
    assert!(answer.problem.unwrap().contains("limit"));
}

#[test]
fn stop_ends_a_request_that_hangs_and_a_failure_is_told_without_secrets() {
    let v = vault();
    let run = Run::new(&v.kasten);
    let model = Fake::new(vec![Step::Hang("Thinking")]);
    let answer = Mutex::new(None);
    std::thread::scope(|scope| {
        scope.spawn(|| *answer.lock().unwrap() = Some(asked(&v, &run, &model, &bounds())));
        std::thread::sleep(Duration::from_millis(150));
        run.cancel.store(true, Ordering::SeqCst);
    });
    let answer = answer.into_inner().unwrap().unwrap();
    assert_eq!(answer.problem.as_deref(), Some("It was stopped."));

    let model = Fake::new(vec![Step::Fail("Refused the key sk-abc123")]);
    let answer = asked(&v, &Run::new(&v.kasten), &model, &bounds());
    assert_eq!(answer.problem.as_deref(), Some("Refused the key …"));
}
