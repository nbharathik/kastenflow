//! An agent that has only the command line is held by the rules of the MCP
//! server: the mode, the limits, locked notes, review and undo by session.

use std::path::{Path, PathBuf};
use std::process::Command;

use kasten_core::agent::Via;
use kasten_core::config_keys::AgentAccess;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, ulid_at};
use serde_json::{Value, json};

struct Vault(PathBuf);

impl Drop for Vault {
    fn drop(&mut self) {
        // Only the test's own folder under the system's temp folder.
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

const AGENTS: [&str; 7] = [
    "CLAUDECODE",
    "CODEX_SANDBOX",
    "CODEX_SANDBOX_NETWORK_DISABLED",
    "OPENCODE",
    "GEMINI_CLI",
    "CURSOR_AGENT",
    "COPILOT_CLI",
];

impl Vault {
    fn new() -> Vault {
        let dir = std::env::temp_dir().join(format!(
            "kasten-cli-agent-{}",
            ulid_at(Instant::now().millis)
        ));
        let vault = Vault(dir);
        assert!(vault.person(&["init", vault.path()]).0);
        vault
    }

    fn path(&self) -> &str {
        self.0.to_str().unwrap()
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut command = Command::new(env!("CARGO_BIN_EXE_kasten"));
        command
            .args(args)
            .env("KASTEN_VAULT", &self.0)
            .env("KASTEN_CONFIG_DIR", self.0.join("config-of-the-test"))
            .env_remove("KASTEN_AGENT")
            .env_remove("KASTEN_SESSION");
        for name in AGENTS {
            command.env_remove(name);
        }
        command
    }

    fn person(&self, args: &[&str]) -> (bool, String) {
        ended(&mut self.command(args))
    }

    /// As the agent `name` runs it.
    fn agent(&self, name: &str, args: &[&str]) -> (bool, String) {
        ended(self.command(args).env("KASTEN_AGENT", name))
    }

    /// A tool that must work: its answer.
    fn tool(&self, tool: &str, args: Value) -> Value {
        let (ok, said) = self.try_tool(tool, args);
        assert!(ok, "{tool}: {said}");
        serde_json::from_str(&said).unwrap()
    }

    fn try_tool(&self, tool: &str, args: Value) -> (bool, String) {
        self.agent("codex", &["tool", tool, "--json", &args.to_string()])
    }

    fn write(&self, path: &str, text: &str) {
        let file = self.0.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    }

    fn read(&self, path: &str) -> String {
        std::fs::read_to_string(self.0.join(path)).unwrap()
    }

    fn config(&self, text: &str) {
        self.write(".kasten/config.yaml", text);
    }
}

/// How a command ended, and what it said: its answer, or its error.
fn ended(command: &mut Command) -> (bool, String) {
    let out = command.output().unwrap();
    let said = if out.status.success() {
        out.stdout
    } else {
        out.stderr
    };
    (
        out.status.success(),
        String::from_utf8(said).unwrap().trim().to_owned(),
    )
}

fn page(title: &str, extra: &str, body: &str) -> String {
    format!("---\ntitle: {title}\ntype: page\n{extra}---\n{body}")
}

#[test]
fn in_review_every_change_waits_whichever_command_the_agent_types() {
    let v = Vault::new();
    v.config("name: Test\nagents:\n  mode: review\n");
    let made = v.tool("capture", json!({"markdown": "A thought"}));
    assert_eq!(made["status"], "pending_review", "{made}");
    // The person's own word for it goes the same way when an agent types it.
    let (ok, said) = v.agent("codex", &["capture", "Another", "thought"]);
    assert!(ok && said.contains("pending_review"), "{said}");
    let k = Kasten::open(&v.0).unwrap();
    assert_eq!(k.proposals().unwrap().len(), 2);
    assert!(k.search("thought", 9).unwrap().is_empty());
    drop(k);
    // It cannot say yes to itself.
    let id = made["proposal"]["id"]
        .as_str()
        .or(made["proposal"].as_str())
        .unwrap_or("x");
    for refused in [
        vec!["accept", id],
        vec!["trust", made["session"].as_str().unwrap()],
        vec!["import", v.path()],
        vec!["restore", "a", "b"],
    ] {
        let (ok, said) = v.agent("codex", &refused);
        assert!(
            !ok && said.contains("for the person"),
            "{refused:?}: {said}"
        );
    }
    assert!(v.person(&["accept", id]).0);
}

#[test]
fn locked_notes_and_limits_hold() {
    let v = Vault::new();
    v.write(
        "library/kept.md",
        &page("Kept", "locked: true\n", "As it is.\n"),
    );
    for n in 0..4 {
        v.write(
            &format!("library/n{n}.md"),
            &page(&format!("Note {n}"), "", "x\n"),
        );
    }
    v.config("name: Test\nguardrails:\n  max_trash_per_session: 2\n");
    v.person(&["reindex"]);
    let (ok, said) = v.try_tool("append", json!({"note": "Kept", "markdown": "More"}));
    assert!(!ok && said.contains("locked"), "{said}");
    assert!(v.read("library/kept.md").ends_with("As it is.\n"));
    // The limit counts all the agent's commands, though each is a program of its own.
    let ended: Vec<Value> = (0..4)
        .map(|n| v.tool("trash_note", json!({"note": format!("Note {n}")}))["status"].clone())
        .collect();
    assert_eq!(ended[..2], [json!("done"), json!("done")]);
    assert_eq!(
        ended[2..],
        [json!("pending_review"), json!("pending_review")]
    );
}

#[test]
fn what_an_agent_did_in_many_commands_is_one_session_and_one_undo() {
    let v = Vault::new();
    let first = v.tool("capture", json!({"markdown": "First"}));
    let (ok, second) = v.agent("codex", &["tool", "capture", "markdown=Second: a = b"]);
    assert!(ok, "{second}");
    let second: Value = serde_json::from_str(&second).unwrap();
    assert_eq!(first["session"], second["session"]);
    // Another agent has a session of its own, and may not take this one back unasked.
    let id = first["session"].as_str().unwrap();
    let (ok, other) = v.agent("gemini-cli", &["undo-session", id]);
    assert!(ok && other.contains("pending_review"), "{other}");
    let mut taken = v.command(&["tool", "undo_session", "--json", "{}"]);
    let (_, taken) = ended(
        taken
            .env("KASTEN_AGENT", "gemini-cli")
            .env("KASTEN_SESSION", id),
    );
    assert!(!taken.contains(id), "{taken}");
    let k = Kasten::open(&v.0).unwrap();
    assert_eq!(k.search("Second", 9).unwrap().len(), 1);
    let sessions = k.sessions(9).unwrap();
    let ours: Vec<_> = sessions.iter().filter(|s| s.client == "codex").collect();
    assert_eq!(ours.len(), 1);
    assert_eq!((ours[0].id.as_str(), ours[0].commits), (id, 2));
    drop(k);
    // Nor by saying it is the other one, when its environment says who it is.
    for (key, name) in [("CLAUDECODE", "1"), ("KASTEN_AGENT", "gemini-cli")] {
        let mut lying = v.command(&["--agent", "codex", "undo-session"]);
        let (ok, said) = ended(lying.env(key, name));
        assert!(!ok && said.contains("--agent codex is refused"), "{said}");
    }
    let mut renamed = v.command(&["undo-session"]);
    let (_, said) = ended(renamed.env("CLAUDECODE", "1").env("KASTEN_AGENT", "codex"));
    assert!(!said.contains(id), "{said}");
    let k = Kasten::open(&v.0).unwrap();
    assert_eq!(k.search("Second", 9).unwrap().len(), 1);
    drop(k);
    let (ok, undone) = v.agent("codex", &["undo-session"]);
    assert!(ok && undone.contains("done"), "{undone}");
    let k = Kasten::open(&v.0).unwrap();
    assert!(k.search("Second", 9).unwrap().is_empty());
    assert!(k.search("First", 9).unwrap().is_empty());
}

#[test]
fn an_agent_finds_its_tools_and_is_known_by_what_it_leaves_in_the_environment() {
    let v = Vault::new();
    let (ok, found) = v.agent("codex", &["tools", "merge", "two", "notes"]);
    assert!(ok && found.contains("merge_notes"), "{found}");
    let (ok, said) = v.agent("codex", &["tool", "merge_pages"]);
    assert!(!ok && said.contains("merge_notes"), "{said}");
    let mut claude = v.command(&["accept", "x"]);
    let (ok, said) = ended(claude.env("CLAUDECODE", "1"));
    assert!(!ok && said.contains("claude-code"), "{said}");
    let (ok, said) = v.person(&["tool", "capture", "--agent", "my agent", "markdown=Hi"]);
    assert!(ok, "{said}");
    let k = Kasten::open(&v.0).unwrap();
    assert_eq!(k.sessions(9).unwrap()[0].client, "my agent");
    drop(k);
    // Without history nothing of an agent could be taken back.
    let bare = Vault(v.0.with_extension("bare"));
    std::fs::create_dir_all(Path::new(bare.path()).join(".kasten")).unwrap();
    let (ok, said) = bare.agent("codex", &["capture", "Hi"]);
    assert!(!ok && said.contains("keeps no history"), "{said}");
}

#[test]
fn an_agent_at_the_command_line_is_seen_and_can_be_turned_off() {
    let vault = Vault::new();
    vault.tool(
        "create_note",
        json!({"type": "page", "title": "Plan", "body": "One."}),
    );
    vault.tool("read_note", json!({"note": "Plan"}));
    let k = Kasten::open(&vault.0).unwrap();
    let agents = k.agents_now(0, Instant::now()).unwrap().agents;
    assert_eq!(agents.len(), 1, "{agents:?}");
    assert_eq!(agents[0].via, Via::Terminal);
    assert_eq!((agents[0].client.as_str(), agents[0].changes), ("codex", 1));
    let doing = agents[0].doing.as_ref().unwrap();
    assert_eq!(doing.words, "Reading “Plan”");

    k.set_agent_access(&Actor::Human, "codex", AgentAccess::Off, Instant::now())
        .unwrap();
    let (ok, said) = vault.try_tool("read_note", json!({"note": "Plan"}));
    assert!(!ok && said.contains("is turned off"), "{said}");
    // Nor by the commands that only look.
    for looks in [
        vec!["search", "Plan"],
        vec!["history"],
        vec!["sessions"],
        vec!["proposals", "--diff"],
        vec!["verify"],
        vec!["tools"],
    ] {
        let (ok, said) = vault.agent("codex", &looks);
        assert!(!ok && said.contains("is turned off"), "{looks:?}: {said}");
    }
    assert!(vault.person(&["search", "Plan"]).0);
    // A paused agent may still read.
    k.set_agent_access(&Actor::Human, "codex", AgentAccess::Paused, Instant::now())
        .unwrap();
    assert!(vault.agent("codex", &["search", "Plan"]).0);
}

#[test]
fn an_agent_makes_no_vault_inside_a_vault() {
    let v = Vault::new();
    v.config("name: Test\nagents:\n  mode: review\n");
    let inside = v.0.join("library/evil");
    let inside = inside.to_str().unwrap();
    for refused in [
        vec!["dev-generate", inside, "--notes", "5", "--boards", "1"],
        vec!["init", inside],
    ] {
        let (ok, said) = v.agent("codex", &refused);
        assert!(
            !ok && said.contains("for the person"),
            "{refused:?}: {said}"
        );
        assert!(!Path::new(inside).exists());
    }
    // One of its own, outside, is no harm.
    let apart = Vault(v.0.with_extension("apart"));
    let (ok, said) = v.agent("codex", &["init", apart.path()]);
    assert!(ok, "{said}");
}
