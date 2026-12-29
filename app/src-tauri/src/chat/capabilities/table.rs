//! The table: for a route and a model's name, what the model takes. Rules
//! are tried in order and match by the start of the name (ignoring case), so
//! a more specific name comes before a general one. A model no rule names is
//! offered nothing, so a request to it is built as it always was.
//!
//! Where each entry comes from:
//! - Claude models: Anthropic's documentation of thinking and sampling. The
//!   newest families think by themselves and refuse a thinking budget and any
//!   temperature, so they take a longest answer and an effort (the Claude 5
//!   ones start at one, see `claude_effort`; 4.7 and 4.8 think only when one is
//!   chosen); the 4.6 and 4.5 families take a budget. No Claude model takes a temperature on the API version in use.
//! - OpenAI's own API: reasoning models (the o-series and gpt-5) take a
//!   reasoning effort and no temperature; the others a temperature. Which
//!   efforts differs by model: a model whose own list is not confirmed is
//!   offered low, medium and high, which each of them takes.
//! - Any other OpenAI-compatible server: a temperature and a longest answer.
//! - The ChatGPT plan: never a temperature and never a longest answer (the
//!   route refuses both). A reasoning effort is offered for the reasoning
//!   families as something to try on first use: nothing documents the route's
//!   tolerance for it, so a refusal is handled when it happens.

use super::{Budget, CAPABILITIES_VERSION, Effort, ModelCapabilities, Range, Route};
use crate::chat::http::Kind;
use crate::chat::openai;

/// Which routes a rule is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Applies {
    Anthropic,
    OpenAiOfficial,
    OpenAiCompatible,
    ChatGpt,
}

impl Applies {
    pub fn of(route: Route) -> Applies {
        match route {
            Route::AnthropicMessages => Applies::Anthropic,
            Route::ChatCompletions { official: true } => Applies::OpenAiOfficial,
            Route::ChatCompletions { official: false } => Applies::OpenAiCompatible,
            Route::ChatGptResponses => Applies::ChatGpt,
        }
    }

