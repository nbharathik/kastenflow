//! Agent review and sessions: proposals waiting for the owner, accepting or
//! rejecting them, agent sessions and undoing one.

use std::collections::BTreeMap;

use kasten_core::agent::Proposal;
use kasten_core::{
    ChangedFile, Digest, Happened, Instant, ProposalPart, SessionInfo, SettledPart, Undone,
};
use serde_json::Value;
use tauri::State;

use super::notes::OpenVault;

/// Who accepts or rejects: the login name, as the CLI uses.
pub(crate) fn owner() -> String {
    std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .unwrap_or_else(|_| "you".to_owned())
}

#[tauri::command(async)]
pub fn list_proposals(state: State<'_, OpenVault>) -> Result<Vec<Proposal>, String> {
    state.run(|k| k.proposals())
}

#[tauri::command(async)]
pub fn accept_proposal(state: State<'_, OpenVault>, id: String) -> Result<Value, String> {
    state.run(|k| {
        super::plans::not_unseen(k, &id)?;
        k.commit_edits()?;
        k.accept_proposal(&id, &owner(), Instant::now())
    })
}

/// Accepts a change to a page's text with only the hunks the person kept: `body`
/// is the text they put together. Merged with edits made since, as a whole
/// acceptance is, and refused where those overlap.
#[tauri::command(async)]
pub fn accept_proposal_hunks(
    state: State<'_, OpenVault>,
    id: String,
    body: String,
) -> Result<Value, String> {
    state.run(|k| {
        k.commit_edits()?;
        k.accept_proposal_hunks(&id, &owner(), &body, Instant::now())
    })
}

/// What the window decided of a text change: the page's text it was decided
/// on, that text with what was kept, and what still waits.
#[derive(serde::Deserialize)]
pub struct Part {
    base: String,
    body: Option<String>,
    rest: Option<String>,
}

/// Decides some of a proposed change to a page's text: writes what was kept
/// and leaves the rest waiting.
#[tauri::command(async)]
pub fn settle_proposal_part(
    state: State<'_, OpenVault>,
    id: String,
    part: Part,
) -> Result<SettledPart, String> {
    let part = ProposalPart {
        base: &part.base,
        body: part.body.as_deref(),
        rest: part.rest.as_deref(),
    };
    state.run(|k| {
        k.commit_edits()?;
        k.settle_proposal_part(&id, &owner(), &part, Instant::now())
    })
}

#[tauri::command(async)]
pub fn reject_proposal(state: State<'_, OpenVault>, id: String) -> Result<(), String> {
    state.run(|k| k.reject_proposal(&id, &owner(), Instant::now()))
}

#[tauri::command(async)]
pub fn list_sessions(
    state: State<'_, OpenVault>,
    limit: Option<usize>,
) -> Result<Vec<SessionInfo>, String> {
    state.run(|k| k.sessions_with_trust(limit.unwrap_or(50), Instant::now()))
}

/// What agents did since `since` (milliseconds since the Unix epoch), session
/// by session, for Home's "Agents today". A person's edits are not in it.
#[tauri::command(async)]
pub fn activity_digest(state: State<'_, OpenVault>, since: u64) -> Result<Digest, String> {
    state.run(|k| k.activity_digest(since))
}

/// What happened between two days, for the reviews: `since` is `day`, `week`,
/// `review` or a day. It reads only.
#[tauri::command(async)]
pub fn happened(
    state: State<'_, OpenVault>,
    since: String,
    to: Option<String>,
    project: Option<String>,
) -> Result<Happened, String> {
    state.run(|k| k.happened(&since, to.as_deref(), project.as_deref()))
}

/// Takes a session back; with `chat`, all that was done in the chat it belongs to, whichever agent answered.
#[tauri::command(async)]
pub fn undo_session(
    state: State<'_, OpenVault>,
    session: String,
    chat: Option<bool>,
) -> Result<Undone, String> {
    state.run(|k| {
        k.commit_edits()?;
        if chat == Some(true) {
            k.undo_chat(&session, Instant::now())
        } else {
            k.undo_session(&session, Instant::now())
        }
    })
}

/// Lifts a session's soft limits for `minutes`.
#[tauri::command(async)]
pub fn trust_session(
    state: State<'_, OpenVault>,
    session: String,
    minutes: Option<u64>,
) -> Result<(), String> {
    let until = Instant::now().millis + minutes.unwrap_or(60).min(24 * 60) * 60_000;
    state.run(|k| k.trust_session(&session, until))
}

/// The sessions trusted now, each with when that ends (milliseconds since the
/// Unix epoch): the mark beside a session in the views that read no history.
#[tauri::command(async)]
pub fn trusted_sessions(state: State<'_, OpenVault>) -> Result<BTreeMap<String, u64>, String> {
    state.run(|k| Ok(k.trusted_sessions(Instant::now())))
}

/// The files one commit changed, before and after.
#[tauri::command(async)]
pub fn commit_changes(
    state: State<'_, OpenVault>,
    rev: String,
) -> Result<Vec<ChangedFile>, String> {
    state.run(|k| k.commit_changes(&rev))
}

/// The one sentence Settings shows when the agent that last connected was offered an older server than this app ships.
/// Nothing when it matches, and nothing when no agent has connected yet.
#[tauri::command(async)]
pub fn mcp_build_warning(state: State<'_, OpenVault>) -> Result<Option<String>, String> {
    let kasten = state.require()?;
    let Some(seen) = kasten_core::agent::load_mcp_seen(kasten.root()) else {
        return Ok(None);
    };
    let (tools, router_hash) = kasten_mcp::build::shipped();
    Ok(kasten_core::agent::mcp_stale_warning(
        &seen,
        tools,
        &router_hash,
    ))
}

/// The token clients send to this vault's MCP server over HTTP, made on
/// first use: for "Copy token" in Settings. Only the main window may ask.
#[tauri::command(async)]
pub fn mcp_token(state: State<'_, OpenVault>) -> Result<String, String> {
    let kasten = state.require()?;
    kasten_mcp::http_token(kasten.root()).map_err(|e| format!("Could not make the token: {e}"))
}
