//! Three agents at work in one vault, each with a server of its own: who does
//! what can be seen, one that is turned off gets nothing, one that is paused
//! only reads, and two on one page do not write over each other.

mod common;

use common::{Client, TempDir, vault};
use kasten_core::agent::Via;
use kasten_core::config_keys::{AgentAccess, AgentMode};
use kasten_core::history::Actor;
use kasten_core::{AgentNow, AgentState, Instant, Kasten};
use serde_json::{Value, json};

const ROADMAP: &str = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const DRAFT: &str = "projects/note-taking-study/pages/report-draft.md";

fn now_in(k: &Kasten) -> Vec<AgentNow> {
    k.agents_now(0, Instant::now()).unwrap().agents
}

fn of(k: &Kasten, client: &str) -> AgentNow {
    let mut all: Vec<AgentNow> = now_in(k)
        .into_iter()
        .filter(|a| a.client == client)
        .collect();
    assert_eq!(all.len(), 1, "{client} is listed once: {all:?}");
    all.remove(0)
}

/// The section's text replaced by nearly all of it, so that no limit on removed text comes first.
fn questions(first: &str) -> Value {
    let rest = r"
2. Do we need $O(n \log n)$ matching, or is a hash join enough?

```rust
fn score(a: &Photo, b: &Photo) -> f64 {
    distance(a, b) / a.size().diagonal()
}
```
";
    let markdown = format!("1. {first}{rest}");
    json!({"note": ROADMAP, "heading": "Open questions", "markdown": markdown})
}

fn three(v: &TempDir) -> [Client; 3] {
    ["claude-code", "codex", "cursor"].map(|name| Client::start(&v.0, name))
}

