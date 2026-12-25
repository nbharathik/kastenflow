//! The person's own settings for each agent: the program's path when it is
//! not where the app looks, the model, and extra arguments. Kept in the app's
//! config folder, never in a vault (a vault may be shared), and never a key:
//! the agents sign in by their own login. What the app sets for safety (ask
//! first, no file-writing tools, KastenFlow's MCP server only, the instructions)
//! is not for these settings to change, so the extras are checked against it.

use std::path::Path;

use serde::{Deserialize, Serialize};

use super::Agent;
use crate::own_files;

/// The file in the app's config folder.
pub const FILE: &str = "agent-cli.json";

const MAX_MODEL: usize = 80;
const MAX_ARGS: usize = 8;
const MAX_ARG: usize = 120;

/// Settings for one agent. Empty means "as the app does it".
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AgentPrefs {
    /// A whole path to the program; empty to look for it as usual.
    pub command: String,
    pub model: String,
    pub extra_args: Vec<String>,
}

/// The settings of every agent.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct AllPrefs {
    #[serde(rename = "claude-code")]
    pub claude_code: AgentPrefs,
    pub opencode: AgentPrefs,
}

impl AllPrefs {
    pub fn of(&self, agent: Agent) -> &AgentPrefs {
        match agent {
            Agent::ClaudeCode => &self.claude_code,
            Agent::OpenCode => &self.opencode,
        }
    }

    pub fn set(&mut self, agent: Agent, prefs: AgentPrefs) {
        match agent {
            Agent::ClaudeCode => self.claude_code = prefs,
            Agent::OpenCode => self.opencode = prefs,
        }
    }

    /// What is kept in `dir`; nothing set when there is no file or it does not read.
    pub fn load(dir: &Path) -> AllPrefs {
        own_files::load(&dir.join(FILE))
    }

    /// What is kept in `dir`, to change and `save`; an error when it cannot be
    /// read now, so it is not written over.
    pub fn to_change(dir: &Path) -> Result<AllPrefs, String> {
        own_files::to_change(&dir.join(FILE))
            .map_err(|e| format!("The agent settings could not be kept: {e}"))
    }

    pub fn save(&self, dir: &Path) -> Result<(), String> {
        own_files::save(&dir.join(FILE), self)
            .map_err(|e| format!("The agent settings could not be kept: {e}"))
    }
}

/// Names that carry a key (`--api-key=abc`, `token=abc`): the last word of an option's name is what is looked at, as a whole word,
/// so `--max-tokens`, `--max-thinking-tokens` and a model called `monkey` are not taken for a key.
const SECRET_NAMES: [&str; 9] = [
    "key",
    "apikey",
    "accesskey",
    "token",
    "secret",
    "password",
    "passwd",
    "auth",
    "credential",
];

/// How the keys of the common services begin (OpenAI and Anthropic `sk-`, Google `AIza`, GitHub `ghp_` `gho_` `ghu_` `ghs_`
/// `github_pat_`, AWS `AKIA` `ASIA`, Slack `xox`).
const SECRET_STARTS: [&str; 11] = [
    "sk-",
    "sk_",
    "aiza",
    "ghp_",
    "gho_",
    "ghu_",
    "ghs_",
    "github_pat_",
    "akia",
    "asia",
    "xox",
];

fn looks_secret(text: &str) -> bool {
    let lower = text.trim().to_ascii_lowercase();
    let plain = lower.trim_start_matches('-');
    let (name, value) = plain.split_once('=').unwrap_or((plain, ""));
    let last_word = name.rsplit(['_', '-']).next().unwrap_or_default();
    let named = SECRET_NAMES.contains(&last_word) || SECRET_NAMES.contains(&name);
    let started = |s: &str| SECRET_STARTS.iter().any(|p| s.starts_with(p));
    named || started(plain) || started(value)
}

fn secret_message(what: &str) -> String {
    format!(
        "“{what}” looks like a key. Keys are not kept in KastenFlow's settings; sign in with the program itself."
    )
}

