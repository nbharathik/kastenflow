//! Which tools a request carries. A service takes only so many (OpenAI refuses
//! a list of more than 128), and a small model has no room for them all. When
//! all of them fit, all are sent. Otherwise a core set is sent with one more
//! tool, `find_tools`: it finds the others by group or by words, and what it
//! finds is sent from then on. What the thread has used before is sent again,
//! so a chat that worked on slides goes on with the slide tools.
//!
//! A chat that only looks has the tools that read and no others: not in the
//! list, not to be found, and refused if the model calls one anyway.

mod groups;

use std::sync::{Mutex, MutexGuard};

use kasten_mcp::tools::ToolSpec;
use serde_json::{Value, json};

use super::model::{Message, ToolCall};
use super::plan;

/// The tool that finds the others.
pub const FIND: &str = "find_tools";
/// The pair that does the same for an agent over MCP. The chat has its own
/// above, and one tool that runs any other by name would hide from the chat
/// which one it is: what only looks, and what waits for the person.
const FOR_AGENTS: [&str; 2] = [FIND, "use_tool"];
/// The most tools an OpenAI-compatible service takes in one request.
pub const MOST_TOOLS: usize = 128;
/// The share of a model's window (percent) its tools may fill.
const WINDOW_SHARE: usize = 40;
/// How many tools words alone may find.
const MOST_FOUND: usize = 12;

/// What the tools of a request must fit in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    /// The most tools the service takes; None when it names no limit.
    pub count: Option<usize>,
    /// Tokens the model reads at once.
    pub window: usize,
}

/// About how many tokens a tool's description takes.
pub fn weight(tool: &ToolSpec) -> usize {
    (tool.name.len() + tool.description.len() + tool.input_schema.to_string().len()) / 4
}

/// The tools of one turn.
pub struct ToolBox {
    /// Everything this chat may use.
    all: Vec<ToolSpec>,
    /// The ones always sent, by their place in `all`; None when all are.
    core: Option<Vec<usize>>,
    /// The ones found since, the oldest first.
    found: Mutex<Vec<usize>>,
    find: ToolSpec,
    limits: Limits,
    look: bool,
}

impl ToolBox {
    /// The tools of `catalogue` for a chat on a model with these `limits`;
    /// with `look`, only the ones that read.
    pub fn new(catalogue: Vec<ToolSpec>, limits: Limits, look: bool) -> ToolBox {
        let mut all: Vec<ToolSpec> = catalogue
            .into_iter()
            .filter(|tool| !FOR_AGENTS.contains(&tool.name.as_str()))
            .filter(|tool| !look || tool.read_only)
            .collect();
        // The plan changes nothing in the vault, so a chat that looks has it too.
        all.push(plan::spec());
        let mut tools = ToolBox {
            find: find_spec(&all),
            all,
            core: None,
            found: Mutex::default(),
            limits,
            look,
        };
        let every: usize = tools.all.iter().map(weight).sum();
        let fits = limits.count.is_none_or(|most| tools.all.len() <= most);
        if !fits || every > tools.room() {
            tools.core = Some(tools.pick_core());
        }
        tools
    }

    /// Exactly these tools, always sent: for tests of the turn itself.
    #[cfg(test)]
    pub fn just(all: Vec<ToolSpec>) -> ToolBox {
        ToolBox {
            find: find_spec(&all),
            all,
            core: None,
            found: Mutex::default(),
            limits: Limits {
                count: None,
                window: usize::MAX / 100,
            },
            look: false,
        }
    }

    /// Tokens the tools may take.
    fn room(&self) -> usize {
        self.limits.window / 100 * WINDOW_SHARE
    }

    fn at(&self, name: &str) -> Option<usize> {
        self.all.iter().position(|tool| tool.name == name)
    }

    /// The core set, the most needed first, as far as there is room. Half of
    /// the room stays free for what is found.
    fn pick_core(&self) -> Vec<usize> {
        let most = self.limits.count.unwrap_or(usize::MAX) / 2;
        let room = (self.room() / 2).saturating_sub(weight(&self.find));
        let mut used = 0;
        let mut core = Vec::new();
        for at in groups::CORE.iter().filter_map(|name| self.at(name)) {
            let next = weight(&self.all[at]);
            if core.len() < most && used + next <= room {
                used += next;
                core.push(at);
            }
        }
        core
    }

    fn found(&self) -> MutexGuard<'_, Vec<usize>> {
        self.found.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// The tools the next request carries: the core, `find_tools`, then what
    /// was found, so the start of the list stays the same.
    pub fn sent(&self) -> Vec<ToolSpec> {
        let Some(core) = &self.core else {
            return self.all.clone();
        };
        let mut out: Vec<ToolSpec> = core.iter().map(|&at| self.all[at].clone()).collect();
        out.push(self.find.clone());
        out.extend(self.found().iter().map(|&at| self.all[at].clone()));
        out
    }

