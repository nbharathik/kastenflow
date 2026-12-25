//! The blocking half of a CLI turn: starts the program for one message and
//! drives it to its end, and runs it once more without a saved conversation
//! when the CLI says that conversation is gone.

use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use kasten_core::Kasten;
use serde_json::Value;

use super::cli::Setup;
use crate::chat::cli::drive::{Drive, Outcome, drive};
use crate::chat::cli::process::{Process, Spec};
use crate::chat::cli::{Agent, args, claude, env, mcp, prefs, resume};
use crate::chat::event::{ChatEvent, EventKind, Events};
use crate::chat::summary;
use crate::chat::turn::Ending;

pub(super) struct Job {
    pub(super) setup: Setup,
    pub(super) kasten: Arc<Kasten>,
    pub(super) events: Arc<dyn Events>,
    pub(super) chat: String,
    pub(super) turn: String,
    pub(super) cancel: Arc<AtomicBool>,
    pub(super) text: String,
    /// The chat only looks: the agent gets no tool that writes.
    pub(super) look: bool,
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
    resume::go_on(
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
    )
}

/// One start of the program, resuming `session` when there is one.
fn run_once(job: &Job, session: Option<&str>) -> Outcome {
    let Job {
        setup,
        kasten,
        events,
        chat,
        turn,
        cancel,
        text,
        look,
    } = job;
    let agent = setup.agent;
    let root = kasten.root().to_path_buf();
    let mut server = mcp::server_for(&setup.exe, &root);
    if *look {
        server = mcp::looking(server);
    }
    let (args, start, extra) = match agent {
        Agent::ClaudeCode => {
            let config = match mcp::write_claude_config(&setup.cache, &root, chat, &server) {
                Ok(path) => path,
                Err(err) => return failed(err),
            };
            let args = args::claude_args(&mcp::plain(&config), session);
            (
                if *look {
                    args::claude_looks(args)
                } else {
                    args
                },
                vec![claude::initialize_line(), claude::user_line(text)],
                Vec::new(),
            )
        }
        Agent::OpenCode => (
            args::opencode_args(session),
            vec![text.replace("\r\n", "\n")],
            if *look {
                args::opencode_looks(&server)
            } else {
                args::opencode_env(&server)
            },
        ),
    };
    let spec = Spec {
        program: setup.program.path.clone(),
        args: prefs::apply(agent, &setup.prefs, args),
        cwd: root,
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
