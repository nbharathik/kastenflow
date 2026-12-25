//! A failure as the person is told it: one or two plain sentences with what
//! happened and the one thing that helps, and apart from them the technical
//! text (the status, the provider's own words, the causes, the address), which
//! the window shows folded. A key never gets into either.

use jiff::tz::TimeZone;
use jiff::{Timestamp, Zoned};
use reqwest::Url;
use serde_json::Value;

use super::{FailKind, chain, classify, codes, error_words, out_of_memory, said};
use crate::chat::odd_answer::is_page;

/// A failure in words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Told {
    /// Plain words for the person.
    pub message: String,
    /// The technical text behind them.
    pub detail: Option<String>,
    pub kind: FailKind,
}

/// What an offline chat says of the question, which only a chat has.
const KEPT: &str = "The question is kept: ask again when you are back.";
/// The hosts of the providers' own APIs: never a mistyped address.
const OFFICIAL: [&str; 2] = ["api.openai.com", "api.anthropic.com"];

impl Told {
    pub fn new(kind: FailKind, message: impl Into<String>, detail: impl AsRef<str>) -> Told {
        let detail = scrub(detail.as_ref().trim());
        Told {
            message: message.into(),
            detail: (!detail.is_empty()).then_some(detail),
            kind,
        }
    }

    /// The words of a failure of this kind, with `detail` behind them: for an
    /// error inside an answer, which has no status.
    pub fn of(kind: FailKind, provider: &str, model: Option<&str>, detail: &str) -> Told {
        Told::new(kind, plain(kind, provider, model), detail)
    }

    /// The same with one more line of technical text.
    pub fn and(mut self, line: &str) -> Told {
        let line = scrub(line.trim());
        if !line.is_empty() {
            self.detail = Some(match self.detail {
                Some(detail) => format!("{detail}\n{line}"),
                None => line,
            });
        }
        self
    }

    /// The same with the address that was asked, without any key in it.
    pub fn asked_at(self, url: &str) -> Told {
        self.and(&address(url))
    }

    /// The same without `secrets`, should the server have sent one back.
    pub fn hiding(mut self, secrets: &[&str]) -> Told {
        for secret in secrets.iter().filter(|s| s.len() >= 6) {
            self.detail = self.detail.map(|d| d.replace(secret, "…"));
        }
        self
    }
}

/// `message` for where no question was asked (a test in Settings, a list of
/// models), so none is said to be kept.
pub fn outside_a_chat(message: &str) -> String {
    message.replace(KEPT, "Try again when you are back.")
}

/// What is said of a failure of this kind when nothing more is known.
fn plain(kind: FailKind, provider: &str, model: Option<&str>) -> String {
    match kind {
        FailKind::Offline => format!("You seem to be offline. {KEPT}"),
        FailKind::NotRunning => {
            format!("{provider} is not running on this computer. Start it, then try again.")
        }
        FailKind::Permission => format!(
            "The key for {provider} was not accepted. Check it in Settings, or paste a new one."
        ),
        FailKind::ModelUnavailable => {
            let named = model
                .map(|m| format!("the model “{m}”"))
                .unwrap_or_else(|| "this model".to_owned());
            format!(
                "{provider} does not have {named}, or your key may not use it. Choose another model."
            )
        }
        FailKind::Credit => format!(
            "Your credit with {provider} is used up. Add credit on their website, or choose another model."
        ),
        FailKind::RateLimited => {
            format!("{provider} is getting too many requests right now. Try again in a moment.")
        }
        FailKind::TooLong => {
            "This chat is longer than the model can read. Start a new chat, or choose a model that reads more."
                .to_owned()
        }
        FailKind::Connection => format!("{provider} is busy. Try again in a moment."),
        FailKind::Refused => format!("{provider} declined to answer this. Ask in another way."),
        FailKind::Cancelled | FailKind::Other => format!(
            "{provider} could not take this request. Try again, or choose another model."
        ),
    }
}

/// Whether a refusal is about where the person is.
fn region(said: &str) -> bool {
    ["unsupported_country", "country", "region", "territory"]
        .iter()
        .any(|w| said.contains(w))
}

/// Whether the body says a plan's allowance is used up, which comes back by
/// itself, and not credit, which has to be bought.
fn allowance(body: &str) -> bool {
    let codes = codes(body);
    [
        "usage_limit_reached",
        "usage_not_included",
        "subscription_sharing_usage_limit_exceeded",
    ]
    .iter()
    .any(|c| codes.iter().any(|have| have.eq_ignore_ascii_case(c)))
        || error_words(body).contains("usage limit")
}

