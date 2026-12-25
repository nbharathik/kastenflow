//! Ollama's own chat. Its OpenAI-compatible address cannot be told how much
//! the model may read, and then a long chat loses its start without a word;
//! `/api/chat` takes the size (`num_ctx`) with each request. The answer is
//! one JSON object to a line.

use std::collections::HashMap;

use kasten_core::{Instant, ulid_at};
use serde_json::{Value, json};

use crate::chat::capabilities::Applied;
use crate::chat::errors::StreamError;
use crate::chat::model::{Call, Image, Message, Reply, Stop, ToolCall, Used, tool_schema};
use crate::chat::parts;
use crate::chat::sse::SseEvent;

/// The request, for a model that is to read `num_ctx` tokens.
pub fn body(
    model: &str,
    num_ctx: u32,
    max_tokens: u32,
    call: &Call<'_>,
    applied: &Applied,
) -> Value {
    let longest = applied.max_output.unwrap_or(max_tokens);
    let mut options = json!({"num_ctx": num_ctx, "num_predict": longest});
    if let Some(temperature) = applied.temperature {
        options["temperature"] = json!(temperature);
    }
    let mut body = json!({
        "model": model,
        "messages": messages(call.system, call.messages),
        "stream": true,
        "options": options,
    });
    if !call.tools.is_empty() {
        let tools: Vec<Value> = call
            .tools
            .iter()
            .map(|t| {
                json!({"type": "function", "function": {
                    "name": t.name, "description": t.description, "parameters": tool_schema(t)
                }})
            })
            .collect();
        body["tools"] = json!(tools);
    }
    body
}

fn user(text: &str, images: &[Image]) -> Value {
    let (content, pictures) = parts::ollama(text, images);
    let mut message = json!({"role": "user", "content": content});
    if !pictures.is_empty() {
        message["images"] = json!(pictures);
    }
    message
}

/// The arguments as the object Ollama takes; broken ones go back empty, as
/// the tool's error told the model what was wrong with them.
fn arguments(call: &ToolCall) -> Value {
    call.input()
        .ok()
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}))
}

/// The thread as `messages`, the system prompt first.
pub fn messages(system: &str, thread: &[Message]) -> Vec<Value> {
    let mut out = Vec::new();
    if !system.is_empty() {
        out.push(json!({"role": "system", "content": system}));
    }
    // Pictures a tool drew go to the model once, with the latest results.
    let latest = thread
        .iter()
        .rposition(|m| matches!(m, Message::Results(_)));
    // A result names its tool here, not its call.
    let mut names: HashMap<&str, &str> = HashMap::new();
    for (at, message) in thread.iter().enumerate() {
        match message {
            Message::User(text) => out.push(user(text, &[])),
            Message::UserImages { text, images } => out.push(user(text, images)),
            Message::Assistant(reply) => {
                let mut message = json!({"role": "assistant", "content": reply.text});
                if !reply.calls.is_empty() {
                    let calls: Vec<Value> = reply
                        .calls
                        .iter()
                        .map(|c| json!({"function": {"name": c.name, "arguments": arguments(c)}}))
                        .collect();
                    message["tool_calls"] = json!(calls);
                    names.extend(reply.calls.iter().map(|c| (&*c.id, &*c.name)));
                }
                out.push(message);
            }
            Message::Results(results) => {
                for result in results {
                    let content = if result.is_error {
                        format!("Error: {}", result.content)
                    } else {
                        result.content.clone()
                    };
                    let mut message = json!({"role": "tool", "content": content});
                    if let Some(name) = names.get(&*result.id) {
                        message["tool_name"] = json!(name);
                    }
                    out.push(message);
                }
                let drawn: Vec<_> = results.iter().flat_map(|r| r.images.clone()).collect();
                if latest == Some(at) && !drawn.is_empty() {
                    out.push(user(
                        "The pictures the tools above drew, in the order of the calls.",
                        &drawn,
                    ));
                }
            }
        }
    }
    out
}

/// An answer being streamed.
#[derive(Debug, Default)]
pub struct Stream {
    text: String,
    calls: Vec<ToolCall>,
    /// Why it ended, once it said that it did.
    done: Option<String>,
    used: Option<Used>,
    error: Option<StreamError>,
}

