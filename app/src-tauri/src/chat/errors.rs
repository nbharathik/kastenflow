//! What kind of failure a refused or unanswered request was, from its status
//! and what the provider said, so the message can offer the way on (ask again,
//! choose another model, open Settings). The words for the person are made in
//! `told`.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::odd_answer::{is_page, one_line, page_title};
use super::retry::status_passes;

mod told;
#[cfg(test)]
mod told_tests;

pub use told::{
    Told, comes_back, http_error, outside_a_chat, told_http, told_unreachable, unreachable,
};

/// What kind of failure ended an answer.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FailKind {
    /// The person stopped it. A stopped turn ends as a done today; the
    /// window's side of the contract names the kind all the same.
    #[allow(dead_code)]
    Cancelled,
    /// The provider could not be reached, or did not answer in time.
    Connection,
    /// This computer has no way out to the internet.
    Offline,
    /// A program on this computer (Ollama, LM Studio) does not answer.
    NotRunning,
    /// The model is not there, or this key or plan cannot use it.
    ModelUnavailable,
    /// The key, token or plan was refused.
    Permission,
    /// Too many requests, or a usage limit.
    RateLimited,
    /// The credit or the plan's allowance is used up: asking again now does not help.
    Credit,
    /// The chat no longer fits the model's context window.
    TooLong,
    /// The model declined to go on.
    Refused,
    #[default]
    Other,
}

/// The `error` object's fields of a body, lower case: code, type and message.
fn error_words(body: &str) -> String {
    let parsed: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let error = if parsed["error"].is_object() {
        &parsed["error"]
    } else {
        &parsed
    };
    let field = |key: &str| error[key].as_str().unwrap_or_default();
    let text = if error.is_object() {
        format!(
            "{} {} {} {}",
            field("code"),
            field("type"),
            field("param"),
            field("message")
        )
    } else {
        body.chars().take(400).collect()
    };
    text.to_lowercase()
}

/// What a provider's own error code says about the failure.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Meaning {
    pub kind: FailKind,
    /// Asking again after a wait can help.
    pub passes: bool,
}

/// Credit, a quota or a plan's allowance is used up: it comes back when it is
/// paid for, or with the day or the month, not with the next try.
const SPENT: [&str; 11] = [
    "insufficient_quota",
    "usage_limit_reached",
    "usage_not_included",
    "quota_exceeded",
    "billing_hard_limit_reached",
    "billing_not_active",
    "billing_error",
    "insufficient_credits",
    "insufficient_balance",
    "credit_balance_too_low",
    "subscription_sharing_usage_limit_exceeded",
];
/// The same, for providers that only say it in words.
const SPENT_WORDS: [&str; 6] = [
    "exceeded your current quota",
    "usage limit",
    "credit balance is too low",
    "insufficient credits",
    "insufficient balance",
    "requires more credits",
];
/// Too many requests at once: a short wait helps.
const SLOW_DOWN: [&str; 5] = [
    "rate_limit_exceeded",
    "rate_limit_error",
    "rate_limited",
    "too_many_requests",
    "requests_limit_exceeded",
];
/// The provider is busy or failing for the moment.
const BUSY: [&str; 9] = [
    "overloaded_error",
    "overloaded",
    "server_error",
    "service_unavailable",
    "internal_server_error",
    "api_error",
    "bad_gateway",
    "gateway_timeout",
    "request_timeout",
];
/// The key, token or plan was refused.
const DENIED: [&str; 6] = [
    "invalid_api_key",
    "authentication_error",
    "permission_error",
    "invalid_authentication",
    "insufficient_permissions",
    "subscription_sharing_user_not_eligible",
];

/// What `code` (an error's `code` or `type`) means, if it is one that is known.
pub fn meaning(code: &str) -> Option<Meaning> {
    let code = code.trim().to_lowercase();
    let is = |names: &[&str]| names.contains(&code.as_str());
    let (kind, passes) = if is(&SPENT) {
        (FailKind::Credit, false)
    } else if is(&SLOW_DOWN) {
        (FailKind::RateLimited, true)
    } else if is(&BUSY) {
        (FailKind::Connection, true)
    } else if is(&DENIED) {
        (FailKind::Permission, false)
    } else if code == "context_length_exceeded" {
        (FailKind::TooLong, false)
    } else {
        return None;
    };
    Some(Meaning { kind, passes })
}

/// The `code` and `type` of an error body.
pub(super) fn codes(body: &str) -> [String; 2] {
    let parsed: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let error = if parsed["error"].is_object() {
        &parsed["error"]
    } else {
        &parsed
    };
    let field = |key: &str| error[key].as_str().unwrap_or_default().to_owned();
    [field("code"), field("type")]
}

