//! A program watched to its end, played from a script.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use kasten_core::automation::Answer;
use serde_json::{Value, json};

use super::super::claude::ClaudeReader;
use super::super::codex::CodexReader;
use super::super::watch::{Bounds, Reader, watch};
use super::super::words::clean;
use super::bounds;
use crate::chat::cli::process::{Recv, Transport};

/// Says its lines, then ends by itself with a code, or runs on until it is ended.
struct Script {
    lines: VecDeque<Recv>,
    code: Option<i32>,
    runs_on: bool,
    killed: bool,
    told: String,
}

impl Transport for Script {
    fn send_line(&mut self, line: &str) -> Result<(), String> {
        self.told.push_str(line);
        Ok(())
    }

    fn close_input(&mut self) {}

    fn recv(&mut self, wait: Duration) -> Recv {
        if self.killed {
            return Recv::Ended(None);
        }
        match self.lines.pop_front() {
            Some(line) => line,
            None if self.runs_on => {
                std::thread::sleep(wait.min(Duration::from_millis(5)));
                Recv::Quiet
            }
            None => Recv::Ended(self.code),
        }
    }

    fn kill(&mut self) {
        self.killed = true;
    }
}

fn script(lines: &[Value]) -> Script {
    Script {
        lines: lines.iter().map(|l| Recv::Out(l.to_string())).collect(),
        code: Some(0),
        runs_on: false,
        killed: false,
        told: String::new(),
    }
}

fn play(script: &mut Script, reader: &mut dyn Reader, bounds: &Bounds) -> Answer {
    watch(script, "Do it", reader, bounds, &AtomicBool::new(false))
}

fn claude(script: &mut Script, bounds: &Bounds) -> Answer {
    play(script, &mut ClaudeReader::default(), bounds)
}

fn codex(script: &mut Script, bounds: &Bounds) -> Answer {
    play(script, &mut CodexReader, bounds)
}

fn init(tools: Value) -> Value {
    json!({"type": "system", "subtype": "init", "session_id": "s", "tools": tools,
        "mcp_servers": [{"name": "kasten", "status": "connected"}]})
}

fn says(id: &str, content: Value, input: u64) -> Value {
    json!({"type": "assistant", "message": {"id": id, "content": content, "usage": {
        "input_tokens": input, "cache_read_input_tokens": 90_000, "output_tokens": 10}}})
}

fn uses(call: &str, tool: &str, args: Value) -> Value {
    json!([{"type": "tool_use", "id": call, "name": tool, "input": args}])
}

fn gives(call: &str, answer: Value) -> Value {
    json!({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": call,
        "content": [{"type": "text", "text": answer.to_string()}]}]}})
}

#[test]
fn a_whole_run_of_claude_code_is_counted() {
    let mut run = script(&[
        init(json!(["mcp__kasten__read_note"])),
        says("m1", json!([{"type": "text", "text": "Looking"}]), 100),
        // The same answer goes on in a second line: one request.
        says(
            "m1",
            uses("c1", "mcp__kasten__read_note", json!({"note": "A"})),
            100,
        ),
        gives("c1", json!({"path": "library/a.md", "body": "x"})),
        says(
            "m2",
            uses("c2", "mcp__kasten__move_note", json!({"note": "A"})),
            50,
        ),
        gives("c2", json!({"status": "pending_review", "proposal": "P1"})),
        json!({"type": "a_line_of_a_later_version"}),
        json!({"type": "result", "subtype": "success", "is_error": false, "result": "Moved one.",
            "total_cost_usd": 0.12, "usage": {"input_tokens": 150, "output_tokens": 60}}),
    ]);
    let answer = claude(&mut run, &bounds());
    assert_eq!(answer.problem, None);
    assert_eq!(run.told, "Do it");
    assert_eq!(answer.said, "Moved one.");
    assert_eq!(answer.read, ["library/a.md"]);
    assert_eq!(answer.proposals, ["P1"]);
    assert_eq!(answer.turns, 2);
    assert_eq!(answer.tokens, 210, "what was kept from before is left out");
    assert_eq!(answer.dollars, Some(0.12));
}

