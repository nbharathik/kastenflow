//! The app's own chat for an automation: a provider of the vault answers in a
//! turn of the chat's kind, with the few tools of a run nobody watches and no
//! thread that is kept. Tokens are counted from the texts before each request is
//! sent, and put right once the provider says what it took.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use kasten_core::Kasten;
use kasten_core::automation::{Answer, Job};
use kasten_mcp::unattended::{INSTRUCTIONS, unattended_specs};
use serde_json::Value;

use super::tally::{Tally, given, tokens_in};
use super::watch::{Bounds, STOPPED};
use super::words::clean;
use super::{no, open_set};
use crate::chat::budget::{ChatBudgets, PauseReason};
use crate::chat::errors::FailKind;
use crate::chat::model::{Call, Failure, Message, Model, Reply};
use crate::chat::plan::PlanItem;
use crate::chat::providers;
use crate::chat::state::ChatState;
use crate::chat::threads::{Profile, Queued};
use crate::chat::toolbox::{self, ToolBox};
use crate::chat::turn::{Ending, Link, Turn};
use crate::chat::{ChatEvent, Events, capabilities, compact};

/// How often the time and Stop are looked at.
const LOOK: Duration = Duration::from_millis(50);
/// How long a step that was told to stop has to end by itself.
const LEAVE: Duration = Duration::from_secs(5);
/// Tool calls for each request to the model.
const CALLS_A_TURN: u32 = 10;
/// Without tools it can neither read a note nor propose a change.
const NO_TOOLS: &str = "This model cannot use tools, so it cannot read your notes. Choose another model for this automation.";

/// Asks the provider the job names, else the first one that is ready.
pub fn ask_provider(
    state: &ChatState,
    kasten: &Arc<Kasten>,
    job: &Job<'_>,
    bounds: &Bounds,
) -> Answer {
    let name = match job.provider.map(str::trim).filter(|p| !p.is_empty()) {
        Some(name) => name.to_owned(),
        None => match ready(state, kasten).into_iter().next() {
            Some(name) => name,
            None => return no("The chat has no provider yet. Add one in Settings, AI providers."),
        },
    };
    let model = tauri::async_runtime::block_on(async {
        let model = state
            .model(kasten, &name, job.model.unwrap_or_default())
            .await?;
        let refused = state.chatgpt().effort_refused(model.model_name());
        capabilities::apply(model, None, refused)
    });
    match model {
        Ok(model) => {
            let profile = Profile::of(&capabilities::of(&model));
            ask(
                &model,
                (profile.window, profile.window_exact),
                kasten,
                job,
                bounds,
            )
        }
        Err(why) => no(clean(&why)),
    }
}

/// The providers that can be asked: with a key where one is needed, at an
/// address the person confirmed.
pub fn ready(state: &ChatState, kasten: &Kasten) -> Vec<String> {
    providers::list(kasten, state.keys().as_ref())
        .into_iter()
        .filter(|p| state.confirmed(&p.config()) && (p.has_key || p.kind == "openai"))
        .map(|p| p.name)
        .collect()
}

/// A model whose requests are counted, and not sent past a limit.
struct Counted<'a, M> {
    model: &'a M,
    bounds: &'a Bounds,
    /// What the tool list adds to each request.
    tools: u64,
    tally: &'a Mutex<Tally>,
}

fn locked(tally: &Mutex<Tally>) -> MutexGuard<'_, Tally> {
    tally.lock().unwrap_or_else(|p| p.into_inner())
}

impl<M: Model> Model for Counted<'_, M> {
    fn takes_tools(&self) -> bool {
        self.model.takes_tools()
    }

    async fn reply(
        &self,
        call: &Call<'_>,
        text: &(dyn Fn(&str) + Sync),
        cancel: &AtomicBool,
    ) -> Result<Reply, Failure> {
        if !self.model.takes_tools() {
            let message = NO_TOOLS.to_owned();
            locked(self.tally).broke = Some(message.clone());
            return Err(Failure {
                message,
                detail: None,
                partial: None,
                kind: FailKind::Other,
            });
        }
        let mut sent = compact::estimate(call.system, call.messages) as u64;
        if !call.tools.is_empty() {
            sent += self.tools;
        }
        {
            let mut tally = locked(self.tally);
            let why = if tally.turns >= self.bounds.turns {
                Some(self.bounds.out_of_turns())
            } else if tally.tokens + sent > self.bounds.tokens {
                Some(self.bounds.out_of_tokens())
            } else {
                None
            };
            if let Some(message) = why {
                tally.broke = Some(message.clone());
                return Err(Failure {
                    message,
                    detail: None,
                    partial: None,
                    kind: FailKind::Other,
                });
            }
            tally.turns += 1;
            tally.tokens += sent;
        }
        let reply = self.model.reply(call, text, cancel).await?;
        let mut tally = locked(self.tally);
        if let Some(used) = self.model.take_used() {
            tally.tokens = (tally.tokens - sent) + used.input.saturating_add(used.output);
        } else {
            let calls: u64 = reply.calls.iter().map(|c| tokens_in(&c.arguments)).sum();
            tally.tokens += tokens_in(&reply.text) + calls;
        }
        Ok(reply)
    }
}

