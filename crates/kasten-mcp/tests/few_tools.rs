//! An agent as it is served when nothing is said: it is sent the few tools
//! most requests need, finds the others and uses them, by the same rules; what
//! it is sent stays small; and a small change to a page is a small change.

mod common;

use common::{Client, vault};
use kasten_core::Kasten;
use kasten_core::frontmatter::split;
use serde_json::{Value, json};

/// The most the few tools may come to on the wire, in bytes, and the most an agent is told first.
const LIST_BUDGET: usize = 24_000;
const TOLD_BUDGET: usize = 2_600;

const ULID: &str = "01K8ZQ5T3V9W2X4Y6Z8A0B1C2D";

const PAGE: &str = "library/harbour-notes.md";
const TEXT: &str = "---\ntitle: Harbour notes\ntype: page\nmy-key: [1,  2]\n---\nLead line.\n\n## Plan\n\nThis paragraph says in a great many words what could be said in very few of them.\n\n* one\n*   two\n\n## Rest\n\nUntouched   text, which is long enough that a shorter paragraph above it is no large part of the page: the harbour opens at seven, the crane is mended, and the boats come in on Thursdays.\n";

fn with_page(v: &common::TempDir) {
    std::fs::write(v.0.join(PAGE), TEXT).unwrap();
    Kasten::open(&v.0).unwrap().commit_external().unwrap();
}

#[test]
fn an_agent_is_sent_few_tools_and_few_words() {
    let v = vault();
    let mut c = Client::start_few(&v.0, "claude-code");
    let list = c.request("tools/list", json!({}));
    let tools = list["tools"].as_array().unwrap();
    let bytes = Value::Array(tools.clone()).to_string().len();
    eprintln!(
        "{} tools: {bytes} bytes; told {}",
        tools.len(),
        c.instructions.len()
    );
    assert!(tools.len() < 40, "{} tools", tools.len());
    assert!(bytes <= LIST_BUDGET, "{bytes} bytes");
    assert!(
        c.instructions.len() <= TOLD_BUDGET,
        "{}",
        c.instructions.len()
    );
    // Said in the same words and the same order each time, so a provider can keep it.
    assert_eq!(c.request("tools/list", json!({})), list);
    for tool in ["find_tools", "use_tool", "edit_page", "undo_session"] {
        assert!(tools.iter().any(|t| t["name"] == tool), "{tool}");
    }
}

#[test]
fn the_other_tools_are_found_and_used_in_the_same_session() {
    let v = vault();
    let mut c = Client::start_few(&v.0, "claude-code");
    let groups = c.call("find_tools", json!({})).unwrap();
    assert!(groups["groups"].as_array().unwrap().len() > 8, "{groups}");
    let found = c
        .call("find_tools", json!({"query": "add a comment to a page"}))
        .unwrap();
    assert_eq!(found["tools"][0]["name"], "add_comment", "{found}");
    assert!(found["tools"][0]["arguments"]["properties"].is_object());
    let slides = c.call("find_tools", json!({"query": "slides"})).unwrap();
    assert!(slides["how"].as_str().unwrap().contains("lint_deck"));

    let made = c.call("capture", json!({"markdown": "A thought"})).unwrap();
    let used = c
        .call(
            "use_tool",
            json!({"tool": "create_project", "arguments": {"title": "Harbour"}}),
        )
        .unwrap();
    assert_eq!(used["status"], "done", "{used}");
    assert_eq!(used["session"], made["session"]);
    // Arguments sent as text are read, and wrong ones come back with the right ones.
    let deck = json!({"outline": common::OUTLINE}).to_string();
    let deck = c
        .call(
            "use_tool",
            json!({"tool": "create_deck", "arguments": deck}),
        )
        .unwrap();
    assert_eq!(deck["session"], made["session"], "{deck}");
    let wrong = c
        .call(
            "use_tool",
            json!({"tool": "set_parent", "arguments": {"page": "x"}}),
        )
        .unwrap_err();
    assert!(wrong.contains("set_parent"), "{wrong}");
    let none = c
        .call("use_tool", json!({"tool": "merge_pages"}))
        .unwrap_err();
    assert!(none.contains("merge_notes"), "{none}");
    // A tool of a plugin that is off says who turns it on; one known by its name may be called by it.
    let off = c
        .call("use_tool", json!({"tool": "latex_list"}))
        .unwrap_err();
    assert!(off.contains("Settings"), "{off}");
    assert!(c.call("list_tags", json!({})).is_ok());
    let status = c.call("server_status", json!({})).unwrap();
    assert_eq!(status["tools"]["sent"], "few", "{status}");
}

#[test]
fn an_animation_is_found_and_put_under_a_heading() {
    let v = vault();
    with_page(&v);
    let mut c = Client::start_few(&v.0, "claude-code");
    let found = c
        .call(
            "find_tools",
            json!({"query": "make an animation that shows how a binary search works"}),
        )
        .unwrap();
    assert_eq!(found["tools"][0]["name"], "animation", "{found}");
    let made = c
        .call(
            "use_tool",
            json!({"tool": "animation", "arguments": {
                "action": "make",
                "title": "Binary search",
                "code": "play(create(circle()));",
                "page": "Harbour notes",
                "under": "Plan",
            }}),
        )
        .unwrap();
    assert_eq!(made["status"], "done", "{made}");
    let read = c
        .call(
            "read_page_blocks",
            json!({"note": "Harbour notes", "heading": "Plan", "whole": true}),
        )
        .unwrap();
    assert!(read.to_string().contains(".animation.svg"), "{read}");
}

