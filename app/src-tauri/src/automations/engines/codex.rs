//! Codex for an automation: `codex exec`, which answers one prompt and ends.
//! Its shell and web search are turned off, its sandbox only reads, and the
//! person's own settings (and the servers and hooks in them) are not read; only
//! its sign-in is the person's. Whether a version keeps to all of that cannot be
//! known from here, so its output is watched: the first command, file change
//! or web search it tells of ends the run.

use kasten_mcp::unattended::{INSTRUCTIONS, unattended_names};
use serde_json::Value;

use super::tally::{Tally, given, tokens_in};
use super::watch::{Bounds, Reader};
use super::words::failure;
use crate::chat::cli::SERVER;
use crate::chat::cli::items::content_text;
use crate::chat::cli::mcp::McpServer;

pub const LABEL: &str = "Codex";
pub const SIGN_IN: &str = "Sign in once in a terminal: run codex login.";
/// Leaves the person's `config.toml` out. A version without it is not used.
pub const NO_CONFIG: &str = "--ignore-user-config";
/// Leaves out rules that let commands through; passed where it is known.
const NO_RULES: &str = "--ignore-rules";

/// Whether the help of `codex exec` names the option.
pub fn knows(help: &str, option: &str) -> bool {
    help.split(|c: char| c.is_whitespace() || c == ',' || c == '=')
        .any(|word| word == option)
}

/// A text as TOML writes it: in single quotes, which no command interpreter
/// reads as more, unless the text has one itself.
fn quoted(text: &str) -> String {
    if text.contains(['\'', '\n', '\r']) {
        // JSON's escapes are TOML's too.
        Value::String(text.to_owned()).to_string()
    } else {
        format!("'{text}'")
    }
}

fn list(items: &[impl AsRef<str>]) -> String {
    let items: Vec<String> = items.iter().map(|i| quoted(i.as_ref())).collect();
    format!("[{}]", items.join(","))
}

/// The arguments of a run; the prompt comes on its input (`-`). `help` is what
/// `codex exec --help` says.
pub fn args(server: &McpServer, model: Option<&str>, help: &str) -> Vec<String> {
    let mut args: Vec<String> = [
        "exec",
        "--json",
        "--sandbox",
        "read-only",
        "--skip-git-repo-check",
        "--ephemeral",
        NO_CONFIG,
    ]
    .map(str::to_owned)
    .to_vec();
    if knows(help, NO_RULES) {
        args.push(NO_RULES.to_owned());
    }
    let settings = [
        "features.shell_tool=false".to_owned(),
        "web_search='disabled'".to_owned(),
        "approval_policy='never'".to_owned(),
        "project_doc_max_bytes=0".to_owned(),
        format!("mcp_servers.{SERVER}.command={}", quoted(&server.command)),
        format!("mcp_servers.{SERVER}.args={}", list(&server.args)),
        format!(
            "mcp_servers.{SERVER}.enabled_tools={}",
            list(&unattended_names())
        ),
        format!("mcp_servers.{SERVER}.default_tools_approval_mode='approve'"),
    ];
    for setting in settings {
        args.extend(["-c".to_owned(), setting]);
    }
    if let Some(model) = model {
        args.extend(["--model".to_owned(), model.to_owned()]);
    }
    args.push("-".to_owned());
    args
}

/// What it is told: how to work here, then the task.
pub fn prompt(task: &str) -> String {
    format!("{INSTRUCTIONS}\n\nThe task:\n\n{task}")
}

/// Reads its lines. It tells its tokens only at the end, so until then they
/// are counted from the texts that went by.
#[derive(Default)]
pub struct CodexReader;

impl CodexReader {
    /// What it did that it was never given.
    fn forbidden(item: &Value) -> Option<&'static str> {
        match item["type"].as_str().or(item["item_type"].as_str())? {
            "command_execution" => Some("run a command"),
            "file_change" => Some("change a file"),
            "web_search" => Some("search the web"),
            "mcp_tool_call"
                if item["server"] != SERVER || !item["tool"].as_str().is_some_and(given) =>
            {
                Some("use a tool it was not given")
            }
            _ => None,
        }
    }

    fn item(item: &Value, done: bool, tally: &mut Tally) {
        if let Some(what) = Self::forbidden(item) {
            tally.broke = Some(format!(
                "Codex tried to {what}, which an automation never may, so it was ended."
            ));
            return;
        }
        if !done {
            return;
        }
        match item["type"].as_str() {
            Some("agent_message") => {
                let text = item["text"].as_str().unwrap_or_default();
                tally.tokens += tokens_in(text);
                tally.said = text.to_owned();
            }
            Some("mcp_tool_call") => {
                // Each call goes back to the model as a request of its own.
                tally.turns += 1;
                let answered = content_text(&item["result"]["content"]);
                let args = &item["arguments"];
                tally.tokens += tokens_in(&answered) + tokens_in(&args.to_string());
                if item["status"] != "failed" && item["error"].is_null() {
                    let tool = item["tool"].as_str().unwrap_or_default();
                    tally.called(tool, args, &answered);
                }
            }
            _ => {}
        }
    }
}

impl Reader for CodexReader {
    fn label(&self) -> &'static str {
        LABEL
    }

    fn sign_in(&self) -> &'static str {
        SIGN_IN
    }

    fn line(&mut self, line: &str, tally: &mut Tally, _: &Bounds) {
        let Ok(event) = serde_json::from_str::<Value>(line.trim()) else {
            return;
        };
        match event["type"].as_str() {
            Some("turn.started") => tally.turns += 1,
            Some("item.started" | "item.updated") => Self::item(&event["item"], false, tally),
            Some("item.completed") => Self::item(&event["item"], true, tally),
            Some("turn.completed") => {
                let count = |key: &str| event["usage"][key].as_u64().unwrap_or(0);
                let fresh = count("input_tokens").saturating_sub(count("cached_input_tokens"))
                    + count("output_tokens");
                if fresh > 0 {
                    tally.tokens = fresh;
                }
                tally.done = Some(Ok(()));
            }
            Some("turn.failed") => {
                let why = event["error"]["message"].as_str().unwrap_or_default();
                tally.done = Some(Err(failure(LABEL, why, SIGN_IN)));
            }
            // It may still go on after one (a connection it makes again).
            Some("error") => {
                tally.complaint = event["message"].as_str().map(str::to_owned);
            }
            _ => {}
        }
    }
}