/// Nobody hears the steps of a run.
struct Silent;

impl Events for Silent {
    fn emit(&self, _: ChatEvent) {}
}

/// Keeps no thread, and takes from each step what was read and proposed.
struct Steps<'a>(&'a Mutex<Tally>);

impl Link for Steps<'_> {
    fn checkpoint(&self, messages: &[Message], _: &[PlanItem]) {
        let [.., Message::Assistant(asked), Message::Results(results)] = messages else {
            return;
        };
        let mut tally = locked(self.0);
        for call in asked.calls.iter().filter(|c| given(&c.name)) {
            if let Some(result) = results.iter().find(|r| r.id == call.id && !r.is_error) {
                let args = call.input().unwrap_or(Value::Null);
                tally.called(&call.name, &args, &result.content);
            }
        }
    }

    fn take_queued(&self) -> Vec<Queued> {
        Vec::new()
    }
}

/// Runs the job with `model`, which reads `window` tokens at once, and whether
/// its server cuts what is longer (`exact`). `kasten` is
/// the job's vault; the chat runs its tools on threads that share it.
pub fn ask(
    model: &impl Model,
    (window, exact): (usize, bool),
    kasten: &Arc<Kasten>,
    job: &Job<'_>,
    bounds: &Bounds,
) -> Answer {
    let changes = match open_set(job) {
        Ok(set) => Arc::new(Mutex::new(set)),
        Err(why) => return no(why),
    };
    let tools = ToolBox::just(unattended_specs());
    let tally = Mutex::new(Tally::default());
    let counted = Counted {
        model,
        bounds,
        tools: tools.sent().iter().map(toolbox::weight).sum::<usize>() as u64,
        tally: &tally,
    };
    let link = Steps(&tally);
    let stop = AtomicBool::new(false);
    let turn = Turn {
        kasten,
        session: job.session,
        system: INSTRUCTIONS,
        // Not reached: a model without tools is refused.
        plain_system: INSTRUCTIONS,
        tools: &tools,
        events: &Silent,
        chat: job.changes,
        turn: job.changes,
        cancel: &stop,
        changes: Some(&changes),
        link: &link,
        budgets: ChatBudgets {
            rounds: bounds.turns,
            calls: bounds.turns.saturating_mul(CALLS_A_TURN),
            minutes: job.limits.minutes,
        }
        .clamped(),
        window,
        window_exact: exact,
        unattended: true,
        spent: Duration::ZERO,
    };
    let mut messages = vec![Message::User(job.prompt.to_owned())];
    let mut plan = Vec::new();
    let (ending, ended) = tauri::async_runtime::block_on(async {
        let mut work = Box::pin(turn.run(&counted, &mut messages, &mut plan));
        let began = Instant::now();
        // Why it is ended from here: a request that hangs must not outlast the time limit.
        let why = loop {
            match tokio::time::timeout(LOOK, &mut work).await {
                Ok(ending) => return (Some(ending), None),
                Err(_) if job.cancel.load(Ordering::SeqCst) => break STOPPED.to_owned(),
                Err(_) if began.elapsed() >= bounds.time => break bounds.out_of_time(),
                Err(_) => {}
            }
        };
        stop.store(true, Ordering::SeqCst);
        let ending = tokio::time::timeout(LEAVE, &mut work).await.ok();
        (ending, Some(why))
    });
    let mut tally = std::mem::take(&mut *locked(&tally));
    if let Some(Message::Assistant(last)) = messages.last() {
        tally.said = last.text.clone();
    }
    let problem = ended.or(tally.broke.take()).or_else(|| match ending {
        Some(Ending::Done { stopped: false }) if tally.tokens > bounds.tokens => {
            Some(bounds.out_of_tokens())
        }
        Some(Ending::Done { stopped: false }) => None,
        Some(Ending::Done { stopped: true }) | None => Some(STOPPED.to_owned()),
        Some(Ending::Error { message, .. }) => Some(clean(&message)),
        Some(Ending::Paused { reason, .. }) => Some(paused(reason, bounds)),
    });
    tally.answer(problem)
}

/// Why the chat stopped before it was done. Nobody is there to press Continue.
fn paused(reason: PauseReason, bounds: &Bounds) -> String {
    match reason {
        PauseReason::Rounds => bounds.out_of_turns(),
        PauseReason::Minutes => bounds.out_of_time(),
        PauseReason::Calls => "It was ended because it used its tools too often.".to_owned(),
        PauseReason::Loop => "It was ended because it kept repeating the same step.".to_owned(),
        PauseReason::Length => "It was ended because its answer did not come to an end.".to_owned(),
        PauseReason::Interrupted => STOPPED.to_owned(),
    }
}
