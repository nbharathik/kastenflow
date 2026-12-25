//! The command in an agent's hands (`KASTEN_AGENT`), and the check an
//! agent's own tool asks before each call.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use kasten_core::Kasten;
use serde_json::json;

struct Dir(PathBuf);

impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn vault(name: &str) -> Dir {
    let dir = Dir(std::env::temp_dir().join(format!(
        "kasten-cli-agent-{name}-{}",
        kasten_core::ulid_at(kasten_core::Instant::now().millis)
    )));
    Kasten::init(&dir.0, "Test").unwrap();
    dir
}

fn kasten(root: &Path, vars: &[(&str, &str)], args: &[&str], input: &str) -> Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_kasten"))
        .args(args)
        .env_remove("KASTEN_AGENT")
        .env_remove("KASTEN_SESSION")
        .env_remove("KASTEN_SAFE")
        .env("KASTEN_VAULT", root)
        .env("KASTEN_CONFIG_DIR", root.with_extension("config"))
        .envs(vars.iter().copied())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    // A command that reads nothing may be gone already.
    let _ = child.stdin.take().unwrap().write_all(input.as_bytes());
    child.wait_with_output().unwrap()
}

fn errors(out: &Output) -> String {
    String::from_utf8_lossy(&out.stderr).into_owned()
}

const CODEX: [(&str, &str); 1] = [("KASTEN_AGENT", "codex")];

#[test]
fn what_is_the_persons_to_do_is_not_run_for_an_agent() {
    let dir = vault("gate");
    let history = || Kasten::open(&dir.0).unwrap().log(None, 100).unwrap().len();
    let before = history();
    for args in [
        &["undo", "HEAD"][..],
        &["undo-session", "x"],
        &["restore", "--vault-wide", "HEAD"],
        &["accept", "x"],
        &["reject", "x"],
        &["trust", "x"],
        &["import", "."],
        &["backup-now", "--yes"],
        &["backup-file", "."],
        &["get-latest"],
        &["clone-backup", "a", "b"],
        &["init", "other"],
        &["start-history"],
        &["reindex"],
        &["verify", "--remote"],
        &["dev-generate", "x"],
    ] {
        let out = kasten(&dir.0, &CODEX, args, "");
        assert_eq!(out.status.code(), Some(1), "{args:?}");
        let why = errors(&out);
        assert!(why.contains("for the person to do in KastenFlow"), "{why}");
        assert_eq!(why.trim().lines().count(), 1, "{why}");
    }
    assert_eq!(history(), before);
    for args in [
        &["search", "x"][..],
        &["verify"],
        &["history"],
        &["sessions"],
        &["proposals"],
        &["help"],
        &["undo", "--help"],
        &["--version"],
    ] {
        let out = kasten(&dir.0, &CODEX, args, "");
        assert!(out.status.success(), "{args:?}: {}", errors(&out));
    }
    // A person's own shell has no such variable, or an empty one.
    let out = kasten(&dir.0, &[("KASTEN_AGENT", "")], &["reindex"], "");
    assert!(out.status.success(), "{}", errors(&out));
}

#[test]
fn an_agent_captures_as_itself_in_one_session() {
    let dir = vault("capture");
    for text in ["First thought", "Second thought"] {
        let out = kasten(&dir.0, &CODEX, &["capture", text], "");
        assert!(out.status.success(), "{}", errors(&out));
        assert!(String::from_utf8_lossy(&out.stdout).contains("Captured"));
    }
    let k = Kasten::open(&dir.0).unwrap();
    let sessions = k.sessions(10).unwrap();
    assert_eq!(sessions.len(), 1);
    assert_eq!(
        (sessions[0].client.as_str(), sessions[0].commits),
        ("codex", 2)
    );
    assert_eq!(k.search("thought", 10).unwrap().len(), 2);
}

#[test]
fn the_check_answers_with_its_exit_code() {
    let dir = vault("check");
    let call = |command: &str| {
        json!({ "cwd": dir.0, "tool_name": "Bash", "tool_input": { "command": command } })
            .to_string()
    };
    let out = kasten(&dir.0, &CODEX, &["agent-check"], &call("rm inbox/x.md"));
    assert_eq!(out.status.code(), Some(2));
    assert!(errors(&out).contains("kasten tool trash_note"));
    let copy = [CODEX[0], ("KASTEN_SAFE", "1")];
    let quiet = |vars: &[(&str, &str)], input: &str| {
        let out = kasten(&dir.0, vars, &["agent-check"], input);
        assert_eq!(out.status.code(), Some(0), "{input}");
        assert!(out.stdout.is_empty() && out.stderr.is_empty());
    };
    quiet(&CODEX, &call("ls"));
    quiet(&CODEX, "not json");
    quiet(&CODEX, "");
    quiet(&copy, &call("rm inbox/x.md"));
    let out = kasten(&dir.0, &copy, &["agent-check"], &call("git reset --hard"));
    assert_eq!(out.status.code(), Some(2));
    // It is for programs, so the help does not name it.
    let help = kasten(&dir.0, &[], &["--help"], "");
    assert!(!String::from_utf8_lossy(&help.stdout).contains("agent-check"));
}
