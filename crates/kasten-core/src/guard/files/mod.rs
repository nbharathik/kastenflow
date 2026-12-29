//! The files the app writes for agents: `AGENTS.md` and `CLAUDE.md` with the
//! rules, and the settings of Claude Code and Codex. Here is what goes into
//! each; engine/guard/files.rs writes them.

mod block;
mod claude;
mod codex;
mod foreign;
mod rules;

use serde::Serialize;

use block::{Block, bom};
pub use foreign::{Foreign, ForeignSettings};
pub(crate) use foreign::{PLACES, foreign};

pub(crate) const SETTINGS: &str = ".claude/settings.json";
pub(crate) const CONFIG: &str = ".codex/config.toml";
const RULES: &str = ".codex/rules/kastenflow.rules";

/// Every file, and what it is for.
pub(crate) const FILES: [(&str, &str); 5] = [
    ("AGENTS.md", "The rules every agent reads first."),
    ("CLAUDE.md", "Points Claude Code to those rules."),
    (
        SETTINGS,
        "Stops Claude Code from editing or deleting files itself, and lets it use KastenFlow.",
    ),
    (
        CONFIG,
        "Lets Codex read the vault, but not write in it by itself.",
    ),
    (
        RULES,
        "Lets Codex use KastenFlow, and not delete files or rewrite history.",
    ),
];

const fn part(body: &'static str) -> Block {
    Block {
        begin: "<!-- kastenflow:begin -->",
        end: "<!-- kastenflow:end -->",
        body,
    }
}
const AGENTS: Block = part(rules::RULES);
const CLAUDE: Block = part(rules::IMPORT);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GuardFileState {
    /// Not there, or there without KastenFlow's part.
    Missing,
    /// KastenFlow's part is there from an older version, or was changed.
    Outdated,
    Ready,
    /// The person's own file does not read (broken JSON or TOML), so nothing is written into it.
    Unreadable,
}

/// One of the files, as it is and as it would be.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardFile {
    pub path: String,
    /// What it is for, in one short sentence.
    pub about: String,
    pub state: GuardFileState,
    /// The whole file now, and with KastenFlow's part.
    pub before: Option<String>,
    pub after: String,
}

/// Whether `path` is one of the files the app writes for agents, which are no notes.
pub fn is_guard_file(path: &str) -> bool {
    is_guide(path) || path.starts_with(".claude/") || path.starts_with(".codex/")
}

/// Whether `path` is `AGENTS.md` or `CLAUDE.md` in the vault's own folder:
/// text for agents, not a note. In a folder of the vault, the same names are notes.
pub(crate) fn is_guide(path: &str) -> bool {
    matches!(path, "AGENTS.md" | "CLAUDE.md")
}

/// `text` with KastenFlow's part; None when the file does not read.
fn with(path: &str, text: &str) -> Option<String> {
    match path {
        "AGENTS.md" => Some(AGENTS.with(text)),
        "CLAUDE.md" => Some(CLAUDE.with(text)),
        SETTINGS => claude::with(text),
        CONFIG => codex::with(text),
        _ => Some(rules::CODEX_RULES.to_owned()),
    }
}

fn is_in(path: &str, text: &str) -> bool {
    match path {
        "AGENTS.md" => AGENTS.is_in(text),
        "CLAUDE.md" => CLAUDE.is_in(text),
        SETTINGS => claude::is_in(text),
        CONFIG => codex::is_in(text),
        _ => true,
    }
}

/// The file at `path` as it is (`before`) and as it would be.
pub(crate) fn weigh(path: &str, before: Option<&str>) -> (GuardFileState, String) {
    let Some(after) = with(path, before.unwrap_or_default()) else {
        let as_it_is = before.unwrap_or_default().to_owned();
        return (GuardFileState::Unreadable, as_it_is);
    };
    let state = match before {
        Some(text) if text == after => GuardFileState::Ready,
        Some(text) if is_in(path, text) => GuardFileState::Outdated,
        _ => GuardFileState::Missing,
    };
    (state, after)
}

/// What is left of the file at `path` without KastenFlow's part: `Some(None)`
/// when nothing is, None when it holds nothing of KastenFlow's or does not
/// read. `first` is the person's own file from before, when it is known.
pub(crate) fn taken_back(path: &str, text: &str, first: Option<&str>) -> Option<Option<String>> {
    if !is_in(path, text) {
        return None;
    }
    let left = match path {
        "AGENTS.md" => AGENTS.without(text),
        "CLAUDE.md" => CLAUDE.without(text),
        SETTINGS => claude::without(text, first)?,
        CONFIG => codex::without(text),
        _ => String::new(),
    };
    Some((!bom(&left).1.is_empty()).then_some(left))
}

/// The file at `path` for a copy of the vault an agent may edit directly
/// (safe mode); None when it stays as it is.
pub fn for_copy(path: &str, text: &str) -> Option<String> {
    match path {
        SETTINGS => claude::for_copy(text),
        CONFIG => Some(codex::for_copy(text)),
        _ => None,
    }
}
