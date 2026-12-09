//! The window's commands for the agent CLIs: what Settings › Agents lists and
//! tests, the answer to a card, and what `chat_send` needs to start a turn.

use tauri::{AppHandle, Manager, State};

use super::Agent;
use super::detect::{self, AgentCheck, AgentInfo};
use super::drive::Limits;
use super::prefs::{AgentPrefs, AllPrefs};
use super::resolve::resolve_with_command;
use crate::chat::providers::ChatProvider;
use crate::chat::state::{ChatState, blocking};
use crate::chat::threads::CliSetup;
use crate::commands::notes::OpenVault;

/// The agents as pseudo-providers, for the model picker: a thread uses one by
/// this name. `has_key` says whether the program was found: at the path the
/// person set in Settings when they set one, else as the app looks for it.
pub fn providers(prefs: &AllPrefs) -> Vec<ChatProvider> {
    Agent::ALL
        .into_iter()
        .map(|agent| ChatProvider {
            name: agent.provider_name().to_owned(),
            kind: "cli".to_owned(),
            base_url: String::new(),
            model: String::new(),
            has_key: resolve_with_command(agent, &prefs.of(agent).command).is_some(),
            confirmed: true,
        })
        .collect()
}

/// What a turn with `agent` needs, or the sentence that says why it cannot start.
pub fn setup(app: &AppHandle, state: &ChatState, agent: Agent) -> Result<CliSetup, String> {
    let prefs = state
        .config_dir()
        .map(|dir| AllPrefs::load(&dir))
        .unwrap_or_default()
        .of(agent)
        .clone();
    let program = resolve_with_command(agent, &prefs.command).ok_or_else(|| {
        if prefs.command.trim().is_empty() {
            format!(
                "{} was not found on this computer, so this chat cannot use it. {} Then choose it again.",
                agent.label(),
                agent.install_hint()
            )
        } else {
            format!(
                "There is no file at {}, where Settings says {} is. Fix the path in Settings, Agents, or clear it.",
                prefs.command.trim(),
                agent.label()
            )
        }
    })?;
    // What was kept in an earlier version is checked again: an option that is no longer allowed is not passed on.
    let prefs = prefs
        .checked(&|p: &std::path::Path| p.is_file())
        .map_err(|why| {
            format!(
                "The settings for {} cannot be used: {why} Fix them in Settings, Agents.",
                agent.label()
            )
        })?;
    let exe = std::env::current_exe()
        .map_err(|e| format!("KastenFlow's own program could not be found: {e}"))?;
    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("The app's cache folder could not be found: {e}"))?
        .join("agents");
    Ok(CliSetup {
        agent,
        program,
        prefs,
        exe,
        cache,
        hub: std::sync::Arc::clone(&state.agents),
        limits: Limits::default(),
    })
}

/// The agents on this computer: where each program is and its version.
#[tauri::command]
pub async fn agents_list(state: State<'_, ChatState>) -> Result<Vec<AgentInfo>, String> {
    let prefs = saved(&state);
    blocking(move || Ok(detect::list(&prefs))).await
}

pub fn saved(state: &ChatState) -> AllPrefs {
    state
        .config_dir()
        .map(|dir| AllPrefs::load(&dir))
        .unwrap_or_default()
}

/// "Test": starts the program, in the open vault's folder as a chat would, for
/// its version and asks whether it is signed in.
#[tauri::command]
pub async fn agents_test(
    vault: State<'_, OpenVault>,
    state: State<'_, ChatState>,
    id: String,
) -> Result<AgentCheck, String> {
    let agent = Agent::of_id(&id).ok_or_else(|| format!("There is no agent called “{id}”"))?;
    let prefs = saved(&state).of(agent).clone();
    let folder = vault.require().ok().map(|k| k.root().to_path_buf());
    blocking(move || Ok(detect::test(agent, &prefs, folder.as_deref()))).await
}

/// What the person set for each agent.
#[tauri::command]
pub fn agents_prefs(state: State<'_, ChatState>) -> AllPrefs {
    saved(&state)
}

/// Keeps what the person set for one agent, after checking it; the settings as kept.
#[tauri::command]
pub async fn agents_prefs_set(
    state: State<'_, ChatState>,
    id: String,
    prefs: AgentPrefs,
) -> Result<AllPrefs, String> {
    let agent = Agent::of_id(&id).ok_or_else(|| format!("There is no agent called “{id}”"))?;
    let dir = state
        .config_dir()
        .ok_or("The app's settings folder could not be found")?;
    blocking(move || {
        let checked = prefs.checked(&|p: &std::path::Path| p.is_file())?;
        let mut all = AllPrefs::load(&dir);
        all.set(agent, checked);
        all.save(&dir)?;
        Ok(all)
    })
    .await
}

/// The person's answer to a card: allow or deny what the agent asked. Whether
/// the question was still open.
#[tauri::command(async)]
pub fn chat_agent_answer(
    state: State<'_, ChatState>,
    chat: String,
    id: String,
    allow: bool,
    message: Option<String>,
) -> bool {
    let message = message
        .map(|m| m.trim().to_owned())
        .filter(|m| !m.is_empty());
    state.agents.approvals.answer(&chat, &id, allow, message)
}
