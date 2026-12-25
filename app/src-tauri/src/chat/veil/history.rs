//! A conversation without what is hidden now, though it was not when it was
//! sent. `forget` takes the text of such pages out of the thread for good
//! (the pages themselves are untouched, and the person's own view of the chat
//! keeps its record); `outgoing` does the same to a copy and cleans the links
//! and names that are left, as every request is made.

use std::collections::{BTreeSet, HashSet};

use kasten_core::veil::{TOLD, Veil};
use serde_json::{Value, json};

use super::chips::{hides_file, hides_page};
use super::leaves::{asks_about, cut_is_about, pruned};
use super::names::{STAND_IN, unnumbered};
use super::parts::{GONE, parts, summary_without, text_without};
use super::{NOT_SENT, leaves};
use crate::chat::model::{Message, Reply, ToolOutput};

/// A result without what is about something hidden, when anything went.
fn result_without(veil: &Veil, result: &ToolOutput) -> Option<String> {
    let text = &result.content;
    if text == GONE {
        return None;
    }
    match serde_json::from_str::<Value>(text) {
        Ok(value) => {
            let mut gone = false;
            let left = pruned(veil, value, &mut gone);
            gone.then(|| left.map_or_else(|| GONE.to_owned(), |v| v.to_string()))
        }
        Err(_) => cut_is_about(veil, text).then(|| GONE.to_owned()),
    }
}

/// Takes out of `messages` what is about something hidden now: attached
/// parts, tool results with their calls, and the thinking of answers that
/// came after them. Whether anything went.
pub(crate) fn forget(veil: &Veil, messages: &mut [Message]) -> bool {
    if veil.is_empty() {
        return false;
    }
    let mut about: HashSet<String> = HashSet::new();
    let mut any = false;
    for message in messages {
        match message {
            Message::User(text) => {
                if let Some(left) = text_without(veil, text).or_else(|| summary_without(veil, text))
                {
                    *text = left;
                    any = true;
                }
            }
            Message::UserImages { text, images } => {
                if let Some(left) = text_without(veil, text) {
                    *text = left;
                    any = true;
                }
                let before = images.len();
                images.retain(|image| !veil.names_hidden(&image.name));
                if images.len() < before {
                    text.push_str(&format!("\n\n(A picture was attached. {NOT_SENT})"));
                    any = true;
                }
            }
            Message::Assistant(reply) => {
                // It may have thought about what has gone.
                if any {
                    (reply.blocks, reply.items) = (None, None);
                }
                for call in &reply.calls {
                    if call.input().is_ok_and(|args| asks_about(veil, &args)) {
                        about.insert(call.id.clone());
                    }
                }
            }
            Message::Results(results) => {
                for result in results {
                    // A tool that refused, or did not run, told nothing.
                    let told = !result.is_error && !result.content.contains(TOLD);
                    let left = if about.contains(&result.id) && told && result.content != GONE {
                        Some(GONE.to_owned())
                    } else {
                        result_without(veil, result)
                    };
                    if let Some(left) = left {
                        result.content = left;
                        result.images.clear();
                        any = true;
                    }
                }
            }
        }
    }
    any
}

/// A call's arguments without what is hidden; `None` when nothing changes.
fn args_clean(veil: &Veil, args: &str) -> Option<String> {
    let clean = match serde_json::from_str::<Value>(args) {
        Ok(value) if leaves::asks_about(veil, &value) => json!({ "hidden": true }),
        Ok(value) => {
            let clean = veil.clean(value.clone());
            if clean == value {
                return None;
            }
            clean
        }
        Err(_) => {
            let clean = veil.clean_text(args, false);
            return (clean != args).then_some(clean);
        }
    };
    Some(clean.to_string())
}

/// Cleans an answer's blocks or items in place. `false` when its thinking
/// names something hidden: thinking goes back as it came or not at all.
fn kept_clean(veil: &Veil, items: &mut [Value]) -> bool {
    items
        .iter_mut()
        .all(|item| match item["type"].as_str().unwrap_or_default() {
            "thinking" | "reasoning" => thinks_clean(veil, item),
            _ => {
                clean_words(veil, item);
                true
            }
        })
}

fn thinks_clean(veil: &Veil, item: &Value) -> bool {
    match item {
        Value::String(text) => veil.clean_text(text, false) == *text,
        Value::Array(items) => items.iter().all(|item| thinks_clean(veil, item)),
        Value::Object(map) => map
            .iter()
            .filter(|(key, _)| !["signature", "encrypted_content", "id"].contains(&key.as_str()))
            .all(|(_, value)| thinks_clean(veil, value)),
        _ => true,
    }
}

