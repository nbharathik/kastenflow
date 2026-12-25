//! The agents at work, in the window: who is here and what each does, and what
//! a person may do about one (pause it, turn it off, hold it to review, stop
//! trusting it, take back one page of its work). These commands run as the
//! person, and no agent tool reaches them.

use kasten_core::config_keys::{AgentAccess, AgentMode};
use kasten_core::history::Actor;
use kasten_core::{AgentsNow, Instant, UndonePage};
use tauri::State;

use super::agent_server_test::{ServerTest, test_server};
use super::notes::OpenVault;

/// The agents here now, and those that did something since `since`
/// (milliseconds since the Unix epoch).
#[tauri::command(async)]
pub fn agents_now(state: State<'_, OpenVault>, since: u64) -> Result<AgentsNow, String> {
    state.run(|k| k.agents_now(since, Instant::now()))
}

/// Lets an agent work, pauses it or turns it off: one commit, by the person.
#[tauri::command(async)]
pub fn set_agent_access(
    state: State<'_, OpenVault>,
    client: String,
    access: AgentAccess,
) -> Result<(), String> {
    state.run(|k| {
        k.commit_edits()?;
        k.set_agent_access(&Actor::Human, &client, access, Instant::now())
    })
}

/// Holds an agent to review, or (none) to the vault's mode again.
#[tauri::command(async)]
pub fn set_agent_own_mode(
    state: State<'_, OpenVault>,
    client: String,
    mode: Option<AgentMode>,
) -> Result<(), String> {
    state.run(|k| {
        k.commit_edits()?;
        k.set_agent_own_mode(&Actor::Human, &client, mode, Instant::now())
    })
}

/// Takes back the trust `trust_session` gave.
#[tauri::command(async)]
pub fn untrust_session(state: State<'_, OpenVault>, session: String) -> Result<(), String> {
    state.run(|k| k.untrust_session(&session))
}

/// Undoes what a session did to one page, and leaves the rest of its work.
#[tauri::command(async)]
pub fn undo_session_page(
    state: State<'_, OpenVault>,
    session: String,
    path: String,
) -> Result<UndonePage, String> {
    state.run(|k| {
        k.commit_edits()?;
        k.undo_session_page(&session, &path, Instant::now())
    })
}

/// Starts the server an agent would start for this vault, asks it for its
/// tools, and stops it: whether an agent could connect.
#[tauri::command(async)]
pub fn test_agent_server(state: State<'_, OpenVault>) -> Result<ServerTest, String> {
    let kasten = state.require()?;
    let exe =
        std::env::current_exe().map_err(|e| format!("Could not tell where KastenFlow is: {e}"))?;
    let mut server = crate::chat::cli::mcp::server_for(&exe, kasten.root(), "");
    // It works in no session, as the server of an agent from outside.
    if let Some(at) = server.args.iter().position(|arg| arg == "--session") {
        server.args.truncate(at);
    }
    Ok(test_server(&server))
}