#[test]
fn a_program_that_runs_on_is_ended_at_each_limit() {
    let many: Vec<Value> = (0..30)
        .map(|n| says(&format!("m{n}"), json!([]), 1_000))
        .collect();
    let mut run = script(&many);
    let few = Bounds {
        turns: 3,
        ..bounds()
    };
    let answer = claude(&mut run, &few);
    assert!(run.killed);
    assert_eq!(answer.turns, 4, "ended as the fourth began");
    assert!(answer.problem.unwrap().contains("3 requests"));

    let mut run = script(&many);
    let small = Bounds {
        tokens: 5_000,
        ..bounds()
    };
    let answer = claude(&mut run, &small);
    assert!(run.killed);
    assert!(answer.problem.unwrap().contains("5000 tokens"));

    let short = Bounds {
        time: Duration::from_millis(60),
        ..bounds()
    };
    for reader in [
        &mut ClaudeReader::default() as &mut dyn Reader,
        &mut CodexReader,
    ] {
        let mut run = script(&[]);
        run.runs_on = true;
        let answer = play(&mut run, reader, &short);
        assert!(run.killed);
        assert!(answer.problem.unwrap().contains("limit of 0 minutes"));
    }

    let mut run = script(&[
        json!({"type": "result", "subtype": "success", "result": "Done",
        "total_cost_usd": 0.9}),
    ]);
    let answer = claude(&mut run, &bounds());
    assert!(answer.problem.unwrap().contains("$0.50"));

    // Codex tells its tokens at the end only: until then the texts are counted.
    let call = json!({"type": "item.completed", "item": {"type": "mcp_tool_call",
        "server": "kasten", "tool": "search", "arguments": {}, "status": "completed",
        "result": {"content": [{"type": "text", "text": "x".repeat(8_000)}]}}});
    let mut run = script(&vec![call; 10]);
    let answer = codex(&mut run, &small);
    assert!(run.killed);
    assert_eq!(answer.turns, 3);
    assert!(answer.problem.unwrap().contains("5000 tokens"));
}

#[test]
fn stop_ends_it_and_one_that_lingers_when_done_is_ended_without_blame() {
    let mut run = script(&[]);
    run.runs_on = true;
    let cancel = AtomicBool::new(false);
    cancel.store(true, Ordering::SeqCst);
    let answer = watch(&mut run, "Do it", &mut CodexReader, &bounds(), &cancel);
    assert!(run.killed);
    assert_eq!(answer.problem.as_deref(), Some("It was stopped."));

    let mut run = script(&[json!({"type": "result", "subtype": "success", "result": "Done"})]);
    run.runs_on = true;
    let answer = claude(&mut run, &bounds());
    assert!(run.killed);
    assert_eq!((answer.problem, answer.said.as_str()), (None, "Done"));
}

#[test]
fn a_tool_it_was_never_given_ends_claude_code() {
    let mut run = script(&[init(json!(["mcp__kasten__search", "Bash"]))]);
    run.runs_on = true;
    let answer = claude(&mut run, &bounds());
    assert!(run.killed);
    assert!(answer.problem.unwrap().contains("tool of its own (Bash)"));

    let mut run = script(&[says("m", uses("c", "WebFetch", json!({})), 1)]);
    run.runs_on = true;
    let answer = claude(&mut run, &bounds());
    assert!(run.killed);
    assert!(answer.problem.unwrap().contains("tried to use WebFetch"));
}

#[test]
fn a_command_a_file_change_a_search_or_a_foreign_tool_ends_codex() {
    let items = [
        (
            json!({"type": "command_execution", "command": "ls"}),
            "run a command",
        ),
        (
            json!({"type": "file_change", "changes": []}),
            "change a file",
        ),
        (
            json!({"type": "web_search", "query": "x"}),
            "search the web",
        ),
        (
            json!({"type": "mcp_tool_call", "server": "mail", "tool": "search"}),
            "a tool it was not given",
        ),
        (
            json!({"type": "mcp_tool_call", "server": "kasten", "tool": "trash_note"}),
            "a tool it was not given",
        ),
    ];
    for (item, words) in items {
        for event in ["item.started", "item.completed"] {
            let mut run = script(&[json!({"type": event, "item": item})]);
            run.runs_on = true;
            let answer = codex(&mut run, &bounds());
            assert!(run.killed, "{item}");
            let problem = answer.problem.unwrap();
            assert!(problem.contains(words), "{problem}");
        }
    }
}

