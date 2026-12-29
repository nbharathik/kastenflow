//! What a run came to so far: counted the same for every engine.

use kasten_core::automation::Answer;
use kasten_mcp::unattended::unattended_names;
use serde_json::Value;

/// The most of the closing words that are kept.
const SAID: usize = 4_000;
/// The most notes named as read.
const READ: usize = 500;

#[derive(Debug, Default)]
pub struct Tally {
    /// The agent's closing words.
    pub said: String,
    /// Notes it read, as paths where the tool told them.
    pub read: Vec<String>,
    pub proposals: Vec<String>,
    /// Requests to the model.
    pub turns: u32,
    pub tokens: u64,
    pub dollars: Option<f64>,
    /// The engine says it is done, or why it failed.
    pub done: Option<Result<(), String>>,
    /// It did something it was never given: the run ends at once, for this reason.
    pub broke: Option<String>,
    /// Its latest word about an error, for when it ends without another.
    pub complaint: Option<String>,
}

fn once(list: &mut Vec<String>, item: &str) {
    if !item.is_empty() && list.len() < READ && !list.iter().any(|i| i == item) {
        list.push(item.to_owned());
    }
}

impl Tally {
    /// A call of one of KastenFlow's tools that went well, with the text it
    /// answered: which note was read, and what waits in Review because of it.
    pub fn called(&mut self, tool: &str, args: &Value, answered: &str) {
        let answer: Value = serde_json::from_str(answered.trim()).unwrap_or(Value::Null);
        if ["read_note", "read_page_blocks", "get_journal"].contains(&tool)
            && answer["exists"] != false
        {
            let path = answer["path"].as_str().or_else(|| args["note"].as_str());
            once(&mut self.read, path.unwrap_or_default());
        }
        if let Some(id) = answer["proposal"].as_str() {
            once(&mut self.proposals, id);
        }
    }

    /// The answer of the run; `problem` is why it is none.
    pub fn answer(self, problem: Option<String>) -> Answer {
        let mut said: String = self.said.trim().chars().take(SAID).collect();
        if said.len() < self.said.trim().len() {
            said.push('…');
        }
        Answer {
            said,
            read: self.read,
            proposals: self.proposals,
            turns: self.turns,
            tokens: self.tokens,
            dollars: self.dollars,
            problem,
        }
    }
}

/// Whether `tool` is one of the few a run nobody watches has.
pub fn given(tool: &str) -> bool {
    unattended_names().contains(&tool)
}

/// About how many tokens a text is.
pub fn tokens_in(text: &str) -> u64 {
    (text.len() as u64).div_ceil(4)
}
