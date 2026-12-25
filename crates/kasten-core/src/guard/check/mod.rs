//! The check an agent's own tool asks before each call it makes. It is there
//! for honest mistakes: an agent that forgets the rules is told what to do
//! instead. It does not hold one that means to get past it; that is what the
//! watch over the session is for (engine/guard).

mod commands;
mod git;
mod paths;
mod powershell;
mod programs;
mod split;
#[cfg(test)]
mod tests;
mod words;

use std::path::Path;

use serde_json::Value;

use commands::Checker;
use paths::Place;
use split::{Grammar, Word};

/// What the check says of one call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
    /// Nothing to say: the tool's own rules go on.
    Pass,
    /// The call is not made, and the agent reads why and what to do instead.
    Deny(String),
}

/// Nothing against it, or the reason to refuse it.
type Held = Result<(), String>;

pub(super) fn shown(what: &str) -> String {
    const MOST: usize = 120;
    if what.chars().count() <= MOST {
        return what.to_owned();
    }
    format!("{}…", what.chars().take(MOST).collect::<String>())
}

fn editing(what: &str) -> String {
    format!(
        "Not done: {} would change the KastenFlow vault directly. Use `kasten tool <name>` instead (`kasten tools` lists them), so that the change is checked and can be undone.",
        shown(what)
    )
}

fn deleting(what: &str) -> String {
    format!(
        "Not done: {} would take files out of the KastenFlow vault. Use `kasten tool trash_note` instead: it moves a page to the trash, where the person can get it back.",
        shown(what)
    )
}

fn rewriting(what: &str) -> String {
    format!(
        "Not done: `{}` can lose work, and the vault's history is only added to. Use `kasten tool undo_session` to take your own changes back, or ask the person to do it in KastenFlow.",
        shown(what)
    )
}

/// Weighs one tool call, given as the JSON the tool hands its hook.
pub fn check_call(root: &Path, call: &str) -> Verdict {
    check_call_in(root, call, false)
}

/// `check_call`, where `copy` says that `root` is a copy of the vault the
/// agent works in: its files are the agent's to change, its history is not.
pub fn check_call_in(root: &Path, call: &str, copy: bool) -> Verdict {
    let place = Place::new(root, cfg!(any(windows, target_os = "macos")));
    weigh(&place, root, call, copy)
}

/// `check_call_in` for a copy at `root` of the vault at `original`, which its whole path still reaches.
pub fn check_call_in_copy(root: &Path, original: &Path, call: &str) -> Verdict {
    match check_call_in(root, call, true) {
        Verdict::Pass => {
            let place = Place::new(original, cfg!(any(windows, target_os = "macos")));
            weigh(&place, root, call, false)
        }
        deny => deny,
    }
}

/// `home` is the folder the agent was started in.
fn weigh(place: &Place, home: &Path, call: &str, copy: bool) -> Verdict {
    let Ok(call) = serde_json::from_str::<Value>(call) else {
        return Verdict::Pass;
    };
    let cwd = match call["cwd"].as_str() {
        Some(cwd) if !cwd.is_empty() => place.join(home, cwd),
        _ => home.to_owned(),
    };
    match (Checker { place, home, copy }).tool(&call, &cwd) {
        Ok(()) => Verdict::Pass,
        Err(why) => Verdict::Deny(why),
    }
}

impl Checker<'_> {
    fn tool(&self, call: &Value, cwd: &Path) -> Held {
        let input = &call["tool_input"];
        let Some(tool) = call["tool_name"].as_str() else {
            return Ok(());
        };
        match tool {
            "Edit" | "Write" | "MultiEdit" | "NotebookEdit" => ["file_path", "notebook_path"]
                .iter()
                .filter_map(|key| input[key].as_str())
                .try_for_each(|path| {
                    let word = Word {
                        text: path.to_owned(),
                        open: false,
                    };
                    self.writes(&word, Some(cwd))
                }),
            "apply_patch" => ["input", "patch", "command"]
                .iter()
                .filter_map(|key| input[key].as_str())
                .chain(input.as_str())
                .try_for_each(|patch| self.patch(patch, Some(cwd))),
            "Bash" | "PowerShell" | "shell" => {
                let shell = if tool == "PowerShell" {
                    Grammar::PowerShell
                } else {
                    Grammar::Sh
                };
                match input["command"].as_str() {
                    Some(command) => self.line(command, shell, Some(cwd), None, 0),
                    None => Ok(()),
                }
            }
            _ => Ok(()),
        }
    }
}
