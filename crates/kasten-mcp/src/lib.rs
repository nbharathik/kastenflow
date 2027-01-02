//! The MCP server over kasten-core, as a
//! library: the `kasten-mcp` binary and the desktop app's `--mcp` mode
//! both call [`run`], and the app's chat calls the same tools in-process
//! through [`tools`].

mod agent_guide;
pub mod animation_words;
mod blanks;
mod board_help;
pub mod bridge;
pub mod build;
mod config_watch;
pub mod decks;
mod diagram_guide;
pub mod diagram_words;
mod door;
mod groups;
mod http;
mod json_entry;
mod latex_instructions;
pub mod latex_words;
mod mcp_animation;
mod mcp_board;
mod mcp_diagram;
mod mcp_diagram_ai;
mod mcp_diagram_more;
mod mcp_figure;
mod mcp_latex;
mod mcp_latex_app;
mod mcp_latex_files;
mod mcp_latex_more;
mod mcp_pages;
mod mcp_parity;
mod mcp_prompts;
mod mcp_read;
mod mcp_reshape;
mod mcp_resources;
mod mcp_skills;
mod mcp_smart;
mod mcp_structure;
mod mcp_studio;
mod mcp_widget;
mod mcp_write;
mod organise_prompt;
mod page_instructions;
mod params;
mod params_animation;
mod params_diagram;
mod params_figure;
mod params_latex;
mod params_latex_files;
mod params_latex_more;
mod params_pages;
mod params_parity;
mod params_reshape;
mod params_skills;
mod params_smart;
mod params_structure;
mod params_studio;
mod params_widget;
pub mod parity_words;
mod plugins;
pub mod presence;
mod schema;
pub mod sent;
mod server;
mod session_id;
mod setup;
mod setup_files;
mod slides_group;
#[cfg(feature = "render")]
mod smart_draw;
mod smart_instructions;
pub mod smart_kit;
pub mod smart_words;
pub mod studio_words;
mod token;
pub mod tool_words;
pub mod tools;
pub mod unattended;
pub mod widget_words;
mod zone;

/// The session an agent goes on in, or a fresh one.
pub use session_id::{is_session_id, session_of};
/// KastenFlow's entry in another app's JSON settings, and no other byte of them.
pub use setup_files::json_with;
/// The vault's token for MCP over HTTP, made on first use.
pub use token::token as http_token;
pub use zone::use_local_zone;

/// The port the HTTP server listens on unless told another.
pub const DEFAULT_PORT: u16 = 7433;

use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use kasten_core::Kasten;
use rmcp::ServiceExt;

use crate::groups::Sent;
use crate::server::KastenServer;
use crate::setup::{Server, TARGETS, Target};
use crate::setup_files::{Doing, Places};

const USAGE: &str = "Usage: kasten-mcp --vault <path> [--http [--port 7433]]
       kasten-mcp --vault <path> --check
       kasten-mcp --vault <path> --setup claude-code|claude-desktop|cursor|codex|http
       kasten-mcp --vault <path> --setup claude-desktop|cursor|codex --write
       kasten-mcp --setup claude-desktop|cursor|codex --remove

Serves a KastenFlow vault to AI agents over MCP. Without --http it speaks
stdio, for Claude Code and Claude Desktop. The vault is --vault, else
KASTEN_VAULT. It must keep history (turn it on in KastenFlow's settings or
with `kastenflow start-history`), so every agent change can be undone.

--check prints how the server is doing (the vault, its history, and whether
slides can be drawn here: a browser, the page it draws with, its sandbox) and
exits with 1 when something is wrong. --setup prints the lines that connect an
agent to this vault, for this program. With --write it puts them into that app's
settings file itself, and with --remove takes them out; nothing else in the file
changes.

An agent is sent the tools most requests need and finds the rest with
find_tools. --tools all sends it every tool at once, for a client that cannot
look for them. --session <id> (or KASTEN_SESSION) goes on with a session, so
several runs are undone together.

--propose <change set id>, with --session, serves an agent that works while
nobody watches: it may read notes and propose changes, which are held in that
change set for a person to look through. It has no other tools, and no --http.";

struct Options {
    vault: PathBuf,
    http: bool,
    port: u16,
    check: bool,
    setup: Option<Target>,
    /// With `--setup`: the entry is written or removed, not printed.
    doing: Option<Doing>,
    sent: Sent,
    session: Option<String>,
    /// The change set of a run nobody watches; its writes go there and it has few tools.
    propose: Option<String>,
}

