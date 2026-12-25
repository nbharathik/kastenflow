//! A chat set to Look only: it reads, and nothing it is told or tries to do
//! changes a note. Set another way again, it writes as before, and that can
//! be undone.

use kasten_core::Instant;
use serde_json::{Value, json};

use super::turns::{request, results, turn};
use super::{Fake, Seen, Step, Vault, vault};
use crate::chat::cli::args::{claude_args, claude_args_for, claude_looks, opencode_looks};
use crate::chat::cli::mcp::{self, McpServer};
use crate::chat::model::Stop;
use crate::chat::threads::Chats;
use crate::chat::{ChatRequest, WriteMode};

fn looking(chat: &str, text: &str) -> ChatRequest {
    ChatRequest {
        writes: WriteMode::Look,
        ..request(chat, text)
    }
}

fn add_note() -> Step {
    Step::Reply(
        "",
        vec![(
            "create_note",
            json!({"type": "card", "title": "Never asked for", "body": "x"}),
        )],
        Stop::Tools,
    )
}

fn has_note(v: &Vault) -> bool {
    std::fs::read_dir(v.dir.join("inbox")).unwrap().any(|file| {
        let text = std::fs::read_to_string(file.unwrap().path()).unwrap_or_default();
        text.contains("Never asked for")
    })
}

#[test]
fn it_reads_and_a_call_that_writes_is_refused_and_nothing_is_staged() {
    let v = vault();
    let chats = Chats::default();
    let model = Fake::new(vec![
        Step::Reply("", vec![("list_projects", json!({}))], Stop::Tools),
        add_note(),
        Step::Reply(
            "",
            vec![(
                "batch",
                json!({"ops": [{"op": "create_note", "type": "card", "title": "Never asked for"}]}),
            )],
            Stop::Tools,
        ),
        Step::Reply("I would add a card.", vec![], Stop::End),
    ]);
    let seen = Seen::new();
    turn(&chats, &v, &model, &seen, looking("c1", "Add a card"));

    let sent = model.sent();
    assert!(!results(&sent[1][2])[0].is_error, "reading works");
    for (at, name) in [(2, "create_note"), (3, "batch")] {
        let refused = &results(sent[at].last().unwrap())[0];
        assert!(refused.is_error, "{name}");
        assert!(refused.content.contains("Look only"), "{}", refused.content);
    }
    assert!(!has_note(&v));
    assert!(
        chats
            .changes("c1")
            .is_none_or(|set| set.lock().unwrap().is_empty())
    );
    assert!(model.systems()[0].contains("This chat only looks"));
}

#[test]
fn set_another_way_it_writes_again_and_that_can_be_undone() {
    let v = vault();
    let chats = Chats::default();
    let model = Fake::new(vec![
        add_note(),
        Step::Reply("Not done.", vec![], Stop::End),
        add_note(),
        Step::Reply("Done.", vec![], Stop::End),
    ]);
    let seen = Seen::new();
    turn(&chats, &v, &model, &seen, looking("c1", "Add a card"));
    assert!(!has_note(&v));
    let answer = turn(&chats, &v, &model, &seen, request("c1", "Now do it"));
    assert!(has_note(&v));
    assert!(!model.systems()[2].contains("This chat only looks"));
    v.kasten
        .undo_session(&answer.session, Instant::now())
        .unwrap();
    assert!(!has_note(&v));
}

#[test]
fn a_coding_agent_is_given_only_the_tools_that_read() {
    let writes: Vec<String> = kasten_mcp::tools::specs()
        .into_iter()
        .filter(|tool| !tool.read_only)
        .map(|tool| tool.name)
        .collect();
    // It could run any other.
    assert!(writes.iter().any(|name| name == "use_tool"));
    let args = claude_looks(claude_args("c.json", Some("abc")), false);
    let after = |option: &str| {
        let at = args.iter().position(|arg| arg == option).unwrap();
        args[at + 1].split(',').collect::<Vec<_>>()
    };
    let (allowed, taken) = (after("--allowedTools"), after("--disallowedTools"));
    assert!(allowed.contains(&"mcp__kasten__read_note"));
    assert!(!allowed.iter().any(|name| name.contains('*')));
    assert!(taken.contains(&"Write") && taken.contains(&"Bash"));
    for name in &writes {
        let named = format!("mcp__kasten__{name}");
        assert!(!allowed.contains(&named.as_str()), "{name}");
        assert!(taken.contains(&named.as_str()), "{name}");
    }

    let server = mcp::looking(McpServer {
        command: "kasten".to_owned(),
        args: vec!["--mcp".to_owned()],
    });
    assert_eq!(server.args, ["--mcp", "--tools", "all"]);
    for (key, value) in opencode_looks(&server, false) {
        let value: serde_json::Value = serde_json::from_str(&value).unwrap_or_default();
        let rules = match key.as_str() {
            "OPENCODE_CONFIG_CONTENT" => &value["permission"],
            "OPENCODE_PERMISSION" => &value,
            _ => continue,
        };
        assert_eq!(rules["*"], "deny");
        assert_eq!(rules["kasten_read_note"], "allow");
        assert!(rules.get("kasten_*").is_none());
        for name in &writes {
            assert!(rules.get(format!("kasten_{name}")).is_none(), "{name}");
        }
    }
}

#[test]
fn a_chat_that_looks_reads_no_files_while_something_is_hidden() {
    let args = claude_looks(claude_args_for("c.json", None, true), true);
    let after = |option: &str| {
        let at = args.iter().position(|a| a == option).unwrap();
        args[at + 1].clone()
    };
    let taken = after("--disallowedTools");
    for tool in ["Read", "Grep", "Glob", "Bash", "Write"] {
        assert!(taken.split(',').any(|t| t == tool), "{tool}: {taken}");
    }
    assert!(after("--append-system-prompt").contains("hidden from AI"));
    let server = McpServer {
        command: "kasten".into(),
        args: vec!["mcp".into()],
    };
    for (name, value) in opencode_looks(&server, true) {
        let rules: Value = match name.as_str() {
            "OPENCODE_PERMISSION" => serde_json::from_str(&value).unwrap(),
            "OPENCODE_CONFIG_CONTENT" => {
                serde_json::from_str::<Value>(&value).unwrap()["permission"].clone()
            }
            _ => continue,
        };
        assert_eq!(rules["*"], "deny");
        for tool in ["read", "glob", "grep", "list"] {
            assert_ne!(rules[tool], "allow", "{name}: {tool}");
        }
    }
}
