//! Which tools a request carries, and which this chat may run at all. `offer`
//! says what suits the conversation; the box keeps that within what the
//! service takes (OpenAI refuses more than 128) and what the model has room
//! for. The model reaches the others through `find_tools` and `use_tool`.
//!
//! A chat that only looks has the tools that read and no others: they are all
//! sent, so it needs no tool that runs another by name, and one that writes is
//! refused if the model calls it anyway.

use kasten_mcp::tools::ToolSpec;

use super::model::Message;
use super::{offer, plan};

/// The two that find and run what was not sent.
const FINDERS: [&str; 2] = ["find_tools", "use_tool"];
/// What a model with little room is sent before anything else.
const FIRST: [&str; 8] = [
    FINDERS[0],
    FINDERS[1],
    "search",
    "read_note",
    "append",
    "create_note",
    "replace_section",
    "capture",
];
/// The most tools an OpenAI-compatible service takes in one request.
pub const MOST_TOOLS: usize = 128;
/// The share of a model's window (percent) its tools may fill.
const WINDOW_SHARE: usize = 40;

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
    /// Everything this chat may run, sent or not.
    all: Vec<ToolSpec>,
    sent: Vec<ToolSpec>,
    look: bool,
}

impl ToolBox {
    /// The tools for a chat that holds `messages`, on a model with these
    /// `limits`; with `look`, only the ones that read.
    pub fn new(messages: &[Message], limits: Limits, look: bool) -> ToolBox {
        let mut all: Vec<ToolSpec> = kasten_mcp::tools::specs()
            .into_iter()
            .filter(|tool| !look || (tool.read_only && !FINDERS.contains(&tool.name.as_str())))
            .collect();
        // The plan changes nothing in the vault, so a chat that looks has it too.
        all.push(plan::spec());
        let wanted = if look {
            all.clone()
        } else {
            offer::tools(messages)
        };
        ToolBox {
            sent: fitting(wanted, limits),
            all,
            look,
        }
    }

    /// Exactly these tools, all sent: for tests of the turn itself.
    #[cfg(test)]
    pub fn just(all: Vec<ToolSpec>) -> ToolBox {
        ToolBox {
            sent: all.clone(),
            all,
            look: false,
        }
    }

    /// The tools every request of the turn carries.
    pub fn sent(&self) -> &[ToolSpec] {
        &self.sent
    }

    /// The tool of that name, if this chat may use it, whether it is sent or not.
    pub fn get(&self, name: &str) -> Option<&ToolSpec> {
        self.all.iter().find(|tool| tool.name == name)
    }

    /// Why a tool that is not in the box is not run.
    pub fn refusal(&self, name: &str) -> String {
        if self.look {
            format!(
                "Not run: this chat is set to Look only, so nothing can be changed and “{name}” is not available. \
                 Say what you would change; the user can choose another way beside the message box."
            )
        } else {
            format!("There is no tool named “{name}”. `find_tools` finds one by what it does.")
        }
    }
}

/// As many of `wanted` as fit, in their order. What is needed most is chosen
/// first, then what stands first.
fn fitting(wanted: Vec<ToolSpec>, limits: Limits) -> Vec<ToolSpec> {
    let most = limits.count.unwrap_or(usize::MAX);
    let room = limits.window / 100 * WINDOW_SHARE;
    let mut order: Vec<usize> = (0..wanted.len()).collect();
    let rank = |at: &usize| FIRST.iter().position(|name| *name == wanted[*at].name);
    order.sort_by_key(|at| rank(at).unwrap_or(FIRST.len()));
    let mut used = 0;
    let mut chosen = vec![false; wanted.len()];
    let mut count = 0;
    for at in order {
        let next = weight(&wanted[at]);
        if count < most && used + next <= room {
            chosen[at] = true;
            used += next;
            count += 1;
        }
    }
    let mut chosen = chosen.into_iter();
    wanted
        .into_iter()
        .filter(|_| chosen.next().unwrap_or(false))
        .collect()
}

#[cfg(test)]
mod tests;
