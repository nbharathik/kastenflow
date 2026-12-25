//! Running a step's tool calls: one at a time, except calls that only read
//! (`readOnlyHint`), which run together up to four at once with their results
//! given back in the model's order. `update_plan` is the chat's own tool and
//! never reaches the vault. Every call gets a result, run or not, so the
//! thread stays whole.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use kasten_core::agent::Via;
use kasten_mcp::presence;
use kasten_mcp::tools::{Called, Writes, call_full, told_arguments, unwrapped};
use kasten_mcp::unattended::{self, call_unattended};
use serde_json::{Value, json};
use tokio::task::JoinHandle;

use super::{Turn, changes_info};
use crate::chat::budget::{LoopGuard, Meter, Pause};
use crate::chat::model::{Image, Message, ToolCall, ToolOutput};
use crate::chat::plan::{self, PlanItem};
use crate::chat::summary::{Described, describe};
use crate::chat::{EventKind, ToolResultInfo, ToolUse, veil};

/// A tool result longer than this is cut, so one read cannot fill the
/// model's context.
const RESULT_LIMIT: usize = 50_000;

/// How often a running tool is told the person has stopped the turn.
const STOP_LOOK: Duration = Duration::from_millis(100);

/// The most calls that run at once.
pub const MAX_PARALLEL: usize = 4;

/// How a call went, how to tell the person, and the pictures it drew.
type Ran = (Result<Value, String>, Described, Vec<Image>);

/// The most thumbnails shown for one call, and the most base64 text in each: a bigger picture
/// is still given to the model, only its thumbnail is left out.
const MOST_THUMBNAILS: usize = 3;
const THUMBNAIL_BYTES: usize = 600_000;

fn not_run(call: &ToolCall, why: &str) -> ToolOutput {
    ToolOutput {
        id: call.id.clone(),
        content: format!("Not run: {why}"),
        is_error: true,
        images: Vec::new(),
    }
}

/// The pictures a call drew, as the model reads them.
fn pictures_of(called: &Called) -> Vec<Image> {
    called
        .pictures()
        .into_iter()
        .enumerate()
        .map(|(n, (mime, data))| Image {
            id: String::new(),
            name: format!("picture {}", n + 1),
            mime,
            data,
        })
        .collect()
}

/// Thumbnails for the tool's step: `data:` URLs of the pictures small enough to send the window.
fn thumbnails(images: &[Image]) -> Option<Vec<String>> {
    let urls: Vec<String> = images
        .iter()
        .filter(|i| i.data.len() <= THUMBNAIL_BYTES)
        .take(MOST_THUMBNAILS)
        .map(|i| format!("data:{};base64,{}", i.mime, i.data))
        .collect();
    (!urls.is_empty()).then_some(urls)
}

/// A result as the model reads it: compact JSON, cut if it is huge.
fn content(value: &Value, window: usize) -> String {
    let text = value.to_string();
    // One result fills at most about a fifth of a small window.
    let limit = RESULT_LIMIT.min(window.saturating_mul(4) / 5).max(1_000);
    match text.char_indices().nth(limit) {
        Some((at, _)) => format!(
            "{}\n[Cut: the result had {} characters. Ask for less, such as with a smaller limit.]",
            &text[..at],
            text.chars().count()
        ),
        None => text,
    }
}

/// The tool behind a `use_tool`, so the person sees, and the loop guard counts,
/// what is really called. A call that names none is left for the tool to refuse.
fn real(call: &ToolCall) -> ToolCall {
    if call.name != "use_tool" {
        return call.clone();
    }
    match call.input().map(unwrapped) {
        Ok(Ok((name, arguments))) => ToolCall {
            name,
            arguments: Value::Object(arguments).to_string(),
            ..call.clone()
        },
        _ => call.clone(),
    }
}

/// What a call whose arguments are not JSON comes to. As Anthropic suggests:
/// the input back, so the model can mend it.
fn invalid(call: &ToolCall) -> Ran {
    (
        Err(json!({"INVALID_JSON": call.arguments}).to_string()),
        Described {
            ok: false,
            summary: format!(
                "Could not run {}: its arguments were not valid JSON",
                call.name
            ),
            paths: vec![],
            staged: false,
        },
        Vec::new(),
    )
}