/// " It comes back at 14:30.", when the body says when.
pub fn comes_back(body: &str) -> String {
    comes_back_at(body, Timestamp::now(), &TimeZone::system()).unwrap_or_default()
}

pub(super) fn comes_back_at(body: &str, now: Timestamp, zone: &TimeZone) -> Option<String> {
    let parsed: Value = serde_json::from_str(body).ok()?;
    let field = |key: &str| {
        let value = parsed["error"].get(key).or_else(|| parsed.get(key))?;
        value.as_i64().or_else(|| value.as_f64().map(|n| n as i64))
    };
    let at = field("resets_at")
        .or_else(|| field("resets_in_seconds").and_then(|s| now.as_second().checked_add(s)))?;
    if at <= now.as_second() {
        return None;
    }
    let at: Zoned = Timestamp::from_second(at).ok()?.to_zoned(zone.clone());
    let today = at.date() == now.to_zoned(zone.clone()).date();
    let form = if today {
        "at %H:%M"
    } else {
        "on %-d %B at %H:%M"
    };
    Some(format!(" It comes back {}.", at.strftime(form)))
}

/// A refused request, told: `model` is the one that was asked, if any was.
pub fn told_http(provider: &str, model: Option<&str>, status: u16, body: &str) -> Told {
    let kind = classify(status, body);
    let words = error_words(body);
    let page = is_page(body);
    let message = match kind {
        FailKind::Permission if page => format!(
            "The request to {provider} was turned away on its way. Check that no sign-in page, proxy or VPN is in between, then try again."
        ),
        FailKind::Permission if region(&words) => {
            format!("{provider} cannot be used from where you are. Choose another provider.")
        }
        FailKind::Permission
            if status == 403
                && ["permission", "not allowed", "scope"]
                    .iter()
                    .any(|w| words.contains(w)) =>
        {
            format!(
                "Your key for {provider} may not be used for this. Choose another model, or use another key."
            )
        }
        FailKind::ModelUnavailable if out_of_memory(body) => {
            "This model needs more memory than this computer has free. Choose a smaller model."
                .to_owned()
        }
        FailKind::ModelUnavailable if page || !words.contains("model") => {
            let model = model.map(|m| format!(" “{m}”")).unwrap_or_default();
            format!(
                "Nothing answers at the address of {provider}, or it does not have the model{model}. Check the address in Settings, or choose another model."
            )
        }
        FailKind::Credit if allowance(body) => format!(
            "Your allowance with {provider} is used up for now.{} You can choose another model.",
            comes_back(body)
        ),
        FailKind::Connection if matches!(status, 408 | 504) => {
            format!("{provider} did not answer in time. Try again in a moment.")
        }
        _ => plain(kind, provider, model),
    };
    Told::new(kind, message, technical(status, body))
}

/// The status, the provider's code and its own words.
fn technical(status: u16, body: &str) -> String {
    let said = said(body);
    // A page is often called by its status ("502 Bad Gateway"), which is said already.
    let said = said
        .strip_prefix(&status.to_string())
        .unwrap_or(&said)
        .trim();
    let code = codes(body)
        .into_iter()
        .find(|c| !c.is_empty() && !said.contains(c.as_str()))
        .map(|c| format!(" ({})", crate::chat::diagnostics::tidy(&c)))
        .unwrap_or_default();
    match said {
        "" => format!("HTTP {status}{code}"),
        said => format!("HTTP {status}: {said}{code}"),
    }
}

/// A request that got no answer, told.
pub fn told_unreachable(provider: &str, url: &str, err: &dyn std::error::Error) -> Told {
    told_unreached(provider, url, &chain(err))
}