#[test]
fn make_this_shorter_changes_one_block() {
    let v = vault();
    with_page(&v);
    let mut c = Client::start_few(&v.0, "claude-code");
    let read = c
        .call(
            "read_page_blocks",
            json!({"note": "Harbour notes", "heading": "Plan", "whole": true}),
        )
        .unwrap();
    let block = &read["blocks"][1];
    assert_eq!(read["blocks"].as_array().unwrap().len(), 3, "{read}");
    let edit = |block: &Value, markdown: &str| {
        json!({"note": "Harbour notes", "steps": [{
            "op": "replace",
            "block": {"block": block["id"].as_str().or(block["block"].as_str()), "hash": block["hash"]},
            "markdown": markdown,
        }]})
    };
    let done = c
        .call("edit_page", edit(block, "Say it in few words."))
        .unwrap();
    assert_eq!(done["status"], "done", "{done}");
    let long = "This paragraph says in a great many words what could be said in very few of them.";
    let wanted = TEXT.replace(long, "Say it in few words.");
    let body = |v: &common::TempDir| {
        let text = std::fs::read_to_string(v.0.join(PAGE)).unwrap();
        split(&text).body.to_owned()
    };
    assert_eq!(
        body(&v),
        split(&wanted).body,
        "every other byte is as it was"
    );
    let changed = done["result"]["changed_blocks"].as_array().unwrap();
    assert_eq!(changed.len(), 1, "{done}");
    // The answer is enough to go on with, and says what is wrong with what was written.
    let again = c
        .call("edit_page", edit(&changed[0], "See [[Nowhere at all]]."))
        .unwrap();
    let warnings = again["result"]["warnings"].to_string();
    assert!(
        warnings.contains("Nowhere at all") && warnings.contains("leads nowhere"),
        "{again}"
    );
    // A block that is not as it was read is refused, with what it holds now.
    let stale = c.call("edit_page", edit(block, "Late.")).unwrap_err();
    assert!(stale.contains("Nowhere at all"), "{stale}");
}

#[test]
fn two_runs_of_one_agent_under_one_id_are_one_session_and_one_undo() {
    let v = vault();
    let run = |client: &str, text: &str| {
        let mut c = Client::start_with(&v.0, client, &["--session", ULID]);
        c.call("capture", json!({"markdown": text})).unwrap()["session"].clone()
    };
    assert_eq!(run("claude-code", "First of two"), ULID);
    assert_eq!(run("claude-code", "Second of two"), ULID);
    // Another agent cannot go on in it: it would take back what is not its own.
    assert_ne!(run("someone", "Mine"), ULID);
    let k = Kasten::open(&v.0).unwrap();
    k.undo_session(ULID, kasten_core::Instant::now()).unwrap();
    assert!(k.search("\"of two\"", 9).unwrap().is_empty());
    assert_eq!(k.search("Mine", 9).unwrap().len(), 1);
}

#[test]
fn a_second_agent_in_a_chat_keeps_one_session_and_the_chats_undo_takes_back_both() {
    let v = vault();
    let run = |client: &str, text: &str| {
        let mut c = Client::start_with(&v.0, client, &["--session", ULID]);
        let made = c.call("capture", json!({"markdown": text})).unwrap();
        made["session"].as_str().unwrap().to_owned()
    };
    // The chat began with another model, and the agent is started anew for every message.
    assert_eq!(run("some-model", "Zero of the chat"), ULID);
    let own = run("claude-code", "One of the chat");
    assert_ne!(own, ULID);
    assert_eq!(run("claude-code", "Two of the chat"), own);
    assert_eq!(run("some-model", "Three of the chat"), ULID);
    let k = Kasten::open(&v.0).unwrap();
    let sessions = k.sessions(9).unwrap();
    let beside = sessions.iter().find(|s| s.id == own).unwrap();
    assert_eq!((beside.commits, beside.chat.as_deref()), (2, Some(ULID)));
    let undone = k.undo_chat(ULID, kasten_core::Instant::now()).unwrap();
    assert_eq!(undone.reverted.len(), 4, "{undone:?}");
    assert!(k.search("\"of the chat\"", 9).unwrap().is_empty());
}

#[test]
fn the_users_writing_skills_are_named_first_and_once_more_with_the_first_writing() {
    let v = vault();
    let skill = "---\ntitle: Plain words\ntype: page\ntags: [skill]\nprops:\n  Kind: skill\n  For: [pages]\n  Status: active\n---\nShort sentences.\n";
    std::fs::create_dir_all(v.0.join("projects/skills/pages")).unwrap();
    std::fs::write(v.0.join("projects/skills/pages/plain-words.md"), skill).unwrap();
    let mut c = Client::start_few(&v.0, "claude-code");
    assert!(c.instructions.contains("Plain words"), "{}", c.instructions);
    let first = c.call("capture", json!({"markdown": "One"})).unwrap();
    assert!(
        first["skills"].to_string().contains("Plain words"),
        "{first}"
    );
    let next = c.call("capture", json!({"markdown": "Two"})).unwrap();
    assert!(next.get("skills").is_none(), "{next}");

    // One that the person turned off is told how the server works and nothing of the user's.
    let k = Kasten::open(&v.0).unwrap();
    k.set_agent_access(
        &kasten_core::history::Actor::Human,
        "claude-code",
        kasten_core::config_keys::AgentAccess::Off,
        kasten_core::Instant::now(),
    )
    .unwrap();
    let off = Client::start_few(&v.0, "claude-code");
    assert!(!off.instructions.is_empty() && !off.instructions.contains("Plain words"));
}