impl Stream {
    /// Reads one line; returns the text it adds, if any.
    pub fn event(&mut self, event: &SseEvent) -> Result<Option<String>, String> {
        let Ok(line) = serde_json::from_str::<Value>(event.data.trim()) else {
            return Ok(None);
        };
        if let Some(error) = line.get("error").filter(|e| !e.is_null()) {
            let words = error
                .as_str()
                .or(error["message"].as_str())
                .unwrap_or("the stream failed");
            self.error = Some(StreamError::of("", "", words));
            return Err(words.to_owned());
        }
        // What the model thinks (`thinking`) is not part of its answer.
        let message = &line["message"];
        for call in message["tool_calls"].as_array().into_iter().flatten() {
            self.call(call);
        }
        if line["done"].as_bool() == Some(true) {
            self.done = Some(line["done_reason"].as_str().unwrap_or("stop").to_owned());
            let count = |key: &str| line[key].as_u64();
            let (read, written) = (count("prompt_eval_count"), count("eval_count"));
            if read.is_some() || written.is_some() {
                self.used = Some(Used {
                    input: read.unwrap_or(0),
                    output: written.unwrap_or(0),
                    cached: 0,
                    requests: 1,
                });
            }
        }
        let piece = message["content"].as_str().unwrap_or_default().to_owned();
        self.text.push_str(&piece);
        Ok(Some(piece).filter(|p| !p.is_empty()))
    }

    /// A tool call, which always comes whole.
    fn call(&mut self, call: &Value) {
        let function = &call["function"];
        let Some(name) = function["name"].as_str().filter(|n| !n.is_empty()) else {
            return;
        };
        let id = match call["id"].as_str().filter(|id| !id.is_empty()) {
            Some(id) => id.to_owned(),
            None => format!("call_{}", ulid_at(Instant::now().millis).to_lowercase()),
        };
        let arguments = match &function["arguments"] {
            Value::Null => "{}".to_owned(),
            Value::String(text) => text.clone(),
            whole => whole.to_string(),
        };
        self.calls.push(ToolCall {
            id,
            name: name.to_owned(),
            arguments,
        });
    }

    /// What the line that ended the stream with an error meant.
    pub fn error(&self) -> Option<StreamError> {
        self.error.clone()
    }

    /// Whether a tool call came whole.
    pub fn call_done(&self) -> bool {
        !self.calls.is_empty()
    }

    /// Whether the server said the answer is complete.
    pub fn ended(&self) -> bool {
        self.done.is_some()
    }

    /// The same: an Ollama that stops without its last line broke off.
    pub fn complete(&self) -> bool {
        self.ended()
    }

    /// The tokens the request took, which its last line says.
    pub fn used(&self) -> Option<Used> {
        self.used
    }

    /// The answer so far; cut short (`cancelled`), without its tool calls.
    pub fn reply(self, cancelled: bool) -> Reply {
        let stop = match self.done.as_deref() {
            _ if cancelled => Stop::Cancelled,
            Some("length") => Stop::Length,
            _ if !self.calls.is_empty() => Stop::Tools,
            _ => Stop::End,
        };
        Reply {
            text: self.text,
            calls: if cancelled { Vec::new() } else { self.calls },
            stop,
            blocks: None,
            items: None,
        }
    }
}

/// The most one line may hold; see sse.rs.
const MAX_LINE: usize = 4 << 20;

/// Lines of JSON from chunks that may split anywhere, each given as an event
/// without a type, so the loop that reads an answer is the same for all.
#[derive(Debug, Default)]
pub struct Lines {
    line: Vec<u8>,
    overflowed: bool,
}

impl Lines {
    /// Reads a chunk; returns the lines it completes.
    pub fn push(&mut self, bytes: &[u8]) -> Vec<SseEvent> {
        let mut out = Vec::new();
        for piece in bytes.split_inclusive(|b| *b == b'\n') {
            if self.overflowed {
                break;
            }
            self.line.extend_from_slice(piece);
            if self.line.len() > MAX_LINE {
                self.overflowed = true;
                self.line = Vec::new();
            } else if piece.ends_with(b"\n") {
                out.extend(self.finish());
            }
        }
        out
    }

    /// Whether a line came that is too big to read.
    pub fn overflowed(&self) -> bool {
        self.overflowed
    }

    /// The stream ended: a last line without its line end still counts.
    pub fn finish(&mut self) -> Vec<SseEvent> {
        let line = std::mem::take(&mut self.line);
        let data = String::from_utf8_lossy(&line).trim().to_owned();
        if data.is_empty() {
            return Vec::new();
        }
        vec![SseEvent {
            event: String::new(),
            data,
        }]
    }
}
