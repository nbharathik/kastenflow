//! The command line on a vault that is partly damaged: the command does its
//! work, and says beside the answer what is wrong.

use std::fs;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};

struct Vault(PathBuf);

impl Drop for Vault {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn command(args: &[&str], vault: &Vault) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_kasten"));
    command.args(args).arg("--vault").arg(&vault.0);
    // A person types these, though a coding agent may run the tests.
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

fn kasten(args: &[&str], vault: &Vault) -> Output {
    command(args, vault).output().unwrap()
}

fn new_vault() -> Vault {
    let id = kasten_core::ulid_at(kasten_core::Instant::now().millis);
    let vault = Vault(std::env::temp_dir().join(format!("kasten-cli-damaged-{id}")));
    let made = kasten(&["init"], &vault);
    let said = String::from_utf8(made.stdout).unwrap();
    assert!(said.contains("(0 notes, history on)"), "{said}");
    vault
}

#[test]
fn a_command_on_a_damaged_vault_works_and_says_what_is_wrong() {
    let vault = new_vault();
    fs::write(vault.0.join(".kasten/config.yaml"), "name: [x\n").unwrap();
    fs::remove_dir_all(vault.0.join(".git")).unwrap();
    fs::write(vault.0.join(".git"), "junk").unwrap();

    let kept = kasten(&["capture", "Ring Bob"], &vault);
    assert!(kept.status.success());
    let answer = String::from_utf8(kept.stdout).unwrap();
    assert!(answer.starts_with("Captured “Ring Bob”"), "{answer}");
    let beside = String::from_utf8(kept.stderr).unwrap();
    assert!(beside.contains("History is off"), "{beside}");
    assert!(beside.contains("settings file"), "{beside}");
}

#[test]
fn a_reader_that_goes_away_does_not_stop_the_command() {
    let vault = new_vault();
    let mut child = command(&["history"], &vault)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    drop(child.stdout.take());
    let ended = child.wait_with_output().unwrap();
    let beside = String::from_utf8_lossy(&ended.stderr);
    assert!(ended.status.success(), "{beside}");
    assert!(beside.is_empty(), "{beside}");
}
