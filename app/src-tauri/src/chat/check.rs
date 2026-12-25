//! "Test connection" in Settings: one short request down the same path a
//! chat takes, with the tools a chat sends, the reasoning the plan keeps between
//! steps and the effort the person set, so a test that passes means a chat
//! will work, and one that fails fails where a chat would. For a ChatGPT
//! sign-in the stages before the request are tried too, and the one that
//! failed is named. It says what came back and how long it took, or why it
//! failed in the HTTP layer's own words, with the technical text apart.

use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::chatgpt::{Account, models, words};
use super::diagnostics::Stage;
use super::errors::{FailKind, Told, outside_a_chat};
use super::http::{HttpModel, Kind};
use super::model::{Call, Message, Model};
use super::threads::Profile;
use super::toolbox::{Limits, ToolBox};
use super::toolless;

/// How long a test waits for the whole answer.
const LIMIT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderCheck {
    pub ok: bool,
    /// The model asked.
    pub model: String,
    /// How long the answer took, in milliseconds.
    pub millis: u64,
    /// The start of what the model said.
    pub reply: String,
    /// One sentence for the person: that it works, or why not.
    pub message: String,
    /// The technical text behind a failure (the status, the provider's own
    /// words), shown folded.
    pub detail: Option<String>,
    /// Where it failed, for a test that did: `signIn`, `renewal`,
    /// `modelList`, `request` or `stream`.
    pub stage: Option<Stage>,
    /// How many tries the request took.
    pub attempts: u32,
}

fn millis_since(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}

fn failed(model: &str, started: Instant, stage: Stage, told: Told) -> ProviderCheck {
    ProviderCheck {
        ok: false,
        model: model.to_owned(),
        millis: millis_since(started),
        reply: String::new(),
        message: outside_a_chat(&told.message),
        detail: told.detail,
        stage: Some(stage),
        attempts: 0,
    }
}

/// The stages before the request that a ChatGPT sign-in has: being signed
/// in, renewing the token, listing the models. The first that fails.
async fn before_the_request(
    account: &Account,
    model: &HttpModel,
    name: &str,
    started: Instant,
) -> Option<ProviderCheck> {
    let http = model.client();
    let sign_in = |why: String| Told::new(FailKind::Permission, why, "");
    let status = account.status().await;
    if let Some(why) = status.keychain_error {
        return Some(failed(name, started, Stage::SignIn, sign_in(why)));
    }
    if status.reauth {
        let told = sign_in(super::chatgpt::SIGN_IN_AGAIN.to_owned());
        return Some(failed(name, started, Stage::SignIn, told));
    }
    if !status.signed_in {
        let told = sign_in(super::chatgpt::SIGN_IN_FIRST.to_owned());
        return Some(failed(name, started, Stage::SignIn, told));
    }
    if let Err(denied) = account.token(&http).await {
        return Some(failed(name, started, denied.stage, words::denied(&denied)));
    }
    // The models are listed where the requests go (api.openai.com/v1).
    let listed = format!("{}/models", model.url().trim_end_matches("/responses"));
    match models::list(account, &http, &listed).await {
        Ok(_) => None,
        Err(why) => {
            let told = why.and("While listing the models");
            Some(failed(name, started, Stage::ModelList, told))
        }
    }
}

/// Asks `model` (named `name`) for one word, with a tool, and reports how it
/// went.
pub async fn check(model: &HttpModel, name: &str) -> ProviderCheck {
    let started = Instant::now();
    if model.kind() == Kind::ChatGpt
        && let Some(account) = model.account()
        && let Some(stopped) = before_the_request(account, model, name, started).await
    {
        return stopped;
    }
    let messages = [Message::User("Reply with the one word OK.".to_owned())];
    // The very tools a chat sends: a list too long, or a schema the service
    // does not take, fails here and not at the first question.
    model.try_tools_again();
    let caps = super::capabilities::of(model);
    let profile = Profile::of(&caps);
    let limits = Limits {
        count: profile.most_tools,
        window: profile.window,
    };
    let tools = ToolBox::new(kasten_mcp::tools::specs(), limits, false).sent();
    let call = Call {
        system: "You are answering a connection test. Reply with one word.",
        messages: &messages,
        tools: &tools,
    };
    let bare = Call { tools: &[], ..call };
    let cancel = AtomicBool::new(false);
    let ask = async {
        match model.reply(&call, &|_| {}, &cancel).await {
            // It answers, only without tools: as a chat would, asked again so.
            Err(_) if !model.takes_tools() => model.reply(&bare, &|_| {}, &cancel).await,
            answer => answer,
        }
    };
    let answer = tokio::time::timeout(LIMIT, ask).await;
    let millis = millis_since(started);
    let outcome = model.last_outcome();
    let attempts = outcome.as_ref().map_or(1, |o| o.attempts);
    let (ok, reply, message, detail, stage) = match answer {
        Err(_) => (
            false,
            String::new(),
            format!(
                "“{name}” did not answer within a minute. It may still be loading: try again in a moment."
            ),
            None,
            Some(Stage::Stream),
        ),
        Ok(Err(failure)) => (
            false,
            String::new(),
            outside_a_chat(&failure.message),
            failure.detail,
            Some(outcome.map_or(Stage::Request, |o| o.stage)),
        ),
        Ok(Ok(reply)) => {
            let text: String = reply.text.trim().chars().take(80).collect();
            let seconds = millis as f64 / 1000.0;
            let tries = if attempts > 1 {
                format!(" (after {attempts} tries)")
            } else {
                String::new()
            };
            (
                true,
                text,
                if model.takes_tools() {
                    format!("{name} answered in {seconds:.1} s{tries}")
                } else {
                    format!(
                        "{name} answered in {seconds:.1} s{tries}. {}",
                        toolless::NOTICE
                    )
                },
                None,
                None,
            )
        }
    };
    ProviderCheck {
        ok,
        model: name.to_owned(),
        millis,
        reply,
        message,
        detail,
        stage,
        attempts,
    }
}