/// The server's note of a connection follows the handshake, which waits for no answer.
fn wait_for(what: &str, mut is: impl FnMut() -> bool) {
    let started = std::time::Instant::now();
    while !is() {
        assert!(started.elapsed().as_secs() < 10, "waited too long: {what}");
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

#[test]
fn one_look_says_who_does_what() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let [mut claude, mut codex, cursor] = three(&v);
    wait_for("three connections", || now_in(&k).len() == 3);

    claude
        .call(
            "append",
            json!({"note": ROADMAP, "markdown": "One more phase."}),
        )
        .unwrap();
    codex.call("read_note", json!({"note": DRAFT})).unwrap();

    let writer = of(&k, "claude-code");
    assert_eq!(writer.via, Via::Mcp);
    assert_eq!(writer.state, AgentState::Working);
    let doing = writer.doing.unwrap();
    assert_eq!(doing.words, "Changing “Photo organiser roadmap”");
    assert_eq!(doing.path.as_deref(), Some(ROADMAP));
    assert_eq!(
        (writer.changes, writer.pages.as_slice()),
        (1, &[ROADMAP.to_owned()][..])
    );
    assert!(
        k.sessions(5)
            .unwrap()
            .iter()
            .any(|s| Some(&s.id) == writer.session.as_ref())
    );

    let reader = of(&k, "codex");
    let doing = reader.doing.unwrap();
    assert!(doing.words.starts_with("Reading “"), "{}", doing.words);
    assert_eq!((doing.path.as_deref(), reader.changes), (Some(DRAFT), 0));

    let quiet = of(&k, "cursor");
    assert_eq!((quiet.state, quiet.doing), (AgentState::Connected, None));

    // One that hangs up is gone from the list, unless it did something.
    drop(cursor);
    assert!(now_in(&k).iter().all(|a| a.client != "cursor"));
    drop(claude);
    let left = of(&k, "claude-code");
    assert_eq!((left.state, left.changes), (AgentState::Idle, 1));
}

#[test]
fn one_that_is_off_gets_nothing_and_one_that_is_paused_only_reads() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let [mut claude, mut codex, mut cursor] = three(&v);
    let set = |client: &str, access| {
        k.set_agent_access(&Actor::Human, client, access, Instant::now())
            .unwrap();
        // The servers look at the settings file at most every 100 ms.
        std::thread::sleep(std::time::Duration::from_millis(250));
    };
    set("claude-code", AgentAccess::Off);
    set("codex", AgentAccess::Paused);
    let before = k.read(ROADMAP).unwrap().hash;

    for (tool, args) in [
        ("read_note", json!({"note": ROADMAP})),
        ("search", json!({"query": "photo"})),
        ("server_status", json!({})),
        ("append", json!({"note": ROADMAP, "markdown": "No."})),
    ] {
        let refused = claude.call(tool, args).unwrap_err();
        assert!(
            refused.contains("is turned off in this vault"),
            "{tool}: {refused}"
        );
    }
    // The tool that stands in for others, and what is read without a tool.
    let refused = claude
        .call(
            "use_tool",
            json!({"tool": "read_note", "arguments": {"note": ROADMAP}}),
        )
        .unwrap_err();
    assert!(refused.contains("is turned off"), "{refused}");
    for (method, params) in [
        ("prompts/list", json!({})),
        ("prompts/get", json!({"name": "any"})),
        ("resources/read", json!({"uri": "kasten://any"})),
    ] {
        let answer = claude.request(method, params).to_string();
        assert!(answer.contains("is turned off"), "{method}: {answer}");
    }
    codex.call("read_note", json!({"note": ROADMAP})).unwrap();
    let refused = codex
        .call("append", json!({"note": ROADMAP, "markdown": "No."}))
        .unwrap_err();
    assert!(refused.contains("is paused in this vault"), "{refused}");
    assert_eq!(k.read(ROADMAP).unwrap().hash, before);

    // The third is not held back, and the first is not once it is let in again.
    cursor
        .call("append", json!({"note": ROADMAP, "markdown": "Yes."}))
        .unwrap();
    set("claude-code", AgentAccess::On);
    claude.call("read_note", json!({"note": ROADMAP})).unwrap();

    // Held to review, its changes wait.
    k.set_agent_own_mode(
        &Actor::Human,
        "claude-code",
        Some(AgentMode::Review),
        Instant::now(),
    )
    .unwrap();
    std::thread::sleep(std::time::Duration::from_millis(250));
    let kept = claude
        .call("append", json!({"note": ROADMAP, "markdown": "Later."}))
        .unwrap();
    assert_eq!(kept["status"], json!("pending_review"), "{kept}");
    assert_eq!(of(&k, "claude-code").waiting, 1);
}

#[test]
fn a_page_someone_else_changed_since_it_was_read_is_not_written_over() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let [mut claude, mut codex, _cursor] = three(&v);
    claude.call("read_note", json!({"note": ROADMAP})).unwrap();
    codex.call("read_note", json!({"note": ROADMAP})).unwrap();
    codex
        .call("replace_section", questions("Only this one?"))
        .unwrap();

    let refused = claude
        .call("replace_section", questions("Or this one?"))
        .unwrap_err();
    assert!(refused.contains("changed since you read it"), "{refused}");
    assert!(k.read(ROADMAP).unwrap().text.contains("Only this one?"));

    // Read again, it may; and adding never needed it.
    claude
        .call("read_page_blocks", json!({"note": ROADMAP}))
        .unwrap();
    claude
        .call("replace_section", questions("Or this one?"))
        .unwrap();
    codex
        .call("append", json!({"note": ROADMAP, "markdown": "Added."}))
        .unwrap();
    let text = k.read(ROADMAP).unwrap().text;
    assert!(
        text.contains("Or this one?") && text.contains("Added."),
        "{text}"
    );

    let together = k.agents_now(0, Instant::now()).unwrap().together;
    let mut clients = together
        .into_iter()
        .find(|t| t.path == ROADMAP)
        .expect("two on one page are told")
        .clients;
    clients.sort();
    assert_eq!(clients, ["claude-code", "codex"]);
}