/// The only options a person may add to a program's command line. Everything
/// else is refused, not looked for in a list of what to refuse: an option that
/// is not named here (a tool list, a folder to read, a remote server, a way to
/// share a session, a different permission mode) cannot get past by its spelling
/// (`--allowed-tools`, `--allowedTools`, `--tools`, `--add-dir`, `--share`, `-m`).
/// Each only changes how much the program says, how long a turn may go on, or
/// how hard the model thinks. A value is given with `=`, as in `--max-turns=8`.
const ALLOWED_OPTIONS: [&str; 10] = [
    "verbose",
    "debug",
    "max-turns",
    "max-thinking-tokens",
    "print-logs",
    "log-level",
    "effort",
    "variant",
    "fallback-model",
    "no-color",
];

/// Whether `arg` is one of the options a person may add: `--name` or `--name=value`.
fn allowed(arg: &str) -> bool {
    let Some(rest) = arg.strip_prefix("--") else {
        return false;
    };
    let name = rest.split('=').next().unwrap_or_default();
    let name = name.to_ascii_lowercase().replace('_', "-");
    ALLOWED_OPTIONS.contains(&name.as_str())
}

fn plain_char(c: char, extra: &str) -> bool {
    c.is_ascii_alphanumeric() || ".-_:/@[]".contains(c) || extra.contains(c)
}

impl AgentPrefs {
    /// These settings, trimmed, if every part is allowed; else the sentence that
    /// says which is not. `exists` says whether a file is there.
    pub fn checked(self, exists: &dyn Fn(&Path) -> bool) -> Result<AgentPrefs, String> {
        let command = self.command.trim().to_owned();
        if !command.is_empty() {
            let path = Path::new(&command);
            if !path.is_absolute() {
                return Err("The program must be given as a whole path, such as C:\\Tools\\claude.exe or /usr/local/bin/claude. Leave it empty to look for it as usual.".to_owned());
            }
            if !exists(path) {
                return Err(format!(
                    "There is no file at {command}. Check the path, or leave it empty to look for the program as usual."
                ));
            }
        }
        let model = self.model.trim().to_owned();
        if !model.is_empty() {
            if looks_secret(&model) {
                return Err(secret_message(&model));
            }
            let first = model
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_alphanumeric());
            if model.len() > MAX_MODEL || !first || !model.chars().all(|c| plain_char(c, "")) {
                return Err(format!(
                    "“{model}” is not a model name. Use letters, digits and . - _ : / only, such as sonnet or anthropic/claude-sonnet-4-5."
                ));
            }
        }
        let mut extra_args = Vec::new();
        for arg in self
            .extra_args
            .iter()
            .map(|a| a.trim())
            .filter(|a| !a.is_empty())
        {
            if looks_secret(arg) {
                return Err(secret_message(arg));
            }
            if !allowed(arg) {
                return Err(format!(
                    "“{arg}” is not allowed here: only {} can be added (a value goes after an equals sign, as in --max-turns=8). Everything else would change what KastenFlow sets for safety (ask first, its own tools, its own instructions). Use the Model field for the model.",
                    ALLOWED_OPTIONS.map(|o| format!("--{o}")).join(", ")
                ));
            }
            if arg.len() > MAX_ARG || !arg.chars().all(|c| plain_char(c, "=,+")) {
                return Err(format!(
                    "“{arg}” cannot be used: each option is one word with no spaces (several are separated by spaces), letters, digits and . - _ : / = , + only."
                ));
            }
            extra_args.push(arg.to_owned());
        }
        if extra_args.len() > MAX_ARGS {
            return Err(format!("At most {MAX_ARGS} extra arguments."));
        }
        Ok(AgentPrefs {
            command,
            model,
            extra_args,
        })
    }
}

/// The program's arguments with the person's model and extras after the app's own.
pub fn apply(_agent: Agent, prefs: &AgentPrefs, mut args: Vec<String>) -> Vec<String> {
    if !prefs.model.is_empty() {
        args.push("--model".to_owned());
        args.push(prefs.model.clone());
    }
    args.extend(prefs.extra_args.iter().cloned());
    args
}