/// Whether the body says credit, a quota or a plan's allowance is used up.
fn spent(body: &str) -> bool {
    let named = codes(body)
        .iter()
        .filter_map(|c| meaning(c))
        .any(|m| m.kind == FailKind::Credit);
    let said = error_words(body);
    named || SPENT_WORDS.iter().any(|w| said.contains(w))
}

/// Whether a local server says the model needs more memory than there is. It
/// answers so with a 500, but the next try finds no more memory either.
fn out_of_memory(body: &str) -> bool {
    error_words(body).contains("requires more system memory")
}

/// Whether asking again can help after a refusal: the status is one that
/// passes, and the body does not say that a limit is used up.
pub fn passes(status: u16, body: &str) -> bool {
    status_passes(status) && !spent(body) && !out_of_memory(body)
}

/// What an error inside a stream means, as a refusal's status and body say
/// it: the kind of failure, and whether asking again can help.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StreamError {
    pub kind: FailKind,
    pub passes: bool,
    /// The provider's code, cleaned for the connection report.
    pub code: String,
}

impl StreamError {
    /// From an error event's `code`, `type` and `message`.
    pub fn of(code: &str, kind_type: &str, message: &str) -> StreamError {
        let named = if code.trim().is_empty() {
            kind_type
        } else {
            code
        };
        let code = super::diagnostics::tidy(named);
        match meaning(code.as_str()).or_else(|| meaning(kind_type)) {
            Some(m) => StreamError {
                kind: m.kind,
                passes: m.passes,
                code,
            },
            None => StreamError {
                // A code may be a status; else the words say it, as for a
                // stream that says the chat is too long.
                kind: classify(code.parse().unwrap_or(200), message),
                passes: false,
                code,
            },
        }
    }
}

/// What kind of failure a refused request was, from its status and body.
pub fn classify(status: u16, body: &str) -> FailKind {
    let said = error_words(body);
    let has = |words: &[&str]| words.iter().any(|w| said.contains(w));
    if status == 413
        || has(&[
            "context_length_exceeded",
            "context length",
            "context window",
            "prompt is too long",
            "input is too long",
            "maximum context",
            "too many tokens",
            "request_too_large",
        ])
    {
        return FailKind::TooLong;
    }
    if status == 402 || spent(body) {
        return FailKind::Credit;
    }
    if status == 404
        || out_of_memory(body)
        || has(&["model_not_found", "model not found", "unknown model"])
        || (said.contains("model") && has(&["does not exist", "not exist", "no access"]))
    {
        return FailKind::ModelUnavailable;
    }
    // The provider's own code says more than the status does, but a request
    // refused as wrong is no busy server, whatever type the error has (Ollama
    // calls every error an `api_error`).
    let wrong = (400..500).contains(&status);
    if let Some(found) = codes(body)
        .iter()
        .filter_map(|c| meaning(c))
        .find(|m| !(wrong && m.kind == FailKind::Connection))
    {
        return found.kind;
    }
    match status {
        401 | 403 => FailKind::Permission,
        429 => FailKind::RateLimited,
        // Not made for this, which no wait changes.
        501 | 505 => FailKind::Other,
        408 | 409 | 425 | 500..=599 => FailKind::Connection,
        _ => FailKind::Other,
    }
}

/// The most of a provider's own words that is shown.
const SAID: usize = 600;

/// The provider's own words in an error's body, if it has any: never the
/// code of a web page, whose title says as much.
pub(super) fn said(body: &str) -> String {
    let parsed: Option<Value> = serde_json::from_str(body).ok();
    let words = parsed.as_ref().and_then(|v| {
        [
            v.pointer("/error/message"),
            v.get("message"),
            v.get("detail"),
            v.get("error"),
        ]
        .into_iter()
        .flatten()
        .find_map(Value::as_str)
        .map(str::to_owned)
    });
    let words = words.unwrap_or_else(|| match is_page(body) {
        true => page_title(body).unwrap_or_default(),
        false => one_line(body, 300),
    });
    match words.char_indices().nth(SAID) {
        Some((at, _)) => format!("{}…", words[..at].trim()),
        None => words.trim().trim_end_matches('.').to_owned(),
    }
}

/// An error and its causes, which say what actually went wrong.
pub(crate) fn chain(err: &dyn std::error::Error) -> String {
    let mut text = err.to_string();
    let mut source = err.source();
    while let Some(cause) = source {
        let words = cause.to_string();
        if !text.contains(&words) {
            text.push_str(": ");
            text.push_str(&words);
        }
        source = cause.source();
    }
    text
}
