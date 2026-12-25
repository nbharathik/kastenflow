//! Settings › Agents: which of the CLIs are on this computer, their versions,
//! and whether they are signed in, asked of the CLI itself. Nothing is
//! installed or signed in from here: a missing CLI gets the commands to run.

use std::path::Path;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::Agent;
use super::args::opencode_limits;
use super::empty_folder::EmptyFolder;
use super::env::scrubbed;
use super::explain::{start_failure, too_old};
use super::items::{Problem, classify};
use super::prefs::{AgentPrefs, AllPrefs};
use super::process::{Process, Recv, Spec, Transport};
use super::resolve::{Found, resolve_with_command};
use super::tools::clip;

/// How long `--version` may take.
const VERSION_WAIT: Duration = Duration::from_secs(8);
/// How long the sign-in question may take.
const STATUS_WAIT: Duration = Duration::from_secs(15);

/// An agent as Settings shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    pub id: &'static str,
    pub label: &'static str,
    /// The provider name a thread uses it by.
    pub provider: &'static str,
    pub found: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub install: &'static str,
    pub sign_in: &'static str,
}

/// How "Test" went.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentCheck {
    pub ok: bool,
    pub version: Option<String>,
    /// Whether the CLI says it is signed in; none when it did not say.
    pub signed_in: Option<bool>,
    /// What to tell the person: that it works, or what is wrong and what to do.
    pub message: String,
}

/// The arguments that ask a CLI for its version.
fn version_args() -> Vec<String> {
    vec!["--version".to_owned()]
}

/// The arguments that ask a CLI whether it is signed in.
fn status_args(agent: Agent) -> Vec<String> {
    match agent {
        Agent::ClaudeCode => vec!["auth".to_owned(), "status".to_owned()],
        Agent::OpenCode => vec!["auth".to_owned(), "list".to_owned()],
    }
}

/// How a program is started for a question: as for a turn, without what only a
/// turn needs. The limits of a turn stay on.
pub(crate) fn spec(agent: Agent, found: &Found, args: Vec<String>, cwd: &Path) -> Spec {
    let limits = match agent {
        Agent::ClaudeCode => Vec::new(),
        Agent::OpenCode => opencode_limits(),
    };
    Spec {
        program: found.path.clone(),
        args,
        cwd: cwd.to_path_buf(),
        env: scrubbed(std::env::vars_os(), &limits),
    }
}

/// Runs a short question to its end: its exit code and what it printed.
/// Ended at `wait`.
pub(crate) fn ask(spec: &Spec, wait: Duration) -> Result<(Option<i32>, String), String> {
    let mut process = Process::start(spec)?;
    process.close_input();
    let began = Instant::now();
    let mut out = String::new();
    loop {
        match process.recv(Duration::from_millis(40)) {
            Recv::Out(line) | Recv::Err(line) => {
                if out.len() < 32_000 {
                    out.push_str(&line);
                    out.push('\n');
                }
            }
            Recv::Ended(code) => return Ok((code, out)),
            Recv::Quiet => {
                if began.elapsed() >= wait {
                    process.kill();
                    return Err("It did not answer in time".to_owned());
                }
            }
        }
    }
}

/// Whether `line` has a version number in it (digits, a dot, digits, a dot, digits).
fn has_version(line: &str) -> bool {
    let bytes = line.as_bytes();
    (0..bytes.len()).any(|at| {
        let mut parts = 0;
        let mut i = at;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            parts += 1;
            if parts == 3 {
                return true;
            }
            if i < bytes.len()
                && bytes[i] == b'.'
                && bytes.get(i + 1).is_some_and(u8::is_ascii_digit)
            {
                i += 1;
            } else {
                break;
            }
        }
        false
    })
}

/// What Node prints about itself on the way (`(node:12345) ExperimentalWarning: ...`, `(Use \`node --trace-warnings ...\``): not the program's answer.
fn is_node_noise(line: &str) -> bool {
    line.starts_with("(node:") || line.starts_with("(Use `node ")
}

/// The version a CLI printed: the first line with a version number in it, else its first line that is not Node's own noise.
/// (The answer is what the program printed on both outputs, so a warning may come before it.)
pub fn version_of(output: &str) -> Option<String> {
    let lines = || {
        output
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !is_node_noise(l))
    };
    lines()
        .find(|l| has_version(l))
        .or_else(|| lines().next())
        .map(|l| l.chars().take(80).collect())
}

