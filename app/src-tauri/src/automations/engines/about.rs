//! What the editor says of the engines: which can be used here, who pays, and
//! about how much a run takes.

use kasten_core::automation::{Draft, Engine, Every, When};
use kasten_mcp::unattended::{INSTRUCTIONS, unattended_specs};
use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::program::{codex_help, find_codex};
use super::tally::tokens_in;
use crate::chat::cli::Agent;
use crate::chat::cli::commands::saved;
use crate::chat::cli::resolve::resolve_with_command;
use crate::chat::state::ChatState;
use crate::chat::toolbox;
use crate::commands::notes::OpenVault;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    pub engine: Engine,
    pub label: String,
    pub ready: bool,
    /// Why not, or what to know: who pays, and what its provider says of automatic use.
    pub note: Option<String>,
    /// For the chat: the providers that can be picked. The first is the one asked when none is.
    pub providers: Vec<String>,
    /// Models it is known to take, though any other can be named. None for the
    /// chat, whose providers have lists of their own.
    pub models: Vec<String>,
    /// The model it asks when none is named, where one is set in Settings.
    pub usual: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Estimate {
    /// Tokens a usual run takes, and the most it may.
    pub tokens: u64,
    pub most: u64,
    /// Dollars, where the engine tells its cost: the cap.
    pub dollars: Option<f64>,
    /// Runs in a month of 30 days; none when notes or a button start it.
    pub runs: Option<u32>,
}

const CLAUDE: &str = "Uses your own Claude Code sign-in; each run counts against its plan or bill. Anthropic allows your own sign-in in Claude Code itself and says its plan limits assume ordinary individual use. It does not say how scheduled runs count.";
const CODEX: &str = "Uses your own Codex sign-in; each run counts against its plan or bill. OpenAI's documentation names an API key as the usual way for automatic runs.";
const CHAT: &str = "Uses a provider from Settings; its key or plan pays for each run.";

/// The names of models an engine is known to take.
pub(super) fn known_models(engine: Engine) -> &'static [&'static str] {
    match engine {
        Engine::ClaudeCode => &super::claude::MODELS,
        Engine::Codex => &crate::chat::chatgpt::models::DEFAULTS,
        Engine::Chat => &[],
    }
}

fn info(engine: Engine, label: &str, problem: Option<String>, note: &str) -> EngineInfo {
    EngineInfo {
        engine,
        label: label.to_owned(),
        ready: problem.is_none(),
        note: Some(problem.unwrap_or_else(|| note.to_owned())),
        providers: Vec::new(),
        models: known_models(engine)
            .iter()
            .map(|name| (*name).to_owned())
            .collect(),
        usual: None,
    }
}

/// The engines on this computer. Nothing is asked of a provider.
pub fn engine_infos(app: &AppHandle) -> Vec<EngineInfo> {
    let state = app.try_state::<ChatState>();
    let prefs = state
        .as_ref()
        .map(|s| saved(s).claude_code)
        .unwrap_or_default();
    let claude = resolve_with_command(Agent::ClaudeCode, &prefs.command)
        .is_none()
        .then(|| {
            "Claude Code was not found on this computer. Settings, AI agents, says how to install it."
                .to_owned()
        });
    let codex = match find_codex() {
        Some(found) => codex_help(&found).err(),
        None => Some("Codex was not found on this computer.".to_owned()),
    };
    let providers = state
        .zip(app.try_state::<OpenVault>())
        .and_then(|(state, vault)| Some(super::chat::ready(&state, &*vault.require().ok()?)))
        .unwrap_or_default();
    let chat = providers
        .is_empty()
        .then(|| "The chat has no provider yet. Add one in Settings, AI providers.".to_owned());
    vec![
        EngineInfo {
            usual: Some(prefs.model).filter(|model| !model.is_empty()),
            ..info(Engine::ClaudeCode, "Claude Code", claude, CLAUDE)
        },
        info(Engine::Codex, "Codex", codex, CODEX),
        EngineInfo {
            providers,
            ..info(Engine::Chat, "Built-in chat", chat, CHAT)
        },
    ]
}

/// Requests a usual run makes, and what one of them reads and writes: a note or
/// two and a few words.
const USUAL_TURNS: u64 = 6;
const A_TURN: u64 = 2_000;

/// Runs in 30 days, for one that a time starts.
fn runs(when: &When) -> Option<u32> {
    match when {
        When::Time { every, days, .. } => Some(match every {
            Every::Day => 30,
            Every::Week => (days.len() as u32 * 30).div_ceil(7),
            Every::Month => 1,
        }),
        _ => None,
    }
}

/// About what a run takes: rough, from what it is told and a usual number of
/// steps, never more than its limits let it.
pub fn estimate(draft: &Draft) -> Estimate {
    let runs = runs(&draft.when);
    let Some((engine, ..)) = draft.asks() else {
        return Estimate {
            tokens: 0,
            most: 0,
            dollars: None,
            runs,
        };
    };
    let told = unattended_specs()
        .iter()
        .map(toolbox::weight)
        .sum::<usize>() as u64
        + tokens_in(INSTRUCTIONS)
        + tokens_in(&draft.prompt);
    let turns = USUAL_TURNS.min(u64::from(draft.limits.turns));
    let tokens = match engine {
        // Each request sends all that was said before again.
        Engine::Chat => told * turns + A_TURN * turns * (turns + 1) / 2,
        // What the provider still has from the request before is not counted.
        Engine::ClaudeCode | Engine::Codex => told + A_TURN * turns,
    };
    Estimate {
        tokens: (tokens.div_ceil(1_000) * 1_000).min(draft.limits.tokens),
        most: draft.limits.tokens,
        dollars: (engine == Engine::ClaudeCode).then_some(draft.limits.dollars),
        runs,
    }
}