fn clean_words(veil: &Veil, item: &mut Value) {
    match item {
        Value::Array(items) => items.iter_mut().for_each(|item| clean_words(veil, item)),
        Value::Object(map) => {
            for (key, value) in map.iter_mut() {
                match (key.as_str(), &*value) {
                    ("text", Value::String(text)) => {
                        *value = Value::String(veil.clean_text(text, false));
                    }
                    ("arguments", Value::String(args)) => {
                        if let Some(clean) = args_clean(veil, args) {
                            *value = Value::String(clean);
                        }
                    }
                    ("input", _) => {
                        if let Some(clean) = args_clean(veil, &value.to_string()) {
                            *value = serde_json::from_str(&clean).unwrap_or(json!({}));
                        }
                    }
                    ("content", _) => clean_words(veil, value),
                    _ => {}
                }
            }
        }
        _ => {}
    }
}

fn reply_clean(veil: &Veil, reply: &mut Reply) {
    reply.text = veil.clean_text(&reply.text, false);
    for call in &mut reply.calls {
        if let Some(clean) = args_clean(veil, &call.arguments) {
            call.arguments = clean;
        }
    }
    for kept in [&mut reply.blocks, &mut reply.items] {
        if kept.as_mut().is_some_and(|items| !kept_clean(veil, items)) {
            *kept = None;
        }
    }
}

fn result_clean(veil: &Veil, text: &str) -> String {
    if let Ok(value) = serde_json::from_str::<Value>(text) {
        let clean = veil.clean(value.clone());
        return if clean == value {
            text.to_owned()
        } else {
            clean.to_string()
        };
    }
    veil.clean_text(text, true)
}

/// `messages` as they may leave this computer.
pub(crate) fn outgoing(veil: &Veil, messages: &[Message]) -> Vec<Message> {
    let mut out = messages.to_vec();
    if veil.is_empty() {
        return out;
    }
    forget(veil, &mut out);
    for message in &mut out {
        match message {
            Message::User(text) => *text = veil.clean_text(text, false),
            Message::UserImages { text, images } => {
                *text = veil.clean_text(text, false);
                for image in images {
                    image.name = veil.clean_text(&image.name, true);
                }
            }
            Message::Assistant(reply) => reply_clean(veil, reply),
            Message::Results(results) => {
                for result in results {
                    result.content = result_clean(veil, &result.content);
                }
            }
        }
    }
    out
}

/// A thread read from its file: "hidden page 3" is a number of the run that
/// wrote it, so it names no page any more. Thinking cannot be changed, so an
/// answer that thought with such a number goes back without it.
pub(crate) fn stale_numbers(messages: &mut [Message]) {
    for message in messages {
        match message {
            Message::User(text) | Message::UserImages { text, .. } => *text = unnumbered(text),
            Message::Assistant(reply) => {
                reply.text = unnumbered(&reply.text);
                for call in &mut reply.calls {
                    call.arguments = unnumbered(&call.arguments);
                }
                for kept in [&mut reply.blocks, &mut reply.items] {
                    let stale = |items: &Vec<Value>| {
                        Value::from(items.clone()).to_string().contains(STAND_IN)
                    };
                    if kept.as_ref().is_some_and(stale) {
                        *kept = None;
                    }
                }
            }
            Message::Results(results) => {
                for result in results {
                    result.content = unnumbered(&result.content);
                }
            }
        }
    }
}

/// Adds to `into` what `message` was read from that is hidden now.
pub(crate) fn hidden_in(veil: &Veil, message: &Message, into: &mut BTreeSet<String>) {
    let Some(text) = message.user_text() else {
        return;
    };
    for part in parts(text) {
        into.extend(
            part.sources()
                .into_iter()
                .filter(|path| hides_file(veil, path)),
        );
    }
}

/// Adds to `into` what the window's copy of a chat (`screen`) was grounded in
/// or its tools touched that is hidden now, by path. The question that is
/// being sent (`said`) is left out: it has not been told to anyone yet.
pub(crate) fn touched(veil: &Veil, screen: &Value, said: &[Message], into: &mut BTreeSet<String>) {
    let mut messages = screen["messages"].as_array().cloned().unwrap_or_default();
    let asked = messages.iter().rposition(|m| m["role"] == "user");
    if let Some(at) = asked
        && let Some(words) = messages[at]["text"].as_str()
        && said
            .iter()
            .filter_map(Message::user_text)
            .any(|text| text.ends_with(words))
    {
        messages.truncate(at);
    }
    named_in(veil, &Value::Array(messages), into);
    named_in(veil, &screen["forks"], into);
}

fn named_in(veil: &Veil, value: &Value, into: &mut BTreeSet<String>) {
    match value {
        Value::Array(items) => items.iter().for_each(|item| named_in(veil, item, into)),
        Value::Object(map) => {
            for (key, value) in map {
                let names: Vec<&str> = match (key.as_str(), value) {
                    ("ref" | "paths", Value::Array(names)) => {
                        names.iter().filter_map(Value::as_str).collect()
                    }
                    ("path", Value::String(path)) => vec![path.as_str()],
                    _ => {
                        named_in(veil, value, into);
                        continue;
                    }
                };
                let hidden = names.into_iter().filter(|name| hides_page(veil, name));
                into.extend(hidden.map(str::to_owned));
            }
        }
        _ => {}
    }
}
