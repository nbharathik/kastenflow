//! Starting a command-line agent for a run: where it is, in an empty folder
//! that goes away again (never the vault, whose files it would read as
//! instructions and settings), with the clean environment of the chat's, and
//! with KastenFlow's own program as its only server, bound to the run's change
//! set.

use std::path::Path;
use std::time::Duration;

use kasten_core::automation::{Answer, Job};

use super::claude::ClaudeReader;
use super::codex::{self, CodexReader};
use super::no;
use super::watch::{Bounds, Reader, watch};
use crate::chat::cli::Agent;
use crate::chat::cli::detect;
use crate::chat::cli::empty_folder::EmptyFolder;
use crate::chat::cli::env::scrubbed;
use crate::chat::cli::mcp::{McpServer, server_for, write_claude_config};
use crate::chat::cli::prefs::AgentPrefs;
use crate::chat::cli::process::{Process, Spec};
use crate::chat::cli::resolve::{Found, resolve_named, resolve_with_command};
use crate::chat::model::Message;
use crate::chat::veil;

/// How long Codex may take to say what options it has.
const HELP_WAIT: Duration = Duration::from_secs(10);

/// KastenFlow's server for this run and nothing else.
pub fn server(job: &Job<'_>, exe: &Path) -> McpServer {
    let mut server = server_for(exe, job.kasten.root(), &job.session.id);
    for arg in ["--propose", job.changes] {
        server.args.push(arg.to_owned());
    }
    server
}

fn own_server(job: &Job<'_>) -> Result<McpServer, String> {
    let exe = std::env::current_exe()
        .map_err(|_| "KastenFlow's own program could not be found".to_owned())?;
    Ok(server(job, &exe))
}

/// The model to ask for, if it is a model's name and not an option.
fn model_of<'a>(asked: Option<&'a str>, usual: &'a str) -> Result<Option<String>, String> {
    let model = asked.filter(|m| !m.trim().is_empty()).unwrap_or(usual);
    let checked = AgentPrefs {
        model: model.to_owned(),
        ..AgentPrefs::default()
    }
    .checked(&|_| false)?;
    Ok(Some(checked.model).filter(|m| !m.is_empty()))
}

fn folder() -> Result<EmptyFolder, String> {
    EmptyFolder::new().map_err(|_| {
        "No empty folder could be made to work in. Check that the disk is not full.".to_owned()
    })
}

/// Starts the program, watches it to its end, and gives its answer once
/// everything it started is gone.
fn run(
    label: &str,
    spec: &Spec,
    prompt: &str,
    reader: &mut dyn Reader,
    bounds: &Bounds,
    job: &Job<'_>,
) -> Answer {
    // Links and names of hidden pages stay here, as in every other message to an agent.
    let sent = veil::for_agent(job.kasten, &[Message::User(prompt.to_owned())]);
    match Process::start(spec) {
        Ok(mut process) => watch(&mut process, sent.as_str(), reader, bounds, job.cancel),
        Err(err) => no(format!(
            "{label} could not be started: {}",
            super::words::clean(&err)
        )),
    }
}

pub fn claude(job: &Job<'_>, prefs: &AgentPrefs, bounds: &Bounds) -> Answer {
    let Some(found) = resolve_with_command(Agent::ClaudeCode, &prefs.command) else {
        return no(
            "Claude Code was not found on this computer. Settings, AI agents, says how to install it.",
        );
    };
    own_server(job)
        .and_then(|server| claude_at(job, &found, &server, &prefs.model, bounds))
        .unwrap_or_else(no)
}

/// The run with the program at `found` and the server `server`.
pub fn claude_at(
    job: &Job<'_>,
    found: &Found,
    server: &McpServer,
    usual: &str,
    bounds: &Bounds,
) -> Result<Answer, String> {
    let model = model_of(job.model, usual)?;
    // The file that names the server is beside the folder it works in, not in it.
    let (work, beside) = (folder()?, folder()?);
    let config = write_claude_config(beside.path(), job.kasten.root(), job.changes, server)?;
    let config = crate::chat::cli::mcp::plain(&config);
    let spec = Spec {
        program: found.path.clone(),
        args: super::claude::args(&config, model.as_deref(), &job.limits),
        cwd: work.path().to_path_buf(),
        env: scrubbed(std::env::vars_os(), &[]),
    };
    let mut reader = ClaudeReader::default();
    Ok(run(
        Agent::ClaudeCode.label(),
        &spec,
        job.prompt,
        &mut reader,
        bounds,
        job,
    ))
}

/// Codex, where it is on this computer.
pub fn find_codex() -> Option<Found> {
    let names: &[&str] = if cfg!(windows) {
        &["codex.exe", "codex.cmd"]
    } else {
        &["codex"]
    };
    resolve_named(names)
}

fn codex_spec(found: &Found, args: Vec<String>, cwd: &Path) -> Spec {
    // Where its sign-in is, when the person moved it.
    let home: Vec<(String, String)> = std::env::var("CODEX_HOME")
        .ok()
        .map(|home| ("CODEX_HOME".to_owned(), home))
        .into_iter()
        .collect();
    Spec {
        program: found.path.clone(),
        args,
        cwd: cwd.to_path_buf(),
        env: scrubbed(std::env::vars_os(), &home),
    }
}

/// What `codex exec --help` says, or why this Codex cannot be used.
pub fn codex_help(found: &Found) -> Result<String, String> {
    let at = folder()?;
    let args = vec!["exec".to_owned(), "--help".to_owned()];
    let (_, help) = detect::ask(&codex_spec(found, args, at.path()), HELP_WAIT)
        .map_err(|_| "Codex did not answer. Start it once in a terminal, then try again.")?;
    if codex::knows(&help, codex::NO_CONFIG) {
        Ok(help)
    } else {
        Err("This version of Codex cannot be kept from your own Codex settings and the servers in them, so an automation does not use it. Update Codex, then try again.".to_owned())
    }
}

pub fn codex(job: &Job<'_>, bounds: &Bounds) -> Answer {
    let Some(found) = find_codex() else {
        return no(
            "Codex was not found on this computer. Install it, then run codex login in a terminal.",
        );
    };
    own_server(job)
        .and_then(|server| codex_at(job, &found, &server, bounds))
        .unwrap_or_else(no)
}

/// The run with the program at `found` and the server `server`.
pub fn codex_at(
    job: &Job<'_>,
    found: &Found,
    server: &McpServer,
    bounds: &Bounds,
) -> Result<Answer, String> {
    let model = model_of(job.model, "")?;
    let help = codex_help(found)?;
    let work = folder()?;
    let args = codex::args(server, model.as_deref(), &help);
    let spec = codex_spec(found, args, work.path());
    let prompt = codex::prompt(job.prompt);
    let mut reader = CodexReader;
    Ok(run(codex::LABEL, &spec, &prompt, &mut reader, bounds, job))
}
