//! What an agent's output means, in one shape for both agents: the parsers
//! (`claude`, `opencode`) turn each line into these, and the turn (`drive`)
//! turns these into the chat's events.

use crate::chat::model::Used;
use serde_json::Value;

use crate::chat::errors::FailKind;

/// Why a run failed, as far as the CLI's own words say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Problem {
    /// The CLI is not signed in, or its login was refused.
    SignIn,
    /// The plan's allowance or the credit is used up.
    Credit,
    /// Too many requests at once.
    Limit,
    /// The service behind it is busy.
    Busy,
    /// The conversation no longer fits the model.
    TooLong,
    Other,
}

impl Problem {
    pub fn kind(self) -> FailKind {
        match self {
            Problem::SignIn => FailKind::Permission,
            Problem::Credit => FailKind::Credit,
            Problem::Limit => FailKind::RateLimited,
            Problem::Busy => FailKind::Connection,
            Problem::TooLong => FailKind::TooLong,
            Problem::Other => FailKind::Other,
        }
    }

    /// Plain words for it, of the program called `label`.
    pub fn plain(self, label: &str) -> String {
        match self {
            Problem::SignIn => format!("{label} is not signed in, or its sign-in was refused."),
            Problem::Credit => format!(
                "The usage limit or credit of your {label} account is used up. Wait until it comes back, or choose another model."
            ),
            Problem::Limit => {
                format!("{label} is making too many requests right now. Try again in a moment.")
            }
            Problem::Busy => {
                format!("The service behind {label} is busy. Try again in a moment.")
            }
            Problem::TooLong => {
                "This chat is longer than the model can read. Start a new chat.".to_owned()
            }
            Problem::Other => {
                format!("{label} stopped with an error. Send the message again to go on.")
            }
        }
    }
}

/// Reads a failure's kind from the CLI's words (`text`) and its own error
/// category when it names one (Claude Code's `authentication_failed`,
/// `rate_limit`, ...).
pub fn classify(category: Option<&str>, text: &str) -> Problem {
    let category = category.unwrap_or_default().to_ascii_lowercase();
    let words = text.to_ascii_lowercase();
    if [
        "authentication_failed",
        "oauth_org_not_allowed",
        "account_on_hold",
    ]
    .contains(&category.as_str())
    {
        return Problem::SignIn;
    }
    if category == "billing_error" {
        return Problem::Credit;
    }
    if category == "overloaded" {
        return Problem::Busy;
    }
    const SIGN_IN: [&str; 9] = [
        "/login",
        "not logged in",
        "invalid api key",
        "authentication",
        "unauthorized",
        "not authenticated",
        "no credentials",
        "credentials not found",
        "sign in",
    ];
    const TOO_LONG: [&str; 5] = [
        "prompt is too long",
        "input is too long",
        "context window",
        "context length",
        "context_length_exceeded",
    ];
    const LIMIT: [&str; 4] = ["rate limit", "rate_limit", "too many requests", "slow down"];
    // Claude Code names a used-up plan by the same category as too many requests.
    const CREDIT: [&str; 9] = [
        "usage limit",
        "usage_limit",
        "limit reached",
        "limit will reset",
        "hit your limit",
        "quota",
        "credit balance",
        "insufficient credits",
        "out of extra usage",
    ];
    let has = |list: &[&str]| list.iter().any(|w| words.contains(w));
    if has(&SIGN_IN) {
        Problem::SignIn
    } else if has(&TOO_LONG) {
        Problem::TooLong
    } else if has(&CREDIT) && !words.contains("rate limit") {
        Problem::Credit
    } else if category == "rate_limit" || has(&LIMIT) {
        Problem::Limit
    } else if words.contains("overloaded") {
        Problem::Busy
    } else {
        Problem::Other
    }
}

/// Whether the CLI's own words can be shown as they are: one short sentence,
/// with no code, status or address in it.
pub fn readable(text: &str) -> bool {
    let low = text.to_ascii_lowercase();
    text.chars().count() <= 160
        && text.starts_with(|c: char| c.is_uppercase() || c.is_ascii_digit())
        && !text.contains(['\n', '{', '}', '<', '|', '_', '`'])
        && ![
            "http",
            "error:",
            "api error",
            "exit code",
            "::",
            "exception",
            ".js",
            ".rs",
        ]
        .iter()
        .any(|w| low.contains(w))
}

/// The CLI asks whether it may use a tool.
#[derive(Debug, Clone, PartialEq)]
pub struct Ask {
    /// The id to answer with.
    pub request_id: String,
    pub tool: String,
    pub input: Value,
    /// The CLI's own one-line title for the request, when it gave one.
    pub title: Option<String>,
}

/// How a run ended, by the CLI's own account.
#[derive(Debug, Clone, PartialEq)]
pub struct Finish {
    pub ok: bool,
    /// The CLI's closing words (the answer, or the reason it failed).
    pub text: String,
    pub problem: Problem,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Item {
    /// The CLI's id for the conversation, to resume it with.
    Session(String),
    /// A piece of the answer.
    Text(String),
    /// A tool call began.
    Tool {
        id: String,
        name: String,
        input: Value,
    },
    /// A tool call ended; `text` is what it gave back.
    ToolDone {
        id: String,
        ok: bool,
        text: String,
    },
    Ask(Ask),
    /// The CLI withdrew a question (its request id).
    AskWithdrawn(String),
    Notice {
        text: String,
        code: Option<String>,
    },
    /// Tokens the CLI says it took.
    Used(Used),
    Finished(Finish),
}

/// The text of a tool result's `content`: a string, or blocks with `text`.
pub fn content_text(content: &Value) -> String {
    match content {
        Value::String(text) => text.clone(),
        Value::Array(blocks) => blocks
            .iter()
            .filter_map(|b| b["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}
