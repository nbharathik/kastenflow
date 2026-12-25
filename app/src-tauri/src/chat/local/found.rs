//! The AIs already on this computer that a chat can use at once: a running
//! Ollama or LM Studio, an installed coding agent, and Codex, whose people
//! have a ChatGPT plan to sign in with. Only this computer is asked, for a
//! second; a program is only looked for, never started, and none of its
//! files are read.

use std::cmp::Reverse;
use std::path::Path;
use std::time::Duration;

use reqwest::Client;
use serde::Serialize;
use serde_json::Value;
use tauri::State;

use super::ask;
use super::start::Local;
use crate::chat::cli::Agent;
use crate::chat::cli::commands::saved;
use crate::chat::cli::resolve::{Places, find, resolve_with_command};
use crate::chat::state::{ChatState, blocking};

/// How long each server may take to say what it has.
const LIMIT: Duration = Duration::from_secs(1);
/// How many of Ollama's models are asked whether they use tools.
const LOOKED_AT: usize = 12;

/// An AI found on this computer.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundHere {
    pub id: &'static str,
    pub label: &'static str,
    /// What uses it: `provider`, `agent` or `chatgpt`.
    #[serde(rename = "use")]
    pub used_by: &'static str,
    /// For a server: its address, and its models with the best to start with first.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_url: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub models: Option<Vec<String>>,
    /// For an agent: the provider name a chat uses it by.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider: Option<&'static str>,
}

/// A server that runs, with its models.
fn served(local: Local, models: Vec<String>) -> FoundHere {
    FoundHere {
        id: local.id(),
        label: local.label(),
        used_by: "provider",
        base_url: Some(local.base_url()),
        models: Some(models),
        provider: None,
    }
}

/// Asks this computer alone: no proxy between, and no redirect to elsewhere.
fn here() -> Result<Client, String> {
    Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(LIMIT)
        .build()
        .map_err(|e| format!("This computer could not be looked at: {e}"))
}

async fn json_of(request: reqwest::RequestBuilder) -> Option<Value> {
    let response = request.send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    serde_json::from_str(&response.text().await.ok()?).ok()
}

/// Whether a model only turns text into numbers, by its name: it cannot chat.
fn embeds(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    ["embed", "minilm", "bge-", "/e5-", "-e5-"]
        .iter()
        .any(|word| name.contains(word))
}

/// The models of Ollama's `/api/tags` that can chat, the newest first.
pub fn ollama_models(body: &Value) -> Option<Vec<String>> {
    let mut models: Vec<(&str, &str, u64)> = body["models"]
        .as_array()?
        .iter()
        .filter_map(|m| {
            let name = m["name"].as_str().or(m["model"].as_str())?;
            let family = m["details"]["family"].as_str().unwrap_or_default();
            (!name.is_empty() && !embeds(name) && !family.contains("bert")).then(|| {
                (
                    name,
                    m["modified_at"].as_str().unwrap_or_default(),
                    m["size"].as_u64().unwrap_or(0),
                )
            })
        })
        .collect();
    models.sort_by_key(|(_, changed, size)| Reverse((*changed, *size)));
    Some(
        models
            .into_iter()
            .map(|(name, ..)| name.to_owned())
            .collect(),
    )
}

/// Ollama at `root`, those of its models that use tools first.
pub async fn ollama_at(http: &Client, root: &str) -> Option<FoundHere> {
    let tags = json_of(http.get(format!("{root}/api/tags"))).await?;
    let models = ollama_models(&tags)?;
    let asks: Vec<_> = models
        .iter()
        .take(LOOKED_AT)
        .map(|name| {
            let body = serde_json::json!({"model": name}).to_string();
            let request = http
                .post(format!("{root}/api/show"))
                .header(reqwest::header::CONTENT_TYPE, "application/json")
                .body(body);
            tauri::async_runtime::spawn(async move {
                json_of(request)
                    .await
                    .and_then(|said| ask::ollama_show(&said)?.tools)
            })
        })
        .collect();
    let mut tools = Vec::new();
    for ask in asks {
        tools.push(ask.await.ok().flatten() == Some(true));
    }
    let mut ranked: Vec<(bool, String)> = models
        .into_iter()
        .enumerate()
        .map(|(at, name)| (tools.get(at) == Some(&true), name))
        .collect();
    // Stable: the newest stays first among equals.
    ranked.sort_by_key(|(uses_tools, _)| !uses_tools);
    Some(served(
        Local::Ollama,
        ranked.into_iter().map(|(_, name)| name).collect(),
    ))
}

/// LM Studio at `root`, with its models that can chat.
pub async fn lm_studio_at(http: &Client, root: &str) -> Option<FoundHere> {
    let list = json_of(http.get(format!("{root}/v1/models"))).await?;
    let models = list["data"]
        .as_array()?
        .iter()
        .filter_map(|m| m["id"].as_str())
        .filter(|id| !id.is_empty() && !embeds(id))
        .map(str::to_owned)
        .collect();
    Some(served(Local::LmStudio, models))
}

/// The programs that are installed, the coding agents by `has`.
fn installed(has: impl Fn(Agent) -> bool, codex: bool) -> Vec<FoundHere> {
    let mut out: Vec<FoundHere> = Agent::ALL
        .into_iter()
        .filter(|agent| has(*agent))
        .map(|agent| FoundHere {
            id: agent.id(),
            label: agent.label(),
            used_by: "agent",
            provider: Some(agent.provider_name()),
            ..FoundHere::default()
        })
        .collect();
    if codex {
        out.push(FoundHere {
            id: "codex",
            label: "Codex",
            used_by: "chatgpt",
            ..FoundHere::default()
        });
    }
    out
}

fn is_file(path: &Path) -> bool {
    path.is_file()
}

/// Every AI found on this computer.
#[tauri::command]
pub async fn chat_found_here(state: State<'_, ChatState>) -> Result<Vec<FoundHere>, String> {
    let http = here()?;
    let at = |local: Local| format!("http://127.0.0.1:{}", local.port());
    let ollama = {
        let (http, root) = (http.clone(), at(Local::Ollama));
        tauri::async_runtime::spawn(async move { ollama_at(&http, &root).await })
    };
    let studio = {
        let root = at(Local::LmStudio);
        tauri::async_runtime::spawn(async move { lm_studio_at(&http, &root).await })
    };
    let prefs = saved(&state);
    let programs = blocking(move || {
        let names: &[&str] = if cfg!(windows) {
            &["codex.exe", "codex.cmd"]
        } else {
            &["codex"]
        };
        let codex = find(names, &[], &Places::from_env(), &is_file).is_some();
        Ok(installed(
            |agent| resolve_with_command(agent, &prefs.of(agent).command).is_some(),
            codex,
        ))
    })
    .await?;
    let mut out: Vec<FoundHere> = [ollama.await, studio.await]
        .into_iter()
        .filter_map(|found| found.ok().flatten())
        .collect();
    out.extend(programs);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn programs_are_listed_as_the_window_reads_them() {
        let found = installed(|agent| agent == Agent::ClaudeCode, true);
        assert_eq!(
            serde_json::to_value(&found).unwrap(),
            serde_json::json!([
                {"id": "claude-code", "label": "Claude Code", "use": "agent", "provider": "Claude Code (CLI)"},
                {"id": "codex", "label": "Codex", "use": "chatgpt"}
            ])
        );
        let server = serde_json::to_value(served(Local::Ollama, vec![])).unwrap();
        assert_eq!(
            server,
            serde_json::json!({"id": "ollama", "label": "Ollama", "use": "provider",
                "baseUrl": "http://localhost:11434/v1", "models": []})
        );
    }
}
