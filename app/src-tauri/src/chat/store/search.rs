//! Finding a saved chat by what was said in it. What the window shows is
//! what is searched: the person's words and the answers' text, not the pages
//! that went along as context, nor the steps in between.

use std::fs;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{Store, VERSION};
use crate::chat::model::Message;

/// The most chats one search gives back.
const MOST: usize = 50;
/// How much of the text shows around the words found, in characters.
const BEFORE: usize = 40;
const AFTER: usize = 80;

/// A saved chat with the words in it, and the line around the first of them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Said {
    pub id: String,
    pub snippet: String,
}

/// The parts of a thread's file a search reads.
#[derive(Deserialize)]
struct Words {
    version: u32,
    #[serde(default)]
    ui: Option<Value>,
    #[serde(default)]
    messages: Vec<Message>,
}

/// Letters compared without their case, one for one, so a place in the folded text is a place in the text.
fn folded(text: &str) -> Vec<char> {
    text.chars()
        .map(|c| c.to_lowercase().next().unwrap_or(c))
        .collect()
}

fn on_one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The line around the first place `wanted` (folded) stands in `text`.
fn snippet(text: &str, wanted: &[char]) -> Option<String> {
    let line = on_one_line(text);
    let at = folded(&line)
        .windows(wanted.len())
        .position(|part| part == wanted)?;
    let chars: Vec<char> = line.chars().collect();
    let from = at.saturating_sub(BEFORE);
    let to = (at + wanted.len() + AFTER).min(chars.len());
    let mut out = String::new();
    if from > 0 {
        out.push('…');
    }
    out.extend(&chars[from..to]);
    if to < chars.len() {
        out.push('…');
    }
    Some(out)
}

/// What was said, as the window shows it.
fn shown(ui: &Value) -> Vec<&str> {
    let mut said = Vec::new();
    for message in ui["messages"].as_array().into_iter().flatten() {
        said.extend(message["text"].as_str());
        for part in message["parts"].as_array().into_iter().flatten() {
            if part["kind"] == "text" {
                said.extend(part["text"].as_str());
            }
        }
    }
    said
}

/// The same from the conversation, for a thread the window has not kept its picture of. The pages sent along stand before the words.
fn told(messages: &[Message]) -> Vec<&str> {
    messages
        .iter()
        .filter_map(|message| match message {
            Message::Assistant(reply) => Some(reply.text.as_str()),
            other => other
                .user_text()
                .map(|text| text.rsplit("</context>").next().unwrap_or(text)),
        })
        .collect()
}

impl Store {
    /// The saved chats in which `query` was said, newest first. One that does not read is passed over.
    pub fn search(&self, query: &str) -> Vec<Said> {
        let wanted = folded(&on_one_line(query));
        if wanted.is_empty() {
            return Vec::new();
        }
        let mut found = Vec::new();
        for head in self.heads() {
            if found.len() == MOST {
                break;
            }
            let id = head.summary.id;
            let Some(words) = fs::read(self.record_path(&id))
                .ok()
                .and_then(|bytes| serde_json::from_slice::<Words>(&bytes).ok())
                .filter(|words| words.version <= VERSION)
            else {
                continue;
            };
            let mut said = words.ui.as_ref().map(shown).unwrap_or_default();
            if said.is_empty() {
                said = told(&words.messages);
            }
            if let Some(snippet) = said.iter().find_map(|text| snippet(text, &wanted)) {
                found.push(Said { id, snippet });
            }
        }
        found
    }
}
