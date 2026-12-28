//! Claude Code for an automation: `claude -p`, which answers one prompt and
//! ends. It is given no tool of its own (`--tools ""`), may use KastenFlow's
//! few by name, and asks nobody: what is not allowed by name is refused
//! (`dontAsk`). Its own settings are not read, so no hook, rule or plugin of
//! the person's runs while nobody watches, nor anything a folder holds. Only
//! its sign-in is the person's.

use kasten_core::automation::Limits;
use kasten_mcp::unattended::{INSTRUCTIONS, unattended_names};
use serde_json::Value;
use std::collections::HashMap;

use super::tally::{Tally, given};
use super::watch::{Bounds, Reader};
use super::words::{clean, failure};
use crate::chat::cli::claude::ClaudeParser;
use crate::chat::cli::items::Item;
use crate::chat::cli::{Agent, SERVER};

/// Its own tools that run commands, touch files, reach the web or start other
/// agents: taken away with `--tools ""` already, and refused by name as well.
pub const REFUSED: &str = "Bash,PowerShell,Read,Write,Edit,MultiEdit,NotebookEdit,Glob,Grep,WebFetch,WebSearch,Task,Agent,Skill";

/// The names Claude Code has for its models. Each means the newest of its kind
/// that the person's plan has, so none of them grows old.
pub const MODELS: [&str; 4] = ["haiku", "sonnet", "opus", "fable"];

/// `text` in one line, without the quotes a batch file's interpreter reads.
fn one_line(text: &str) -> String {
    text.replace('`', "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// The arguments of a run; `config` is the file that names KastenFlow's server.
pub fn args(config: &str, model: Option<&str>, limits: &Limits) -> Vec<String> {
    let allowed = unattended_names()
        .into_iter()
        .map(|tool| format!("mcp__{SERVER}__{tool}"))
        .collect::<Vec<_>>()
        .join(",");
    let turns = limits.turns.to_string();
    let dollars = format!("{:.2}", limits.dollars);
    let told = one_line(INSTRUCTIONS);
    let mut args: Vec<&str> = vec![
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--tools",
        "",
        "--permission-mode",
        "dontAsk",
        "--allowedTools",
        &allowed,
        "--disallowedTools",
        REFUSED,
        "--setting-sources",
        "",
        "--strict-mcp-config",
        "--mcp-config",
        config,
        "--disable-slash-commands",
        "--no-session-persistence",
        "--max-turns",
        &turns,
        "--max-budget-usd",
        &dollars,
        "--append-system-prompt",
        &told,
    ];
    if let Some(model) = model {
        args.extend(["--model", model]);
    }
    args.into_iter().map(str::to_owned).collect()
}

/// The tokens of a request that the provider did not have yet. What it kept
/// from the request before would else be counted again at every step.
fn fresh_tokens(usage: &Value) -> u64 {
    [
        "input_tokens",
        "cache_creation_input_tokens",
        "output_tokens",
    ]
    .iter()
    .filter_map(|key| usage[key].as_u64())
    .sum()
}

/// Reads its lines.
#[derive(Default)]
pub struct ClaudeReader {
    parser: ClaudeParser,
    /// The calls that wait for their result: the tool and its arguments.
    calls: HashMap<String, (String, Value)>,
    /// The request being answered and its tokens: one answer comes in several lines.
    request: Option<(String, u64)>,
}

impl ClaudeReader {
    /// What it says it has to work with, before it begins.
    fn began(event: &Value, tally: &mut Tally) {
        let own = format!("mcp__{SERVER}__");
        let foreign = event["tools"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .find(|tool| !tool.starts_with(&own));
        if let Some(tool) = foreign {
            tally.broke = Some(format!(
                "Claude Code started with a tool of its own ({}), which an automation never gets, so it was ended.",
                clean(tool)
            ));
            return;
        }
        let server = event["mcp_servers"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|server| server["name"] == SERVER);
        if server.is_some_and(|s| s["status"] == "failed") {
            tally.broke =
                Some("KastenFlow's tools did not start for Claude Code. Try again.".to_owned());
        }
    }

    fn counted(&mut self, message: &Value, tally: &mut Tally) {
        let id = message["id"].as_str().unwrap_or_default();
        let tokens = fresh_tokens(&message["usage"]);
        match &mut self.request {
            Some((now, told)) if now == id && !id.is_empty() => {
                tally.tokens += tokens.saturating_sub(*told);
                *told = tokens.max(*told);
            }
            _ => {
                tally.turns += 1;
                tally.tokens += tokens;
                self.request = Some((id.to_owned(), tokens));
            }
        }
    }

    fn item(&mut self, item: Item, tally: &mut Tally) {
        match item {
            Item::Tool { id, name, input } => {
                if Agent::ClaudeCode.is_kasten_tool(&name) {
                    let tool = Agent::ClaudeCode.strip_tool(&name).to_owned();
                    self.calls.insert(id, (tool, input));
                } else {
                    tally.broke = Some(format!(
                        "Claude Code tried to use {}, which an automation never gets, so it was ended.",
                        clean(&name)
                    ));
                }
            }
            Item::ToolDone { id, ok, text } => {
                if let Some((tool, input)) = self.calls.remove(&id)
                    && ok
                    && given(&tool)
                {
                    tally.called(&tool, &input, &text);
                }
            }
            Item::Ask(_) => {
                tally.broke = Some(
                    "Claude Code asked for a permission, and nobody is there to give it, so it was ended."
                        .to_owned(),
                );
            }
            _ => {}
        }
    }

    /// The closing line. Its documentation does not name the word for a limit
    /// that was met, so any that is not `success` is a run that was not done.
    fn finished(&self, event: &Value, tally: &mut Tally, bounds: &Bounds) {
        tally.tokens = tally.tokens.max(fresh_tokens(&event["usage"]));
        tally.dollars = event["total_cost_usd"].as_f64();
        let kind = event["subtype"].as_str().unwrap_or_default();
        let said = event["result"].as_str().unwrap_or_default();
        if kind == "success" && event["is_error"] != true {
            tally.said = said.to_owned();
            tally.done = Some(Ok(()));
            return;
        }
        let errors: Vec<&str> = event["errors"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect();
        let why = if kind.contains("turns") {
            bounds.out_of_turns()
        } else if kind.contains("budget") {
            bounds.out_of_money()
        } else if !said.trim().is_empty() {
            failure(self.label(), said, self.sign_in())
        } else {
            failure(self.label(), &errors.join(" "), self.sign_in())
        };
        tally.done = Some(Err(why));
    }
}

impl Reader for ClaudeReader {
    fn label(&self) -> &'static str {
        Agent::ClaudeCode.label()
    }

    fn sign_in(&self) -> &'static str {
        "Sign in once in a terminal: run claude and follow the browser prompts."
    }

    fn line(&mut self, line: &str, tally: &mut Tally, bounds: &Bounds) {
        let Ok(event) = serde_json::from_str::<Value>(line.trim()) else {
            return;
        };
        match event["type"].as_str() {
            Some("system") if event["subtype"] == "init" => Self::began(&event, tally),
            Some("result") => self.finished(&event, tally, bounds),
            Some(kind) => {
                if kind == "assistant" {
                    self.counted(&event["message"], tally);
                }
                for item in self.parser.feed(line) {
                    self.item(item, tally);
                }
            }
            None => {}
        }
    }
}
