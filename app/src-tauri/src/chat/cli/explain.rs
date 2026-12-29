//! Sentences for the ways an agent's program can fail to start, each saying
//! what to do next: too old, or blocked by (or missing) the folder it works in.
//! "Not installed" and "not signed in" are said by `detect`, with the install
//! and sign-in hints of `Agent`.

use std::path::Path;

use super::Agent;

/// The oldest version each program may be. A little under the first one that
/// has the output and options the app reads, so a working program is never
/// turned away.
fn oldest(agent: Agent) -> [u32; 3] {
    match agent {
        Agent::ClaudeCode => [2, 0, 0],
        Agent::OpenCode => [0, 15, 0],
    }
}

fn update_hint(agent: Agent) -> &'static str {
    match agent {
        Agent::ClaudeCode => {
            "Update it in a terminal: run claude update (or npm install -g @anthropic-ai/claude-code)."
        }
        Agent::OpenCode => {
            "Update it in a terminal: run opencode upgrade (or npm install -g opencode-ai)."
        }
    }
}

/// The first three numbers of a version line ("2.1.211 (Claude Code)").
pub fn numbers(version: &str) -> Option<[u32; 3]> {
    let start = version.find(|c: char| c.is_ascii_digit())?;
    let mut parts = version[start..]
        .split(|c: char| !c.is_ascii_digit() && c != '.')
        .next()?
        .split('.')
        .map(|p| p.parse::<u32>().ok());
    Some([
        parts.next()??,
        parts.next().flatten().unwrap_or(0),
        parts.next().flatten().unwrap_or(0),
    ])
}

/// What to say when `version` is older than the app can use; none when it is
/// fine or cannot be read.
pub fn too_old(agent: Agent, version: &str) -> Option<String> {
    let have = numbers(version)?;
    let need = oldest(agent);
    (have < need).then(|| {
        format!(
            "{} {} is older than {}.{}.{}, the oldest KastenFlow works with. {}",
            agent.label(),
            have.map(|n| n.to_string()).join("."),
            need[0],
            need[1],
            need[2],
            update_hint(agent)
        )
    })
}

/// What to say when the program could not be started: in `folder` (the vault),
/// or, with none, in an empty folder of the app's own, which is not named as it
/// can have nothing to do with it.
pub fn start_failure(agent: Agent, err: &str, folder: Option<&Path>) -> String {
    let words = err.to_ascii_lowercase();
    let label = agent.label();
    if [
        "access is denied",
        "permission denied",
        "os error 5",
        "os error 13",
    ]
    .iter()
    .any(|w| words.contains(w))
    {
        return match folder {
            Some(folder) => format!(
                "{label} was blocked from starting in {}. Check that you may open that folder, that no security program is blocking {label}, then test again.",
                folder.display()
            ),
            None => format!(
                "{label} was blocked from starting. Check that no security program is blocking it, then test again."
            ),
        };
    }
    if [
        "cannot find",
        "not found",
        "no such file",
        "os error 2",
        "os error 3",
    ]
    .iter()
    .any(|w| words.contains(w))
    {
        return match folder {
            Some(folder) => format!(
                "{label} or the folder {} could not be found. Check that the folder still exists and that the program's path in Settings is right, then test again.",
                folder.display()
            ),
            None => format!(
                "{label} could not be found. Check that the program's path in Settings is right, then test again."
            ),
        };
    }
    // The program's own words are for whoever looks into it, not for the person.
    eprintln!("{label} could not be started: {err}");
    match folder {
        Some(folder) => format!(
            "{label} could not be started in {}. Start it once in a terminal to see what is wrong, then test again.",
            folder.display()
        ),
        None => format!(
            "{label} could not be started. Start it once in a terminal to see what is wrong, then test again."
        ),
    }
}
