//! The blocking half of a CLI turn: starts the program for one message and
//! drives it to its end, and runs it once more without a saved conversation
//! when the CLI says that conversation is gone.

use std::collections::BTreeSet;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use kasten_core::Kasten;
use serde_json::Value;

use super::cli::Setup;
use crate::chat::cli::drive::{Drive, Outcome, drive};
use crate::chat::cli::process::{Process, Spec};
use crate::chat::cli::{Agent, args, claude, env, mcp, prefs, resume};
use crate::chat::event::{ChatEvent, EventKind, Events};
use crate::chat::model::Message;
use crate::chat::prompt::Blocks;
use crate::chat::summary;
use crate::chat::turn::Ending;
use crate::chat::veil;

pub(super) struct Job {
    pub(super) setup: Setup,
    pub(super) kasten: Arc<Kasten>,
    pub(super) events: Arc<dyn Events>,
    pub(super) chat: String,
    pub(super) turn: String,
    /// The chat's session in the vault, which the agent writes in.
    pub(super) session: String,
    pub(super) cancel: Arc<AtomicBool>,
    /// The messages this run sends.
    pub(super) said: Vec<Message>,
    /// The conversation before them, and what the window kept of it: what the agent may remember.
    pub(super) before: Vec<Message>,
    pub(super) screen: Option<Value>,
    /// What the chips of the message name.
    pub(super) attached: Vec<String>,
    /// The chat only looks: the agent gets no tool that writes.
    pub(super) look: bool,
    pub(super) blocks: Blocks,
}

pub(super) fn failed(message: String) -> Outcome {
    Outcome {
        text: String::new(),
        session: None,
        used: None,
        ending: Ending::Error {
            message,
            detail: None,
            kind: crate::chat::errors::FailKind::Other,
        },
    }
}

/// Starts the CLI for one message and drives it to its end. Blocks. The
/// conversation the CLI gave last time is resumed; when the CLI no longer
/// has it, the turn runs again as a new conversation, and the chat says so.
pub(super) fn run_blocking(job: Job) -> Outcome {
    let hub = Arc::clone(&job.setup.hub);
    // The agent keeps its own conversation. When it was told of a page that has been hidden since, that
    // conversation is left behind, and a new one begins.
    let mut known = remembered(&job);
    if hub.sessions.left_behind(&job.chat, job.setup.agent, &known) {
        let mut event = ChatEvent::new(&job.chat, &job.turn, EventKind::Notice);
        event.text = Some(format!(
            "A page {} had seen here is now hidden from AI, so it starts a new conversation and does not remember the earlier one.",
            job.setup.agent.label()
        ));
        event.code = Some("hidden".to_owned());
        job.events.emit(event);
    }
    let outcome = resume::go_on(
        &hub.sessions,
        &job.chat,
        job.setup.agent,
        |session| run_once(&job, session),
        |note| {
            let mut event = ChatEvent::new(&job.chat, &job.turn, EventKind::Notice);
            event.text = Some(note.to_owned());
            event.code = Some("session".to_owned());
            job.events.emit(event);
        },
    );
    // What was attached now and is hidden was not sent, so the agent has nothing to forget of it.
    let now = job.kasten.veil();
    known.extend(
        job.attached
            .iter()
            .filter(|name| veil::hides_page(&now, name))
            .cloned(),
    );
    hub.sessions.remember_hidden(&job.chat, known);
    outcome
}

/// What this chat has to do with that is hidden from AI now, by path.
fn remembered(job: &Job) -> BTreeSet<String> {
    let now = job.kasten.veil();
    let mut known = BTreeSet::new();
    if !now.is_empty() {
        if let Some(screen) = &job.screen {
            veil::touched(&now, screen, &job.said, &mut known);
        }
        for message in job.before.iter().chain(&job.said) {
            veil::hidden_in(&now, message, &mut known);
        }
    }
    known
}

/// One start of the program, resuming `session` when there is one.
fn run_once(job: &Job, session: Option<&str>) -> Outcome {
    let Job {
        setup,
        kasten,
        events,
        chat,
        turn,
        session: chats_own,
        cancel,
        said,
        look,
        blocks,
        ..
    } = job;
    let text = veil::for_agent(kasten, said);
    let closed = !kasten.veil().is_empty();
    let agent = setup.agent;
    let root = kasten.root().to_path_buf();
    let mut server = mcp::server_for(&setup.exe, &root, chats_own);
    // An agent's own file tools know nothing of what is hidden. While something is, it has none of them,
    // works in an empty folder and reads pages only through KastenFlow's tools.
    let cwd = if closed {
        let room = setup.cache.join("no-files");
        if let Err(err) = std::fs::create_dir_all(&room) {
            return failed(format!("The agent's folder could not be made: {err}"));
        }
        room
    } else {
        root.clone()
    };
    if *look {
        server = mcp::looking(server);
    }
    let (args, start, mut extra) = match agent {
        Agent::ClaudeCode => {
            let config = match mcp::write_claude_config(&setup.cache, &root, chat, &server) {
                Ok(path) => path,
                Err(err) => return failed(err),
            };
            let settings = match mcp::write_claude_settings(&setup.cache, &root) {
                Ok(path) => path,
                Err(err) => return failed(err),
            };
            let args = args::with_settings(
                args::claude_args_for(&mcp::plain(&config), session, closed),
                &mcp::plain(&settings),
            );
            (
                args::told_too(
                    if *look {
                        args::claude_looks(args, closed)
                    } else {
                        args
                    },
                    blocks.line(),
                ),
                vec![claude::initialize_line(), claude::user_line(text.as_str())],
                Vec::new(),
            )
        }
        Agent::OpenCode => (
            args::opencode_args(session),
            // It has no option for instructions: they go with the message.
            vec![format!(
                "{}\n\n(KastenFlow says: {})",
                text.as_str().replace("\r\n", "\n"),
                blocks.line()
            )],
            if *look {
                args::opencode_looks(&server, closed)
            } else {
                args::opencode_env_for(&server, closed)
            },
        ),
    };
    extra.extend(env::git_kept_out(&root));
    let spec = Spec {
        program: setup.program.path.clone(),
        args: prefs::apply(agent, &setup.prefs, args),
        cwd,
        env: env::scrubbed(std::env::vars_os(), &extra),
    };
    let mut process = match Process::start(&spec) {
        Ok(process) => process,
        Err(err) => {
            return failed(crate::chat::cli::explain::start_failure(
                agent,
                &err,
                Some(&spec.cwd),
            ));
        }
    };
    let describe = |name: &str, input: &Value, result: &Result<Value, String>| {
        Some(summary::describe(kasten, name, input, result))
    };
    drive(
        &mut process,
        &start,
        &Drive {
            agent,
            events: events.as_ref(),
            chat,
            turn,
            cancel,
            approvals: &setup.hub.approvals,
            limits: setup.limits,
            describe: &describe,
        },
    )
}