    /// A route a rule of this kind applies to.
    #[cfg(test)]
    pub fn route(self) -> Route {
        match self {
            Applies::Anthropic => Route::AnthropicMessages,
            Applies::OpenAiOfficial => Route::ChatCompletions { official: true },
            Applies::OpenAiCompatible => Route::ChatCompletions { official: false },
            Applies::ChatGpt => Route::ChatGptResponses,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Rule {
    pub applies: Applies,
    /// The start of the model's name, in lower case.
    pub prefix: &'static str,
    pub family: &'static str,
    pub verified: bool,
    pub efforts: &'static [Effort],
    pub thinking: Option<Budget>,
    pub temperature: Option<Range<f64>>,
    pub max_output: Option<Range<u32>>,
    /// Claude 5 models: they think adaptively, and this is the effort each
    /// request starts at (the family's own default, written out, since a
    /// request that names none gets the model's, which differs by model).
    pub claude_effort: Option<&'static str>,
}

const THREE: &[Effort] = &[Effort::Low, Effort::Medium, Effort::High];
const FROM_MEDIUM: &[Effort] = &[Effort::Medium, Effort::High, Effort::Xhigh];
const TO_XHIGH: &[Effort] = &[Effort::Low, Effort::Medium, Effort::High, Effort::Xhigh];
const TO_MAX: &[Effort] = &[
    Effort::Low,
    Effort::Medium,
    Effort::High,
    Effort::Xhigh,
    Effort::Max,
];
const FOUR: &[Effort] = &[Effort::Minimal, Effort::Low, Effort::Medium, Effort::High];
/// A budget needs `max_tokens` above it, which the request makes room for.
const THINKS: Option<Budget> = Some(Budget {
    min: 1024,
    max: 31_999,
    default: 8_000,
});
const UP_TO_TWO: Option<Range<f64>> = Some(Range { min: 0.0, max: 2.0 });
const UP_TO_ONE: Option<Range<f64>> = Some(Range { min: 0.0, max: 1.0 });

const fn up_to(max: u32) -> Option<Range<u32>> {
    Some(Range { min: 256, max })
}

/// A rule that offers nothing, to build the others from.
const NOTHING: Rule = Rule {
    applies: Applies::Anthropic,
    prefix: "",
    family: "",
    verified: true,
    efforts: &[],
    thinking: None,
    temperature: None,
    max_output: None,
    claude_effort: None,
};

/// Claude models that think by themselves: no budget, no temperature.
const fn claude_adaptive(prefix: &'static str, family: &'static str) -> Rule {
    Rule {
        prefix,
        family,
        efforts: TO_MAX,
        max_output: up_to(128_000),
        ..NOTHING
    }
}

/// The Claude 5 models: adaptive thinking at `effort`, and an answer length
/// of 64,000 tokens unless the person sets another.
const fn claude_5(prefix: &'static str, family: &'static str, effort: &'static str) -> Rule {
    Rule {
        claude_effort: Some(effort),
        ..claude_adaptive(prefix, family)
    }
}

// One rule to a line, so the table reads as a table.
#[rustfmt::skip]
pub const RULES: &[Rule] = &[
    // The ChatGPT plan: an effort to try on first use, nothing else.
    Rule { applies: Applies::ChatGpt, prefix: "gpt-6", family: "gpt-6", verified: false, efforts: THREE, ..NOTHING },
    Rule { applies: Applies::ChatGpt, prefix: "gpt-5", family: "gpt-5", verified: false, efforts: THREE, ..NOTHING },
    Rule { applies: Applies::ChatGpt, prefix: "o4", family: "o-series", verified: false, efforts: THREE, ..NOTHING },
    Rule { applies: Applies::ChatGpt, prefix: "o3", family: "o-series", verified: false, efforts: THREE, ..NOTHING },
    Rule { applies: Applies::ChatGpt, prefix: "o1", family: "o-series", verified: false, efforts: THREE, ..NOTHING },
    // OpenAI's own API.
    Rule { applies: Applies::OpenAiOfficial, prefix: "o1-mini", family: "o1-mini", max_output: up_to(65_536), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "o1-preview", family: "o1-preview", max_output: up_to(32_768), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-5-chat", family: "gpt-5-chat", verified: false, temperature: UP_TO_ONE, max_output: up_to(16_384), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-6.3-astra", family: "gpt-6", efforts: TO_MAX, max_output: up_to(128_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-6", family: "gpt-6", verified: false, efforts: THREE, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-5.5", family: "gpt-5", efforts: TO_XHIGH, max_output: up_to(128_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-5.4-pro", family: "gpt-5", efforts: FROM_MEDIUM, max_output: up_to(128_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-5.1", family: "gpt-5", efforts: THREE, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-5.", family: "gpt-5", verified: false, efforts: THREE, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-5", family: "gpt-5", efforts: FOUR, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "o4", family: "o-series", efforts: THREE, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "o3", family: "o-series", efforts: THREE, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "o1", family: "o-series", efforts: THREE, max_output: up_to(100_000), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-4.1", family: "gpt-4.1", temperature: UP_TO_TWO, max_output: up_to(32_768), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-4o", family: "gpt-4o", temperature: UP_TO_TWO, max_output: up_to(16_384), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-4-turbo", family: "gpt-4-turbo", temperature: UP_TO_TWO, max_output: up_to(4_096), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-4", family: "gpt-4", temperature: UP_TO_TWO, max_output: up_to(8_192), ..NOTHING },
    Rule { applies: Applies::OpenAiOfficial, prefix: "gpt-3.5", family: "gpt-3.5", temperature: UP_TO_TWO, max_output: up_to(4_096), ..NOTHING },
    // A local server, or any other that speaks the same API.
    Rule { applies: Applies::OpenAiCompatible, prefix: "", family: "openai-compatible", temperature: UP_TO_TWO, max_output: up_to(131_072), ..NOTHING },
    // Claude models that think by themselves.
    claude_5("claude-fable-5", "claude-fable-5", "high"),
    claude_5("claude-mythos-5", "claude-mythos-5", "high"),
    claude_5("claude-opus-5-6", "claude-opus-5", "medium"),
    claude_5("claude-opus-5-5", "claude-opus-5", "medium"),
    claude_5("claude-opus-5", "claude-opus-5", "high"),
    claude_5("claude-sonnet-5-6", "claude-sonnet-5", "medium"),
    claude_5("claude-sonnet-5", "claude-sonnet-5", "high"),
    claude_5("claude-haiku-5", "claude-haiku-5", "medium"),
    claude_adaptive("claude-opus-4-8", "claude-opus-4.8"),
    claude_adaptive("claude-opus-4-7", "claude-opus-4.7"),
    // Claude models that take a thinking budget. No temperature: the API
    // version in use turns one down on every Claude model.
    Rule { prefix: "claude-opus-4-6", family: "claude-opus-4.6", thinking: THINKS, max_output: up_to(128_000), ..NOTHING },
    Rule { prefix: "claude-sonnet-4-6", family: "claude-sonnet-4.6", thinking: THINKS, max_output: up_to(128_000), ..NOTHING },
    Rule { prefix: "claude-opus-4-5", family: "claude-opus-4.5", thinking: THINKS, max_output: up_to(32_000), ..NOTHING },
    Rule { prefix: "claude-sonnet-4-5", family: "claude-sonnet-4.5", thinking: THINKS, max_output: up_to(32_000), ..NOTHING },
    Rule { prefix: "claude-haiku-4-5", family: "claude-haiku-4.5", thinking: THINKS, max_output: up_to(32_000), ..NOTHING },
];

/// What `model` takes on `route`. A model no rule names takes nothing.
pub fn lookup(route: Route, model: &str) -> ModelCapabilities {
    let model = model.trim();
    let lower = model.to_ascii_lowercase();
    let kind = Applies::of(route);
    let found = RULES
        .iter()
        .find(|r| r.applies == kind && lower.starts_with(r.prefix));
    let (family, verified, rule) = match found {
        Some(rule) => (rule.family, rule.verified, Some(rule)),
        None => ("unknown", false, None),
    };
    let (vision, vision_known) = super::window::vision(route, family);
    ModelCapabilities {
        vision,
        vision_known,
        context_window: super::window::context_window(route, family),
        window_known: super::window::known(route, family),
        context_range: super::local::context_range(route, None),
        tools: None,
        version: CAPABILITIES_VERSION,
        route,
        model: model.to_owned(),
        family: family.to_owned(),
        verified,
        reasoning_effort: rule
            .filter(|r| !r.efforts.is_empty())
            .map(|r| r.efforts.to_vec()),
        thinking: rule.and_then(|r| r.thinking),
        temperature: rule.and_then(|r| r.temperature),
        max_output: rule.and_then(|r| r.max_output),
        claude_effort: rule.and_then(|r| r.claude_effort),
        effort_refused: false,
    }
}

/// The route of a provider's requests: its kind, and for OpenAI-compatible
/// ones whether the address is OpenAI's own.
pub fn route_of(kind: Kind, url: &str) -> Route {
    match kind {
        Kind::Anthropic => Route::AnthropicMessages,
        Kind::OpenAi => Route::ChatCompletions {
            official: openai::is_official(url),
        },
        Kind::ChatGpt => Route::ChatGptResponses,
    }
}