#[test]
fn a_whole_run_of_codex_is_counted() {
    let mut run = script(&[
        json!({"type": "thread.started", "thread_id": "t"}),
        json!({"type": "turn.started"}),
        json!({"type": "item.started", "item": {"type": "something_new"}}),
        json!({"type": "error", "message": "Reconnecting 1/5"}),
        json!({"type": "item.completed", "item": {"type": "mcp_tool_call", "server": "kasten",
            "tool": "read_note", "arguments": {"note": "library/a.md"}, "status": "completed",
            "result": {"content": [{"type": "text", "text": "{\"path\":\"library/a.md\"}"}]}}}),
        json!({"type": "item.completed", "item": {"type": "agent_message", "text": "Read one."}}),
        json!({"type": "turn.completed", "usage": {"input_tokens": 900,
            "cached_input_tokens": 600, "output_tokens": 40}}),
    ]);
    let answer = codex(&mut run, &bounds());
    assert_eq!(answer.problem, None);
    assert_eq!(answer.said, "Read one.");
    assert_eq!(answer.read, ["library/a.md"]);
    assert_eq!((answer.turns, answer.tokens), (2, 340));
    assert_eq!(answer.dollars, None);
}

#[test]
fn a_run_that_did_not_finish_is_never_taken_for_done() {
    for kind in [
        "error_max_turns",
        "error_max_budget_usd",
        "error_of_a_later_version",
    ] {
        let mut run = script(&[json!({"type": "result", "subtype": kind, "is_error": false})]);
        assert!(claude(&mut run, &bounds()).problem.is_some(), "{kind}");
    }
    let mut run = script(&[says("m", json!([{"type": "text", "text": "Half"}]), 1)]);
    assert!(claude(&mut run, &bounds()).problem.is_some());
    let mut run = script(&[json!({"type": "turn.failed", "error": {"message": "No room"}})]);
    let problem = codex(&mut run, &bounds()).problem.unwrap();
    assert_eq!(problem, "Codex stopped: No room.");
    // An option it does not know, and a sign-in that is missing, say what to do.
    let mut run = script(&[]);
    run.code = Some(1);
    run.lines.push_back(Recv::Err(
        "error: unknown option '--max-budget-usd'".to_owned(),
    ));
    let problem = claude(&mut run, &bounds()).problem.unwrap();
    assert!(problem.contains("Update Claude Code"), "{problem}");
    let mut run = script(&[
        json!({"type": "result", "subtype": "success", "is_error": true,
        "result": "Not logged in · Please run /login"}),
    ]);
    let problem = claude(&mut run, &bounds()).problem.unwrap();
    assert!(problem.contains("not signed in"), "{problem}");
}

#[test]
fn an_error_keeps_no_key_no_token_and_no_folder_of_the_person() {
    let said = clean(
        "Failed at C:\\Users\\Ada\\notes and /home/ada/.codex/auth.json with sk-ant-api03-abc \
         Authorization: Bearer eyJhbGciOi.x.y token=ghp_abcdefghij for ada@example.org at \
         https://ada:pw@api.example.org/v1/x?key=1 (id 0123456789abcdef0123456789abcdef) read/write",
    );
    for private in [
        "Ada",
        "ada",
        "sk-",
        "eyJ",
        "ghp_",
        "pw",
        "key=1",
        "0123456789",
    ] {
        assert!(!said.contains(private), "{private}: {said}");
    }
    assert!(
        said.contains("api.example.org") && said.contains("read/write"),
        "{said}"
    );
    assert!(clean(&"word ".repeat(10_000)).chars().count() <= 301);
}
