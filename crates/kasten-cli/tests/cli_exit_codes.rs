//! What a script reads: the exit code, and JSON from every command that is
//! given `--json`, also when it fails.

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use kasten_core::agent::{AgentOp, Session};
use kasten_core::{Instant, Kasten, frontmatter};
use serde_json::Value;

struct Dir(PathBuf);

impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn temp() -> Dir {
    let id = kasten_core::ulid_at(Instant::now().millis);
    Dir(std::env::temp_dir().join(format!("kasten-cli-codes-{id}")))
}

/// Runs the command in `vault`.
fn kasten(vault: &Path, args: &[&str]) -> Output {
    let mut command = as_a_person();
    let config = std::env::temp_dir().join(format!("kasten-cli-config-{}", std::process::id()));
    command
        .args(args)
        .arg("--vault")
        .arg(vault)
        .env("KASTEN_CONFIG_DIR", config)
        .output()
        .unwrap()
}

/// The command as a person starts it, though a coding agent may run the tests.
fn as_a_person() -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_kasten"));
    for name in [
        "KASTEN_VAULT",
        "KASTEN_AGENT",
        "CLAUDECODE",
        "CODEX_SANDBOX",
        "CODEX_SANDBOX_NETWORK_DISABLED",
        "OPENCODE",
        "GEMINI_CLI",
        "CURSOR_AGENT",
        "COPILOT_CLI",
    ] {
        command.env_remove(name);
    }
    command
}

/// The exit code and the JSON that was printed.
fn json(vault: &Path, args: &[&str]) -> (Option<i32>, Value) {
    let out = kasten(vault, &[args, &["--json"]].concat());
    let printed = String::from_utf8_lossy(&out.stdout).into_owned();
    let value = serde_json::from_str(&printed)
        .unwrap_or_else(|why| panic!("{args:?} printed no JSON ({why}): {printed:?}"));
    (out.status.code(), value)
}

#[test]
fn a_wrong_vault_and_a_wrong_option_have_a_code_of_their_own() {
    let dir = temp();
    let nowhere = dir.0.join("nowhere");
    for command in ["search", "verify", "backup-status", "capture", "trust"] {
        let (code, said) = json(&nowhere, &[command, "x"]);
        assert_eq!(code, Some(2), "{command}: {said}");
        assert!(
            said["error"].as_str().unwrap().contains("nowhere"),
            "{said}"
        );
    }
    assert!(!nowhere.exists(), "a wrong vault is not made");
    assert_eq!(json(&dir.0, &["init"]).0, Some(0));
    let (code, _) = json(&dir.0, &["restore", "--vault-wide", "HEAD", "--dry-run"]);
    assert_eq!(code, Some(2));
    let (code, said) = json(&dir.0, &["restore", "No such note", "HEAD"]);
    assert_eq!(code, Some(1), "{said}");
    assert!(said["error"].is_string(), "{said}");
}

#[test]
fn every_command_prints_json() {
    let dir = temp();
    let vault = dir.0.as_path();
    let ok = |args: &[&str]| {
        let (code, value) = json(vault, args);
        assert_eq!(code, Some(0), "{args:?}: {value}");
        value
    };
    assert_eq!(ok(&["init"])["notes"], 0);
    ok(&["capture", "--plain", "Ferry times"]);
    assert_eq!(ok(&["start-history"])["history"], true);
    assert!(ok(&["reindex"])["notes"].as_u64().unwrap() > 0);
    let first = ok(&["history"])[0]["id"].as_str().unwrap().to_owned();
    let back = ok(&["restore", "Ferry times", &first]);
    assert_eq!(back["title"], "Ferry times");
    assert!(ok(&["restore", "--vault-wide", &first])["written"].is_array());
    for looks in ["search", "sessions", "proposals", "verify"] {
        ok(&[looks, "x"]);
    }

    let kasten = Kasten::open(vault).unwrap();
    let session = Session::start("claude-code", Instant::now());
    let now = kasten.read("inbox/ferry-times.md").unwrap();
    let base = frontmatter::split(&now.text).body.to_owned();
    let mut ids = Vec::new();
    for body in ["one", "two"] {
        let op = AgentOp::Edit {
            path: "inbox/ferry-times.md".into(),
            body: body.into(),
            base: base.clone(),
            reason: None,
        };
        kasten.agent_run(&session, &op, Instant::now()).unwrap();
        ids = kasten.proposals().unwrap();
    }
    assert_eq!(ids.len(), 2);
    assert_eq!(ok(&["reject", &ids[1].id])["rejected"], ids[1].id.as_str());
    assert_eq!(ok(&["accept", &ids[0].id])["accepted"], ids[0].id.as_str());
    let trusted = ok(&["trust", &session.id, "--minutes", "5"]);
    assert_eq!(trusted["minutes"], 5);
    let (code, said) = json(vault, &["accept", "nothing"]);
    assert_eq!(code, Some(1));
    let why = said["error"].as_str().unwrap();
    assert!(why.contains("nothing") && !why.contains(".json"), "{why}");
    let (code, said) = json(vault, &["trust", "no-such-session"]);
    assert_eq!(code, Some(1), "{said}");
}

#[test]
fn a_search_says_which_filter_found_nothing() {
    let dir = temp();
    kasten(&dir.0, &["init"]);
    kasten(&dir.0, &["capture", "--plain", "Ferry times"]);
    let said = |query: &str| {
        let out = kasten(&dir.0, &["search", query]);
        assert!(out.status.success());
        String::from_utf8_lossy(&out.stderr).into_owned()
    };
    assert!(said("ferry on:soon").contains("on:soon"));
    assert!(said("ferry project:nowhere").contains("project:nowhere"));
    assert_eq!(said("ferry"), "");
    let out = kasten(&dir.0, &["search"]);
    assert_eq!(out.status.code(), Some(1));
}

#[test]
fn a_home_folder_is_not_made_a_vault() {
    let dir = temp();
    std::fs::create_dir_all(&dir.0).unwrap();
    let out = as_a_person()
        .arg("init")
        .current_dir(&dir.0)
        .env("HOME", &dir.0)
        .env("USERPROFILE", &dir.0)
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(1));
    let said = String::from_utf8_lossy(&out.stderr);
    assert!(said.contains("home folder"), "{said}");
    assert_eq!(std::fs::read_dir(&dir.0).unwrap().count(), 0);
}