/// The same from the causes in words: a computer that is offline, a local
/// server not started, a certificate, a slow server, a name that does not
/// resolve.
pub(super) fn told_unreached(provider: &str, url: &str, why: &str) -> Told {
    let why = without_url(why);
    let low = why.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| low.contains(w));
    let parsed = Url::parse(url).ok();
    let local = parsed.as_ref().is_some_and(crate::chat::address::loopback);
    let official = parsed
        .as_ref()
        .and_then(Url::host_str)
        .is_some_and(|host| OFFICIAL.contains(&host));
    let no_name = has(&[
        "dns",
        "lookup",
        "resolve",
        "no such host",
        "name or service",
    ]);
    let no_way_out = has(&[
        "network is unreachable",
        "network is down",
        "unreachable network",
        "os error 10051",
    ]);
    let (kind, message) = if has(&["timed out", "timeout"]) {
        (
            FailKind::Connection,
            format!("{provider} did not answer in time. Try again in a moment."),
        )
    } else if has(&[
        "certificate",
        "cert_e_",
        "untrusted",
        "tls",
        "ssl",
        "handshake",
        "corrupt message",
    ]) {
        (
            FailKind::Connection,
            format!(
                "A secure connection to {provider} could not be made. Check its address in Settings, and the date and time of this computer."
            ),
        )
    } else if local && has(&["refused", "connect error"]) {
        let name = match parsed.as_ref().and_then(Url::port) {
            Some(11434) => "Ollama",
            Some(1234) => "LM Studio",
            _ => provider,
        };
        (
            FailKind::NotRunning,
            plain(FailKind::NotRunning, name, None),
        )
    } else if !local && (no_way_out || no_name) {
        let message = if official || no_way_out {
            plain(FailKind::Offline, provider, None)
        } else {
            format!(
                "You seem to be offline, or the address of {provider} is wrong. Check your connection, then the address in Settings."
            )
        };
        (FailKind::Offline, message)
    } else if has(&["refused", "no route to host"]) {
        (
            FailKind::Connection,
            format!(
                "Nothing answers at the address of {provider}. Check that it is running, and its address in Settings."
            ),
        )
    } else {
        (
            FailKind::Connection,
            format!("The connection to {provider} was lost. Try again in a moment."),
        )
    };
    Told::new(kind, message, why).asked_at(url)
}

/// The words of the HTTP client without the address they name, which has the
/// words of a host in it, and whatever was put behind them.
fn without_url(why: &str) -> String {
    let mut out = why.to_owned();
    while let Some(from) = out.find(" for url (") {
        let to = out[from..].find(')').map_or(out.len(), |at| from + at + 1);
        out.replace_range(from..to, "");
    }
    out
}

/// `url` without a user name, password, query or fragment.
fn address(url: &str) -> String {
    let Ok(mut parsed) = Url::parse(url) else {
        return String::new();
    };
    let _ = parsed.set_username("");
    let _ = parsed.set_password(None);
    parsed.set_query(None);
    parsed.set_fragment(None);
    parsed.to_string()
}

/// `text` without what looks like a key: a server may say back what it was
/// sent, or name an address with a key in it.
pub(super) fn scrub(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut bearer = false;
    for piece in text.split_inclusive(char::is_whitespace) {
        let word = piece.trim_end();
        let space = &piece[word.len()..];
        if let Some(at) = web_address(word) {
            let end = word
                .trim_end_matches(['.', ',', ')', ']', '"', '\'', ';'])
                .len();
            let clean = address(&word[at..end.max(at)]);
            out.push_str(&word[..at]);
            out.push_str(if clean.is_empty() { "…" } else { &clean });
            out.push_str(&word[end.max(at)..]);
        } else if bearer && word.len() >= 6 {
            out.push('…');
        } else {
            out.push_str(&without_keys(word));
        }
        out.push_str(space);
        if !word.is_empty() {
            bearer = word.to_ascii_lowercase().ends_with("bearer");
        }
    }
    out
}

/// Where a web address begins in `word`.
fn web_address(word: &str) -> Option<usize> {
    word.find("https://").or_else(|| word.find("http://"))
}

/// `word` with each key of a known shape (`sk-…`, `AIza…`, `gsk_…`, a signed
/// token) cut to its first letters.
fn without_keys(word: &str) -> String {
    const SHAPES: [&str; 6] = ["sk-", "sk_", "gsk_", "AIza", "xai-", "eyJ"];
    let part = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.');
    let mut out = String::new();
    let mut rest = word;
    while !rest.is_empty() {
        let run = rest.find(|c| !part(c)).unwrap_or(rest.len());
        let (token, after) = rest.split_at(run);
        match SHAPES.iter().find(|s| token.starts_with(**s)) {
            Some(shape) if token.len() >= shape.len() + 6 => {
                out.push_str(shape);
                out.push('…');
            }
            _ => out.push_str(token),
        }
        let other = after.find(part).unwrap_or(after.len());
        out.push_str(&after[..other]);
        rest = &after[other..];
    }
    out
}

/// A refused request as the plain message alone: for lists and searches,
/// which show one line.
pub fn http_error(provider: &str, status: u16, body: &str) -> String {
    outside_a_chat(&told_http(provider, None, status, body).message)
}

/// A request that got no answer, as the plain message alone.
pub fn unreachable(provider: &str, url: &str, err: &dyn std::error::Error) -> String {
    outside_a_chat(&told_unreachable(provider, url, err).message)
}
