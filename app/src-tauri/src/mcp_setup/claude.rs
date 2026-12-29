//! Claude Code is connected by its own command, `claude mcp add --scope user`, so its settings file is never written by KastenFlow
//! (nor read: `claude mcp get` says what is there). User scope reaches every folder Claude Code runs in, and the Code tab of the
//! Claude desktop app, which runs Claude Code.

use std::path::Path;
use std::time::Duration;

use super::SetupInfo;
use super::edit::Launch;
use crate::chat::cli::Agent;
use crate::chat::cli::detect::{ask, home_folder, spec};
use crate::chat::cli::mcp::plain;
use crate::chat::cli::resolve::{Found, is_shim, resolve_with_command, shim_refuses};

pub const ID: &str = "claude-code";
const LABEL: &str = "Claude Code (also the Code tab in Claude Desktop)";

/// Takes our entry off its list.
const REMOVE: [&str; 5] = ["mcp", "remove", "kasten", "--scope", "user"];

/// How long one `claude mcp` command may take: it starts Node, and may check the servers it lists.
const WAIT: Duration = Duration::from_secs(30);

fn run(found: &Found, args: &[String]) -> Result<(Option<i32>, String), String> {
    let at_home = spec(Agent::ClaudeCode, found, args.to_vec(), &home_folder());
    ask(&at_home, WAIT)
}

/// What `claude mcp get kasten` printed, read for this program and this vault.
pub fn state_from(code: Option<i32>, output: &str, launch: &Launch) -> &'static str {
    if code != Some(0) {
        return "ready";
    }
    let flat = output.replace("\\\\", "\\");
    if flat.contains(&launch.exe) && flat.contains(&launch.vault) {
        "connected"
    } else {
        "other"
    }
}

/// The program Settings › Agents says is Claude Code (the path the person set there), else as the app looks for it.
fn program(command: &str) -> Option<Found> {
    resolve_with_command(Agent::ClaudeCode, command)
}

pub fn info(launch: &Launch, command: &str) -> SetupInfo {
    let found = program(command);
    let state = match &found {
        None => "missing",
        Some(found) => match run(found, &["mcp", "get", "kasten"].map(str::to_owned)) {
            Ok((code, output)) => state_from(code, &output, launch),
            Err(_) => "ready",
        },
    };
    SetupInfo {
        id: ID,
        label: LABEL,
        state,
        path: found.map(|f| plain(&f.path)),
    }
}

/// The arguments of `claude mcp add` for this launch.
pub fn add_args(launch: &Launch) -> Vec<String> {
    let mut args: Vec<String> = ["mcp", "add", "--scope", "user", "kasten", "--"]
        .map(str::to_owned)
        .to_vec();
    args.push(launch.exe.clone());
    args.extend(launch.args());
    args
}

/// Whether `claude` can be given `args` at all: an npm shim (`claude.cmd`) runs through the command interpreter, which refuses
/// a path with `& | < > ^ % ! "` in it. Asked before the old entry is removed, so a refusal costs the person nothing.
pub fn check_add(program: &Path, args: &[String]) -> Result<(), String> {
    match is_shim(program)
        .then(|| shim_refuses(program, args))
        .flatten()
    {
        Some(why) => Err(format!(
            "{why} Nothing was changed: the Claude Code entry that is there stays."
        )),
        None => Ok(()),
    }
}

/// The error for an `add` that did not work, saying when the old entry is gone.
fn not_added(said: &str, removed: bool) -> String {
    let said = said.trim();
    let detail = if said.is_empty() {
        ".".to_owned()
    } else {
        format!(": {}", said.chars().take(400).collect::<String>())
    };
    let gone = if removed {
        " The earlier kasten entry was removed, so connect again once this is fixed."
    } else {
        ""
    };
    format!("Claude Code did not add the server{detail}{gone}")
}

pub fn connect(launch: &Launch, command: &str) -> Result<String, String> {
    let found = program(command).ok_or_else(|| {
        "Claude Code is not on this computer. Install it, then connect.".to_owned()
    })?;
    let add = add_args(launch);
    check_add(&found.path, &add)?;
    // An entry from before (another copy of the app, another vault) goes first: `add` does not replace one.
    let removed = matches!(run(&found, &REMOVE.map(str::to_owned)), Ok((Some(0), _)));
    let (code, output) = run(&found, &add).map_err(|e| not_added(&e, removed))?;
    if code == Some(0) {
        Ok("Connected Claude Code to this vault, for every folder. Start a new Claude Code session (or the Code tab in Claude Desktop) to use it.".to_owned())
    } else {
        Err(not_added(&output, removed))
    }
}

pub fn disconnect(command: &str) -> Result<String, String> {
    let found =
        program(command).ok_or_else(|| "Claude Code is not on this computer.".to_owned())?;
    match run(&found, &REMOVE.map(str::to_owned))? {
        (Some(0), _) => Ok("Disconnected Claude Code. Sessions that are open keep the tools until you start a new one.".to_owned()),
        (_, said) => Err(format!(
            "Claude Code did not take the server off its list: {}",
            said.trim().chars().take(400).collect::<String>()
        )),
    }
}
