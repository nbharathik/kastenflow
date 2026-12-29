//! What a server of the person's own says of a model, asked in the server's
//! own way: Ollama, LM Studio and vLLM each tell how much a model reads, and
//! the first two whether it uses tools and sees pictures. Only a server on
//! this computer or the local network is ever asked, at the address the
//! requests go to anyway, and briefly: a server that does not say costs a
//! chat two seconds at most.

use std::time::Duration;

use reqwest::{Client, Url};
use serde_json::{Value, json};

use super::facts::{Facts, ModelFacts, Server};
use crate::chat::{address, openai};

/// How long the asking may take in all.
const LIMIT: Duration = Duration::from_secs(2);
/// How long an answer holds.
const HOLDS: Duration = Duration::from_secs(180);
/// How long "it does not say" holds, and the size of a model that is not
/// loaded yet: both change as soon as the person does something about it.
const HOLDS_BRIEFLY: Duration = Duration::from_secs(20);
/// The most a model of Ollama is asked to read when neither the person nor
/// its model file set a size: every token of it takes memory.
pub const OLLAMA_WINDOW: u32 = 32_768;

/// How asking went.
enum Told {
    Facts(ModelFacts),
    /// It answered, in no way known here.
    Nothing,
    /// Nobody listens there.
    Away,
}

/// The addresses of a chat-completions server.
struct Places {
    /// Above the `/v1` the chat is served under.
    root: String,
    /// Where `/chat/completions` and `/models` are.
    base: String,
    port: Option<u16>,
}

/// The origin requests to `url` go to, when it is a server that may be
/// asked: chat completions that are not OpenAI's, on this computer or a
/// private address.
pub fn origin(url: &str) -> Option<String> {
    if openai::is_official(url) {
        return None;
    }
    let parsed = Url::parse(url).ok()?;
    (matches!(parsed.scheme(), "http" | "https") && address::private(&parsed))
        .then(|| parsed.origin().ascii_serialization())
}

fn places(url: &str) -> Option<Places> {
    origin(url)?;
    let base = url.strip_suffix("/chat/completions")?.trim_end_matches('/');
    let root = base.strip_suffix("/v1").unwrap_or(base);
    Some(Places {
        root: root.trim_end_matches('/').to_owned(),
        base: base.to_owned(),
        port: Url::parse(url).ok()?.port(),
    })
}

/// Where Ollama's own chat is, for the chat-completions address `url`.
pub fn ollama_chat(url: &str) -> Option<String> {
    Some(format!("{}/api/chat", places(url)?.root))
}

/// What is known of `model` at `url`: what the server says when it has not
/// just been asked, else what is remembered.
pub async fn known(
    facts: &Facts,
    http: &Client,
    url: &str,
    model: &str,
    key: Option<&str>,
) -> ModelFacts {
    let Some(at) = origin(url) else {
        return ModelFacts::default();
    };
    if !facts.fresh(&at, model) {
        match tokio::time::timeout(LIMIT, tell(http, url, model, key)).await {
            Ok(Told::Facts(said)) => {
                facts.note(&at, model, said);
                let not_loaded = said.server == Some(Server::LmStudio) && said.window == said.most;
                facts.asked(&at, model, if not_loaded { HOLDS_BRIEFLY } else { HOLDS });
            }
            // Another server may have taken the old one's place.
            Ok(Told::Nothing) => {
                facts.note(&at, model, ModelFacts::default());
                facts.asked(&at, model, HOLDS_BRIEFLY);
            }
            Ok(Told::Away) => {}
            Err(_) => facts.asked(&at, model, HOLDS_BRIEFLY),
        }
    }
    facts.of(&at, model)
}

async fn tell(http: &Client, url: &str, model: &str, key: Option<&str>) -> Told {
    let Some(at) = places(url) else {
        return Told::Nothing;
    };
    // The usual ports say who is likely to answer; the others are asked after.
    let order = if at.port == Some(1234) {
        [Server::LmStudio, Server::Ollama, Server::Vllm]
    } else {
        [Server::Ollama, Server::LmStudio, Server::Vllm]
    };
    for server in order {
        match one(http, &at, server, model, key).await {
            Told::Nothing => {}
            told => return told,
        }
    }
    Told::Nothing
}

/// Reads a model out of a server's answer.
type Read = fn(&Value, &str) -> Option<ModelFacts>;

async fn one(http: &Client, at: &Places, server: Server, model: &str, key: Option<&str>) -> Told {
    let get = |url: String| http.get(url);
    let asks: Vec<(reqwest::RequestBuilder, Read)> = match server {
        Server::Ollama => vec![(
            http.post(format!("{}/api/show", at.root))
                .header(reqwest::header::CONTENT_TYPE, "application/json")
                .body(json!({"model": model}).to_string()),
            |body, _| ollama_show(body),
        )],
        // The list, not one model's own page: a model's name may hold a `/`.
        Server::LmStudio => vec![
            (get(format!("{}/api/v0/models", at.root)), lm_studio_v0),
            (get(format!("{}/api/v1/models", at.root)), lm_studio_v1),
        ],
        Server::Vllm => vec![(get(format!("{}/models", at.base)), vllm)],
    };
    for (request, read) in asks {
        let request = match key.map(str::trim).filter(|k| !k.is_empty()) {
            Some(key) => request.bearer_auth(key),
            None => request,
        };
        let response = match request.send().await {
            Ok(response) => response,
            Err(err) if err.is_connect() => return Told::Away,
            Err(_) => continue,
        };
        if !response.status().is_success() {
            continue;
        }
        let body = response.text().await.unwrap_or_default();
        let body: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
        if let Some(facts) = read(&body, model) {
            return Told::Facts(facts);
        }
    }
    Told::Nothing
}

