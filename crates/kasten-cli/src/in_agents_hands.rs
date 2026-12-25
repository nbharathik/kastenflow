//! The command line in the hands of an agent: in KastenFlow's terminal the
//! variable `KASTEN_AGENT` names the agent that works there. It may read,
//! capture as itself and use the agents' own tools; what decides for the
//! person or changes the vault past the guardrails is not run.

use std::io::Read;
use std::path::PathBuf;

use kasten_core::agent::{AgentOp, terminal_session};
use kasten_core::guard::{Verdict, check_call_in};
use kasten_core::{Instant, Kasten, Outcome as Made};

use crate::args::Args;
use crate::commands::{Outcome, json_text};
use crate::show::{say, say_err};

const AGENT: &str = "KASTEN_AGENT";
/// The agent works in a copy of the vault.
const COPY: &str = "KASTEN_SAFE";

const FREE: [&str; 9] = [
    "help",
    "search",
    "verify",
    "history",
    "sessions",
    "proposals",
    "backup-status",
    "capture",
    "tool",
];

/// The check an agent's own tool asks before each call.
pub const CHECK: &str = "agent-check";

/// The agent this program was started by, if one was.
pub fn agent() -> Option<String> {
    std::env::var(AGENT)
        .ok()
        .filter(|name| !name.trim().is_empty())
}

/// Why `command` is not run for an agent; None when it is.
pub fn refused(command: &str, args: &Args) -> Option<String> {
    if FREE.contains(&command) || command == CHECK {
        // Reaching the backup's address is a yes the person gives.
        let reaches = command == "verify" && args.has("--remote");
        return reaches.then(|| {
            "Checking the backup's address is for the person to do in KastenFlow.".to_owned()
        });
    }
    Some(format!(
        "`{command}` is for the person to do in KastenFlow. Agents change the vault with `{} tool`.",
        crate::program()
    ))
}

/// Adds a card to the inbox as `agent`, under the limits every agent has.
pub fn capture(kasten: &Kasten, agent: &str, text: &str, tags: Vec<String>, json: bool) -> Outcome {
    let now = Instant::now();
    let said = |err: kasten_core::Error| err.to_string();
    let (session, _) = terminal_session(kasten.root(), agent, now).map_err(said)?;
    let op = AgentOp::Capture {
        markdown: text.to_owned(),
        tags,
    };
    let made = kasten.agent_run(&session, &op, now).map_err(said)?;
    if json {
        say!("{}", json_text(serde_json::json!(made)));
        return Ok(0);
    }
    match made {
        Made::Done { result } => say!(
            "Captured “{}” in {}",
            result["title"].as_str().unwrap_or("a card"),
            result["path"].as_str().unwrap_or("the inbox")
        ),
        Made::PendingReview { reason, .. } => say!("Waits for review in KastenFlow: {reason}"),
        Made::Staged { .. } => say!("Kept for the person to look at and apply."),
    }
    Ok(0)
}

/// The vault the call is about: as for every command, else the one around the current folder.
fn vault(args: &Args) -> Option<PathBuf> {
    args.vault().ok().or_else(|| {
        let here = std::env::current_dir().ok()?;
        here.ancestors()
            .find(|folder| folder.join(".kasten").is_dir())
            .map(PathBuf::from)
    })
}

/// `kasten agent-check`: reads one tool call as JSON. Exit code 2 with the
/// reason on stderr stops the call; 0 and no word lets the agent's own rules go on.
pub fn check(args: &Args) -> Outcome {
    let mut call = Vec::new();
    // A call that cannot be read is not held up: the check is for slips, not a lock.
    let _ = std::io::stdin().read_to_end(&mut call);
    let Some(root) = vault(args) else {
        return Ok(0);
    };
    let copy = std::env::var(COPY).is_ok_and(|value| value == "1");
    match check_call_in(&root, &String::from_utf8_lossy(&call), copy) {
        Verdict::Pass => Ok(0),
        Verdict::Deny(why) => {
            say_err!("{why}");
            Ok(2)
        }
    }
}