fn options(args: &[String]) -> Result<Option<Options>, String> {
    let mut vault = std::env::var_os("KASTEN_VAULT").map(PathBuf::from);
    let mut http = false;
    let mut port = DEFAULT_PORT;
    let mut check = false;
    let mut setup = None;
    let mut doing = None;
    let mut sent = Sent::default();
    let mut session = std::env::var("KASTEN_SESSION")
        .ok()
        .filter(|id| is_session_id(id));
    let mut propose = None;
    let mut iter = args.iter();
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "-V" | "--version" => {
                println!("kasten-mcp {}", kasten_core::VERSION);
                return Ok(None);
            }
            "-h" | "--help" => {
                println!("kasten-mcp {}\n\n{USAGE}", kasten_core::VERSION);
                return Ok(None);
            }
            "--vault" => vault = Some(iter.next().ok_or("--vault needs a path")?.into()),
            "--http" => http = true,
            "--check" => check = true,
            "--setup" => {
                let word = iter
                    .next()
                    .ok_or_else(|| format!("--setup needs {TARGETS}"))?;
                setup =
                    Some(Target::parse(word).ok_or_else(|| {
                        format!("Not something to set up: {word}. Use {TARGETS}.")
                    })?);
            }
            "--write" => doing = Some(Doing::Write),
            "--remove" => doing = Some(Doing::Remove),
            "--tools" => {
                let word = iter.next().ok_or("--tools needs few or all")?;
                sent = Sent::parse(word)
                    .ok_or_else(|| format!("--tools is few or all, not {word}"))?;
            }
            "--session" => {
                let id = iter.next().ok_or("--session needs a session's id")?;
                if !is_session_id(id) {
                    return Err(format!("Not a session's id: {id}"));
                }
                session = Some(id.clone());
            }
            "--propose" => {
                let id = iter.next().ok_or("--propose needs a change set's id")?;
                if !is_session_id(id) {
                    return Err(format!("Not a change set's id: {id}"));
                }
                propose = Some(id.clone());
            }
            "--port" => {
                let value = iter.next().ok_or("--port needs a number")?;
                port = value.parse().map_err(|_| format!("Not a port: {value}"))?;
            }
            other => return Err(format!("Unknown argument {other}\n\n{USAGE}")),
        }
    }
    if doing.is_some() && setup.is_none() {
        return Err(format!("--write and --remove go with --setup\n\n{USAGE}"));
    }
    if propose.is_some() {
        if session.is_none() {
            return Err(format!("--propose needs --session\n\n{USAGE}"));
        }
        if http || check || setup.is_some() {
            return Err(format!(
                "--propose goes with --session only, never with --http\n\n{USAGE}"
            ));
        }
    }
    // Taking an entry out needs no vault: the folder may be gone.
    let vault = match (vault, doing) {
        (Some(vault), _) => vault,
        (None, Some(Doing::Remove)) => PathBuf::new(),
        (None, _) => {
            return Err(format!(
                "No vault given: say where your notes are with --vault <path>, or set KASTEN_VAULT\n\n{USAGE}"
            ));
        }
    };
    Ok(Some(Options {
        vault,
        http,
        port,
        check,
        setup,
        doing,
        sent,
        session,
        propose,
    }))
}

/// Writes to stderr in one go, and carries on if no one reads it any more:
/// a server must not stop because the terminal that started it went away.
pub(crate) fn say(text: &str) {
    use std::io::Write;
    let _ = std::io::stderr().write_all(text.as_bytes());
}

/// Writes to stdout, for what a person asked to see (`--check`, `--setup`).
fn out(text: &str) {
    use std::io::Write;
    let mut stdout = std::io::stdout();
    let _ = stdout.write_all(text.as_bytes());
    let _ = stdout.flush();
}

/// Runs the server as `kasten-mcp` would with these arguments (the program
/// name left out), until the client goes away.
pub fn run(args: &[String]) -> ExitCode {
    serve(args, false)
}

/// The same for the desktop app, which calls this for `--mcp` (and gives it
/// the arguments after it), so an installed app is all an agent needs. It
/// differs only in what `--setup` prints: the app is started with `--mcp`.
pub fn run_in_app(args: &[String]) -> ExitCode {
    serve(args, true)
}

/// `--setup`: the lines that connect an agent to the vault, for this program.
fn print_setup(target: Target, options: &Options, app: bool) -> ExitCode {
    let vault = match std::fs::canonicalize(&options.vault) {
        _ if options.doing == Some(Doing::Remove) => String::new(),
        Ok(path) => setup::plain(&path),
        Err(err) => {
            say(&format!(
                "kasten-mcp: cannot find {}: {err}\n",
                options.vault.display()
            ));
            return ExitCode::from(2);
        }
    };
    let exe = match std::env::current_exe() {
        Ok(path) => setup::plain(&path),
        Err(err) => {
            say(&format!(
                "kasten-mcp: cannot tell where this program is: {err}\n"
            ));
            return ExitCode::from(2);
        }
    };
    if let Some(doing) = options.doing {
        let Some(places) = Places::of_this_computer() else {
            say("kasten-mcp: cannot tell where your settings are kept (HOME is not set)\n");
            return ExitCode::from(2);
        };
        return match setup_files::run(&places, target, doing, &Server::of(&exe, app), &vault) {
            Ok(said) => {
                out(&format!("{said}.\n"));
                ExitCode::SUCCESS
            }
            Err(why) => {
                say(&format!("kasten-mcp: {why}\n"));
                ExitCode::from(2)
            }
        };
    }
    out(&setup::text(
        target,
        &Server::of(&exe, app),
        &vault,
        options.port,
    ));
    ExitCode::SUCCESS
}