/// A number of tokens, if `value` is one that makes sense.
fn tokens(value: &Value) -> Option<u32> {
    let n = value.as_u64().filter(|n| *n > 0)?;
    Some(u32::try_from(n).unwrap_or(u32::MAX))
}

fn has(list: &Value, word: &str) -> Option<bool> {
    let list = list.as_array()?;
    Some(list.iter().any(|v| v.as_str() == Some(word)))
}

/// Ollama's `/api/show`.
pub fn ollama_show(body: &Value) -> Option<ModelFacts> {
    let info = body["model_info"].as_object();
    let can = &body["capabilities"];
    if info.is_none() && !can.is_array() {
        return None;
    }
    // `<architecture>.context_length`, whatever the architecture is; the
    // model's own before that of a part of it (a picture reader's).
    let own = info
        .and_then(|i| i.get("general.architecture")?.as_str())
        .map(|arch| format!("{arch}.context_length"));
    let most = info.and_then(|i| {
        own.and_then(|key| tokens(i.get(&key)?)).or_else(|| {
            i.iter()
                .find(|(key, _)| key.ends_with(".context_length"))
                .and_then(|(_, v)| tokens(v))
        })
    });
    let set = body["parameters"].as_str().and_then(num_ctx);
    // One that runs in Ollama's cloud takes none of this computer's memory.
    let cloud = body["remote_host"].as_str().is_some_and(|h| !h.is_empty());
    let usual = if cloud {
        most.unwrap_or(OLLAMA_WINDOW)
    } else {
        OLLAMA_WINDOW
    };
    let window = set.unwrap_or(usual).min(most.unwrap_or(u32::MAX));
    Some(ModelFacts {
        tools: has(can, "tools"),
        vision: has(can, "vision"),
        window: Some(window),
        most,
        server: Some(Server::Ollama),
    })
}

/// `num_ctx` in a model file's parameters: a name and a value to a line.
fn num_ctx(parameters: &str) -> Option<u32> {
    parameters.lines().find_map(|line| {
        let mut words = line.split_whitespace();
        (words.next() == Some("num_ctx"))
            .then(|| words.next()?.parse().ok().filter(|n| *n > 0))
            .flatten()
    })
}

/// LM Studio's `/api/v0/models` (or one entry of it). A model not marked for
/// tools is "not known": LM Studio lets any model try them.
pub fn lm_studio_v0(body: &Value, model: &str) -> Option<ModelFacts> {
    let entry = match body["data"].as_array() {
        Some(list) => list.iter().find(|m| m["id"].as_str() == Some(model))?,
        None => body,
    };
    let most = tokens(&entry["max_context_length"])?;
    Some(ModelFacts {
        tools: has(&entry["capabilities"], "tool_use").filter(|yes| *yes),
        vision: entry["type"].as_str().map(|t| t == "vlm"),
        window: tokens(&entry["loaded_context_length"]).or(Some(most)),
        most: Some(most),
        server: Some(Server::LmStudio),
    })
}

/// LM Studio's newer `/api/v1/models`.
pub fn lm_studio_v1(body: &Value, model: &str) -> Option<ModelFacts> {
    let loaded = |m: &Value| {
        m["loaded_instances"]
            .as_array()
            .cloned()
            .unwrap_or_default()
    };
    // A loaded model may go by its instance's own name.
    let named = |m: &&Value| {
        m["key"].as_str() == Some(model)
            || loaded(m).iter().any(|i| i["id"].as_str() == Some(model))
    };
    let entry = body["models"].as_array()?.iter().find(named)?;
    let most = tokens(&entry["max_context_length"])?;
    let instances = loaded(entry);
    let instance = instances
        .iter()
        .find(|i| i["id"].as_str() == Some(model))
        .or_else(|| instances.first());
    let can = &entry["capabilities"];
    Some(ModelFacts {
        tools: can["trained_for_tool_use"].as_bool().filter(|yes| *yes),
        vision: can["vision"].as_bool(),
        window: instance
            .and_then(|i| tokens(&i["config"]["context_length"]))
            .or(Some(most)),
        most: Some(most),
        server: Some(Server::LmStudio),
    })
}

/// vLLM's models list, which alone among these says `max_model_len`.
pub fn vllm(body: &Value, model: &str) -> Option<ModelFacts> {
    let list = body["data"].as_array()?;
    let entry = list.iter().find(|m| m["id"].as_str() == Some(model))?;
    let most = tokens(&entry["max_model_len"])?;
    Some(ModelFacts {
        window: Some(most),
        most: Some(most),
        server: Some(Server::Vllm),
        ..ModelFacts::default()
    })
}
