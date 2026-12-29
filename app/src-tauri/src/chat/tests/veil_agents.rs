//! Hidden from AI and coding agents: what an agent's program is sent, what it
//! may use while something is hidden, and when it must forget.

use std::collections::BTreeSet;

use serde_json::json;

use super::Scratch;
use super::veil::{CARD, ROADMAP, TITLE, WORDS, hide, silent, with_words};
use crate::chat::cli::Agent;
use crate::chat::cli::args::{claude_args_for, opencode_env_for};
use crate::chat::cli::mcp::McpServer;
use crate::chat::cli::sessions::Sessions;
use crate::chat::model::Message;
use crate::chat::veil;

#[test]
fn an_agent_is_sent_no_name_and_no_number_that_could_mean_another_page() {
    let v = with_words();
    hide(&v, CARD);
    let words = format!(
        "<context>\nFrom:\n\n<note title=\"x\" path=\"{CARD}\">\n{WORDS}\n</note>\n</context>\n\nSee [[{TITLE}]]"
    );
    let sent = veil::for_agent(
        &v.kasten,
        &[Message::User(words), Message::User("More".to_owned())],
    );
    silent(sent.as_str());
    assert!(
        sent.as_str().ends_with("See [[hidden page 0]]\n\nMore"),
        "{}",
        sent.as_str()
    );
}

#[test]
fn an_agent_has_no_file_tools_while_something_is_hidden() {
    let after = |args: &[String], flag: &str| {
        args[args.iter().position(|a| a == flag).unwrap() + 1].clone()
    };
    let closed = after(&claude_args_for("c.json", None, true), "--disallowedTools");
    for tool in ["Write", "Read", "Glob", "Grep", "Bash"] {
        assert!(closed.split(',').any(|t| t == tool), "{tool} in {closed}");
    }
    let open = after(&claude_args_for("c.json", None, false), "--disallowedTools");
    assert!(!open.split(',').any(|t| t == "Read"));
    let server = McpServer {
        command: "kasten".to_owned(),
        args: vec![],
    };
    for (name, value) in opencode_env_for(&server, true) {
        if !name.contains("PERMISSION") && !name.contains("CONFIG_CONTENT") {
            continue;
        }
        let value: serde_json::Value = serde_json::from_str(&value).unwrap();
        let rules = value.get("permission").unwrap_or(&value);
        for tool in ["read", "glob", "grep", "list", "bash"] {
            assert_eq!(rules[tool], "deny", "{name}: {tool}");
        }
        assert_eq!(rules["kasten_*"], "allow");
    }
}

#[test]
fn an_agent_forgets_a_conversation_that_held_the_page_once() {
    let dir = Scratch::new();
    let sessions = Sessions::default();
    sessions.open(&dir.0);
    let hidden = BTreeSet::from([CARD.to_owned()]);
    sessions.set("c1", Agent::ClaudeCode, "one");
    assert!(!sessions.left_behind("c1", Agent::ClaudeCode, &BTreeSet::new()));
    assert!(sessions.left_behind("c1", Agent::ClaudeCode, &hidden));
    assert_eq!(sessions.get("c1", Agent::ClaudeCode), None);
    sessions.set("c1", Agent::ClaudeCode, "two");
    sessions.remember_hidden("c1", hidden.clone());
    sessions.set("c1", Agent::ClaudeCode, "two");
    // Also after a restart.
    let again = Sessions::default();
    again.open(&dir.0);
    assert!(!again.left_behind("c1", Agent::ClaudeCode, &hidden));
    assert_eq!(again.get("c1", Agent::ClaudeCode).as_deref(), Some("two"));
}

#[test]
fn what_a_chat_touched_is_read_from_its_screen_without_the_question_being_sent() {
    let v = with_words();
    hide(&v, CARD);
    let now = v.kasten.veil();
    let tool = |path: &str| json!({"role": "assistant", "parts": [{"kind": "tool", "result": {"paths": [path]}}]});
    let asked = |path: &str, text: &str| json!({"role": "user", "text": text, "context": [{"kind": "note", "ref": [path]}]});
    let found = |messages: serde_json::Value| {
        let mut into = BTreeSet::new();
        veil::touched(
            &now,
            &json!({"messages": messages}),
            &[Message::User("Now".to_owned())],
            &mut into,
        );
        into.len()
    };
    assert_eq!(found(json!([asked(ROADMAP, "Hi"), tool(CARD)])), 1);
    assert_eq!(found(json!([asked(CARD, "Hi"), tool(ROADMAP)])), 1);
    assert_eq!(
        found(json!([
            asked(ROADMAP, "Hi"),
            tool(ROADMAP),
            asked(CARD, "Now")
        ])),
        0
    );
}