impl Turn<'_> {
    /// Whether the call only reads, so it may run beside others.
    fn reads(&self, call: &ToolCall) -> bool {
        call.name != plan::TOOL
            && self
                .tools
                .get(&call.name)
                .is_some_and(|tool| tool.read_only)
    }

    /// Runs `calls` in order, reads together. Each gets a result. The pause
    /// is the budget that ran out, if one did: the calls after it did not run.
    /// `messages` is the thread so far. It is saved with the results after each
    /// call that may write, so a chat the app closes on never does one twice.
    pub(super) async fn run_calls(
        &self,
        messages: &[Message],
        calls: &[ToolCall],
        meter: &mut Meter,
        watch: &mut LoopGuard,
        plan: &mut Vec<PlanItem>,
    ) -> (Vec<ToolOutput>, Option<Pause>) {
        let calls: Vec<ToolCall> = calls.iter().map(real).collect();
        let mut outputs = Vec::with_capacity(calls.len());
        let mut pause = None;
        let mut at = 0;
        while at < calls.len() {
            let call = &calls[at];
            if call.name == plan::TOOL {
                let output = self.plan_call(call, plan);
                watch.saw(call, &output);
                outputs.push(output);
                at += 1;
                continue;
            }
            // Looked up in this chat's own tools, never only in what was sent:
            // a chat that looks runs nothing that writes, whatever is called.
            if self.tools.get(&call.name).is_none() {
                let output = ToolOutput {
                    id: call.id.clone(),
                    content: if self.unattended {
                        unattended::refusal(&call.name)
                    } else {
                        self.tools.refusal(&call.name)
                    },
                    is_error: true,
                    images: Vec::new(),
                };
                watch.saw(call, &output);
                outputs.push(output);
                at += 1;
                continue;
            }
            if self.stopped() {
                outputs.push(not_run(call, "the user stopped this turn"));
                at += 1;
                continue;
            }
            if let Err(limit) = meter.call() {
                outputs.push(not_run(
                    call,
                    "this turn paused at its limit; call again if it is still needed",
                ));
                pause.get_or_insert(limit);
                at += 1;
                continue;
            }
            // The calls after this one that only read run beside it.
            let mut end = at + 1;
            if self.reads(call) {
                let room = (meter.calls_left() as usize).min(MAX_PARALLEL);
                while end < calls.len() && end - at < room && self.reads(&calls[end]) {
                    end += 1;
                }
            }
            let group = &calls[at..end];
            for _ in group {
                meter.took_call();
            }
            let results = self.run_group(group).await;
            for (call, output) in group.iter().zip(results) {
                watch.saw(call, &output);
                outputs.push(output);
            }
            // The last call's result is saved with the whole step.
            if !self.reads(call) && end < calls.len() {
                let mut so_far = messages.to_vec();
                so_far.push(Message::Results(outputs.clone()));
                self.checkpoint(&so_far, plan);
            }
            at = end;
        }
        (outputs, pause)
    }

    /// The chat's own `update_plan`: replaces the plan and tells the window.
    fn plan_call(&self, call: &ToolCall, plan: &mut Vec<PlanItem>) -> ToolOutput {
        let made = call
            .input()
            .map_err(|_| "update_plan's arguments were not valid JSON".to_owned())
            .and_then(|input| plan::update(plan, &input));
        match made {
            Ok(next) => {
                *plan = next;
                self.emit(EventKind::Plan, |e| e.plan = Some(plan.clone()));
                ToolOutput {
                    id: call.id.clone(),
                    content: plan::answer(plan),
                    is_error: false,
                    images: Vec::new(),
                }
            }
            Err(why) => ToolOutput {
                id: call.id.clone(),
                content: why,
                is_error: true,
                images: Vec::new(),
            },
        }
    }

    /// Starts the tool on a thread of its own.
    fn start(&self, call: &ToolCall, input: Value, stop: &Arc<AtomicBool>) -> JoinHandle<Ran> {
        let kasten = Arc::clone(self.kasten);
        let session = self.session.clone();
        let name = call.name.clone();
        let staging = self.changes.map(Arc::clone);
        let withdrawn = Arc::clone(stop);
        let unattended = self.unattended;
        tokio::task::spawn_blocking(move || {
            presence::here(&kasten, &session, Via::App);
            presence::begins(&kasten, &session, &name, &input);
            let called = match &staging {
                Some(set) if unattended => {
                    call_unattended(&kasten, &session, set.as_ref(), &name, input.clone())
                }
                // Without a set to hold its writes, a run nobody watches does nothing.
                None if unattended => Err("This run has nowhere to keep its changes".to_owned()),
                staging => {
                    let writes = match staging {
                        Some(set) => Writes::Staged(set.as_ref()),
                        None => Writes::Direct,
                    };
                    call_full(
                        &kasten,
                        &session,
                        writes,
                        Some(withdrawn.as_ref()),
                        &name,
                        input.clone(),
                    )
                }
            };
            let images = called.as_ref().map(pictures_of).unwrap_or_default();
            let result = called.map(|called| called.value);
            if let Ok(answer) = &result {
                presence::has_read(&kasten, &session, &name, answer);
            }
            let described = describe(&kasten, &name, &input, &result);
            (result, described, images)
        })
    }

    /// Waits for a tool, telling it when the person stops the turn.
    async fn wait(&self, running: &mut JoinHandle<Ran>, stop: &AtomicBool, call: &ToolCall) -> Ran {
        let ran = loop {
            match tokio::time::timeout(STOP_LOOK, &mut *running).await {
                Ok(done) => break done,
                Err(_) => {
                    if self.stopped() {
                        stop.store(true, Ordering::SeqCst);
                    }
                }
            }
        };
        ran.unwrap_or_else(|err| {
            let why = format!("The tool stopped: {err}");
            let summary = format!("Could not run {}: {why}", call.name);
            let described = Described {
                ok: false,
                summary,
                paths: vec![],
                staged: false,
            };
            (Err(why), described, Vec::new())
        })
    }

    /// Runs a group of calls together and reports each, in order.
    async fn run_group(&self, group: &[ToolCall]) -> Vec<ToolOutput> {
        // The person reads names where the model wrote stand-ins for hidden pages.
        let now = veil::look(self.kasten).await.ok();
        let named = |text: String| match &now {
            Some(now) => veil::shown(now, &text),
            None => text,
        };
        for call in group {
            let shown = call
                .input()
                .unwrap_or_else(|_| Value::String(call.arguments.clone()));
            self.emit(EventKind::Tool, |e| {
                e.tool = Some(ToolUse {
                    id: call.id.clone(),
                    name: call.name.clone(),
                    input: match &now {
                        Some(now) => veil::shown_in(now, shown),
                        None => shown,
                    },
                })
            });
        }
        // The tools run on threads of their own and cannot see the turn's stop flag, so a copy
        // is set from here while they run: a slide that has not been started drawing is then not.
        let stop = Arc::new(AtomicBool::new(self.stopped()));
        let mut started = Vec::with_capacity(group.len());
        for call in group {
            started.push(
                call.input()
                    .ok()
                    .map(|input| self.start(call, input, &stop)),
            );
        }
        let mut outputs = Vec::with_capacity(group.len());
        for (call, handle) in group.iter().zip(started) {
            let (result, mut described, images) = match handle {
                Some(mut running) => self.wait(&mut running, &stop, call).await,
                None => invalid(call),
            };
            described.summary = named(described.summary);
            outputs.push(self.report(call, result, described, images));
        }
        outputs
    }

    /// The error, with the arguments the tool takes when the ones given could
    /// not be read and the model was never sent them.
    fn with_arguments(&self, call: &ToolCall, error: String) -> String {
        if self.tools.sent().iter().any(|t| t.name == call.name) {
            return error;
        }
        match told_arguments(&call.name, &error) {
            Some(arguments) => format!("{error}\n{arguments}"),
            None => error,
        }
    }

    /// Tells the person how a call went and builds what the model reads.
    fn report(
        &self,
        call: &ToolCall,
        result: Result<Value, String>,
        described: Described,
        images: Vec<Image>,
    ) -> ToolOutput {
        let staged = described.staged;
        // What it told the model, as far as the model reads it.
        let seen = match &result {
            Ok(value) if self.reads(call) => veil::seen(&content(value, self.window)),
            _ => Vec::new(),
        };
        let pictures = thumbnails(&images);
        self.emit(EventKind::ToolResult, |e| {
            e.result = Some(ToolResultInfo {
                id: call.id.clone(),
                ok: described.ok,
                summary: described.summary,
                paths: described.paths,
                staged,
                seen,
            });
            e.pictures = pictures;
        });
        // The bar above the message box follows what has been staged.
        if staged && let Some(changes) = self.changes {
            let info = changes_info(changes);
            self.emit(EventKind::Changes, |e| e.changes = Some(info));
        }
        match result {
            Ok(value) => ToolOutput {
                id: call.id.clone(),
                content: content(&value, self.window),
                is_error: false,
                images,
            },
            Err(error) => ToolOutput {
                id: call.id.clone(),
                content: self.with_arguments(call, error),
                is_error: true,
                images: Vec::new(),
            },
        }
    }
}