    /// The tool of that name, if this chat may use it, whether it is sent or not.
    pub fn get(&self, name: &str) -> Option<&ToolSpec> {
        self.all.iter().find(|tool| tool.name == name)
    }

    /// Whether `call` is for this box itself.
    pub fn answers(&self, call: &ToolCall) -> bool {
        self.core.is_some() && call.name == FIND
    }

    /// Why a tool that is not in the box is not run.
    pub fn refusal(&self, name: &str) -> String {
        if self.look {
            format!(
                "Not run: this chat is set to Look only, so nothing can be changed and “{name}” is not available. \
                 Say what you would change; the user can choose another way beside the message box."
            )
        } else {
            format!("There is no tool named “{name}”.")
        }
    }

    /// Sends these from now on, the newest kept when they do not all fit.
    fn open(&self, names: &[usize]) {
        let Some(core) = &self.core else { return };
        let mut found = self.found();
        for &at in names {
            if !core.contains(&at) {
                found.retain(|&old| old != at);
                found.push(at);
            }
        }
        let base: usize =
            weight(&self.find) + core.iter().map(|&at| weight(&self.all[at])).sum::<usize>();
        let most = self
            .limits
            .count
            .map_or(usize::MAX, |most| most.saturating_sub(core.len() + 1));
        let too_much = |found: &[usize]| {
            let weighs = base + found.iter().map(|&at| weight(&self.all[at])).sum::<usize>();
            found.len() > most || (weighs > self.room() && found.len() > 1)
        };
        while too_much(&found) {
            found.remove(0);
        }
    }

    /// Answers a call of `find_tools`: what was found, which is sent from now on.
    pub fn find(&self, input: &Value) -> Result<String, String> {
        let word = |key: &str| {
            input[key]
                .as_str()
                .unwrap_or_default()
                .trim()
                .to_lowercase()
        };
        let (group, query) = (word("group"), word("query"));
        if group.is_empty() && query.is_empty() {
            return Err("Give a `group` or a `query`.".to_owned());
        }
        let in_group: Vec<usize> = (0..self.all.len())
            .filter(|&at| group.is_empty() || groups::of(&self.all[at].name) == group)
            .collect();
        let mut names = groups::matching(&self.all, &in_group, &query);
        if names.is_empty() && !group.is_empty() {
            names = in_group;
        } else if group.is_empty() {
            names.truncate(MOST_FOUND);
        }
        if names.is_empty() {
            return Err(format!(
                "No tool matches. The groups are: {}.",
                groups::names(&self.all).join(", ")
            ));
        }
        self.open(&names);
        let sent: Vec<String> = self.sent().into_iter().map(|tool| tool.name).collect();
        let (now, left): (Vec<usize>, Vec<usize>) = names
            .into_iter()
            .partition(|&at| sent.contains(&self.all[at].name));
        let list = |places: &[usize]| {
            places
                .iter()
                .map(|&at| self.all[at].name.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        };
        let mut said = format!("You can call these from now on: {}.", list(&now));
        if !left.is_empty() {
            said.push_str(&format!(
                " There was no room for: {}. Ask for them by `query` when you need them.",
                list(&left)
            ));
        }
        Ok(said)
    }

    /// Opens what the thread already works with: the tools it called, what it
    /// looked for, and the group of what the latest message attaches.
    pub fn recall(&self, messages: &[Message]) {
        if self.core.is_none() {
            return;
        }
        if let Some(text) = messages.iter().rev().find_map(Message::user_text) {
            for group in groups::of_context(text) {
                let _ = self.find(&json!({ "group": group }));
            }
        }
        for message in messages {
            let Message::Assistant(reply) = message else {
                continue;
            };
            for call in &reply.calls {
                if call.name == FIND {
                    let _ = call.input().map(|input| self.find(&input));
                } else {
                    self.used(&call.name);
                }
            }
        }
    }

    /// A tool was called: it stays among the ones sent.
    pub fn used(&self, name: &str) {
        if let Some(at) = self.at(name) {
            self.open(&[at]);
        }
    }
}

fn find_spec(all: &[ToolSpec]) -> ToolSpec {
    ToolSpec {
        name: FIND.to_owned(),
        description: format!(
            "More tools exist than you see. This finds them; you can call what it finds in your next step. \
             Give a `group` ({}) or a `query` such as “merge table cells”. Use it before you say that something cannot be done.",
            groups::described(all)
        ),
        input_schema: json!({
            "type": "object",
            "properties": {
                "group": {"type": "string", "enum": groups::names(all)},
                "query": {"type": "string", "description": "What you want to do, in a few words."}
            }
        }),
        read_only: true,
    }
}

#[cfg(test)]
mod tests;