/// Whether the CLI's answer to the sign-in question says it is signed in.
pub fn signed_in_from(code: Option<i32>, output: &str) -> Option<bool> {
    let words = output.to_ascii_lowercase();
    if words.contains("0 credentials")
        || words.contains("no credentials")
        || words.contains("not signed in")
        || words.contains("not logged in")
        || words.contains("\"loggedin\": false")
        || words.contains("\"loggedin\":false")
    {
        return Some(false);
    }
    if classify(None, output) == Problem::SignIn {
        return Some(false);
    }
    if code == Some(0) && !output.trim().is_empty() {
        return Some(true);
    }
    None
}

pub(crate) fn home_folder() -> std::path::PathBuf {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(Into::into)
        .unwrap_or_else(std::env::temp_dir)
}

/// Every agent, with where its program is and its version, asked of the program
/// in an empty folder.
pub fn list(prefs: &AllPrefs) -> Vec<AgentInfo> {
    let folder = EmptyFolder::new().ok();
    Agent::ALL
        .into_iter()
        .map(|agent| {
            let found = resolve_with_command(agent, &prefs.of(agent).command);
            let version = found.as_ref().zip(folder.as_ref()).and_then(|(f, at)| {
                ask(&spec(agent, f, version_args(), at.path()), VERSION_WAIT)
                    .ok()
                    .filter(|(code, _)| *code == Some(0))
                    .and_then(|(_, out)| version_of(&out))
            });
            AgentInfo {
                id: agent.id(),
                label: agent.label(),
                provider: agent.provider_name(),
                found: found.is_some(),
                path: found.map(|f| super::mcp::plain(&f.path)),
                version,
                install: agent.install_hint(),
                sign_in: agent.sign_in_hint(),
            }
        })
        .collect()
}

fn failed(message: String) -> AgentCheck {
    AgentCheck {
        ok: false,
        version: None,
        signed_in: None,
        message,
    }
}

/// "Test": starts the program for its version, then asks whether it is signed
/// in. It runs in an empty folder and never in the vault: these questions need
/// nothing from there, and the program would read the instructions and settings
/// it finds in the folder it starts in, which may have come from someone else.
pub fn test(agent: Agent, prefs: &AgentPrefs) -> AgentCheck {
    let Some(found) = resolve_with_command(agent, &prefs.command) else {
        if !prefs.command.trim().is_empty() {
            return failed(format!(
                "There is no file at {}. Check the path in the settings below, or clear it to look for {} as usual.",
                prefs.command.trim(),
                agent.label()
            ));
        }
        return failed(format!(
            "{} was not found on this computer. {}",
            agent.label(),
            agent.install_hint()
        ));
    };
    let folder = match EmptyFolder::new() {
        Ok(folder) => folder,
        Err(err) => {
            return failed(format!(
                "{} was not started: no empty folder could be made for the test ({err}). Check that the disk is not full, then test again.",
                agent.label()
            ));
        }
    };
    let cwd = folder.path();
    let version = match ask(&spec(agent, &found, version_args(), cwd), VERSION_WAIT) {
        Ok((Some(0), out)) => version_of(&out),
        Ok((code, out)) => {
            let said = clip(&out, 200);
            let how = code.map_or("it was ended".to_owned(), |c| format!("exit code {c}"));
            return failed(format!("{} did not start ({how}). {said}", agent.label()));
        }
        Err(err) => return failed(start_failure(agent, &err, None)),
    };
    if let Some(old) = version.as_deref().and_then(|v| too_old(agent, v)) {
        return AgentCheck {
            ok: false,
            version,
            signed_in: None,
            message: old,
        };
    }
    let signed_in = ask(&spec(agent, &found, status_args(agent), cwd), STATUS_WAIT)
        .ok()
        .and_then(|(code, out)| signed_in_from(code, &out));
    let label = agent.label();
    let ver = version.clone().unwrap_or_default();
    let message = match signed_in {
        Some(true) => format!(
            "{label} {ver} is installed and signed in. Chats with it use its own account and limits."
        ),
        Some(false) => format!(
            "{label} {ver} is installed but not signed in. {}",
            agent.sign_in_hint()
        ),
        None => format!(
            "{label} {ver} is installed. Whether it is signed in could not be told; the first message will say. {}",
            agent.sign_in_hint()
        ),
    };
    AgentCheck {
        ok: signed_in != Some(false),
        version,
        signed_in,
        message,
    }
}