/// `--check`: how the server is doing, as JSON; exit 1 when something is wrong.
fn print_check(kasten: &Kasten) -> ExitCode {
    let (status, problems) = tools::health(kasten, None, "check", None);
    out(&format!(
        "{}\n",
        serde_json::to_string_pretty(&status).unwrap_or_default()
    ));
    for problem in &problems {
        say(&format!("kasten-mcp: {problem}\n"));
    }
    if problems.is_empty() {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

fn serve(args: &[String], app: bool) -> ExitCode {
    let options = match options(args) {
        Ok(Some(options)) => options,
        Ok(None) => return ExitCode::SUCCESS,
        Err(message) => {
            say(&format!(
                "kasten-mcp: {message}
"
            ));
            return ExitCode::from(2);
        }
    };
    if let Some(target) = options.setup {
        return print_setup(target, &options, app);
    }
    use_local_zone();
    let kasten = match Kasten::open(&options.vault) {
        Ok(kasten) => Arc::new(kasten),
        Err(err) => {
            say(&format!(
                "kasten-mcp: cannot open {}: {err}
",
                options.vault.display()
            ));
            return ExitCode::from(2);
        }
    };
    if options.check {
        return print_check(&kasten);
    }
    if let Some(trouble) = kasten.history_trouble().filter(|_| !kasten.has_history()) {
        say(&format!(
            "kasten-mcp: the history of {} is off: {}, so agent changes could not be undone. \
             Vault health in KastenFlow says what to do.\n",
            options.vault.display(),
            trouble.what
        ));
        return ExitCode::from(2);
    }
    if !kasten.has_history() {
        say(&format!(
            "kasten-mcp: {} keeps no history, so agent changes could not be undone. \
             Turn on history in KastenFlow's settings or run `kastenflow start-history --vault {}`.\n",
            options.vault.display(),
            options.vault.display()
        ));
        return ExitCode::from(2);
    }
    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(err) => {
            say(&format!(
                "kasten-mcp: {err}
"
            ));
            return ExitCode::FAILURE;
        }
    };
    let _outside = watch_outside(&kasten);
    let result = runtime.block_on(async move {
        if let (Some(changes), Some(session)) = (&options.propose, &options.session) {
            unattended::serve(kasten, session, changes).await
        } else if options.http {
            http::serve(kasten, options.port, options.sent).await
        } else {
            stdio(kasten, options.sent, options.session).await
        }
    });
    // A browser is not stopped by the program that started it ending.
    decks::render::shutdown();
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            say(&format!(
                "kasten-mcp: {err}
"
            ));
            ExitCode::FAILURE
        }
    }
}

/// Takes in what other programs change in the vault while this runs, so a
/// search finds it: the app may not be open to do so.
fn watch_outside(kasten: &Arc<Kasten>) -> Option<kasten_core::watch::VaultWatcher> {
    let vault = Arc::clone(kasten);
    kasten_core::watch::watch(kasten.root(), move |changes| {
        let now = kasten_core::Instant::now().millis;
        if changes.rescan {
            let _ = vault.rescan(now);
        } else {
            vault.outside_changes(&changes.paths, now);
        }
    })
    .inspect_err(|err| {
        say(&format!(
            "kasten-mcp: what other programs change shows later: {err}\n"
        ));
    })
    .ok()
}

async fn stdio(kasten: Arc<Kasten>, sent: Sent, session: Option<String>) -> Result<(), String> {
    let server = KastenServer::new(Arc::clone(&kasten))
        .sending(sent)
        .in_session(session);
    let connected = server.connected();
    let running = server
        .serve(rmcp::transport::stdio())
        .await
        .map_err(|e| e.to_string())?;
    // A plugin turned on or off in the app changes the tools this client has.
    let watching = tokio::spawn(config_watch::watch(
        Arc::clone(&kasten),
        running.peer().clone(),
        sent,
        Arc::clone(&connected),
    ));
    let waited = running.waiting().await;
    watching.abort();
    connected.leaves();
    waited.map_err(|e| e.to_string())?;
    // Agent ops commit at once; this catches anything else still waiting.
    let _ = kasten.commit_edits();
    Ok(())
}
