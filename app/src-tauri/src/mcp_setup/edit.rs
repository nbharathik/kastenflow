//! The edits one-step setup makes to another app's settings: the `kasten` entry added or put right, and every other byte of
//! meaning left as it was. These are pure: text in, text out, so the tests need no files. (Codex's TOML is in `codex.rs`.)

use serde_json::{Map, Value, json};

pub use super::codex::{codex_found, codex_merge, codex_without};

/// How KastenFlow is started as an MCP server: this program, `--mcp`, and the vault.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Launch {
    pub exe: String,
    pub vault: String,
}

impl Launch {
    pub fn args(&self) -> Vec<String> {
        vec!["--mcp".to_owned(), "--vault".to_owned(), self.vault.clone()]
    }
}

/// What an app's file says about KastenFlow.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Found {
    /// No `kasten` entry.
    None,
    /// The entry starts this program on this vault.
    Same,
    /// An entry that starts something else: an older copy of the app, or another vault.
    Other,
}

/// The JSON entry for apps that read `mcpServers` (Claude Desktop, Cursor), or VS Code's `servers` with its `type`.
pub fn json_entry(launch: &Launch, typed: bool) -> Value {
    let mut entry = Map::new();
    if typed {
        entry.insert("type".to_owned(), json!("stdio"));
    }
    entry.insert("command".to_owned(), json!(launch.exe));
    entry.insert("args".to_owned(), json!(launch.args()));
    Value::Object(entry)
}

const NOT_PLAIN: &str = "holds something other than plain JSON (comments, perhaps), so KastenFlow left it as it is. Copy the config and add it yourself.";

/// Reads a settings file's text as a JSON object; an empty or missing file is an empty object.
fn object(text: Option<&str>) -> Result<Map<String, Value>, String> {
    let text = text.unwrap_or("").trim_start_matches('\u{feff}');
    if text.trim().is_empty() {
        return Ok(Map::new());
    }
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(map)) => Ok(map),
        _ => Err(NOT_PLAIN.to_owned()),
    }
}

/// Whether the entry under `section` starts this program on this vault.
pub fn json_found(text: Option<&str>, section: &str, launch: &Launch) -> Found {
    let Ok(map) = object(text) else {
        return Found::None;
    };
    let Some(entry) = map.get(section).and_then(|servers| servers.get("kasten")) else {
        return Found::None;
    };
    let command = entry.get("command").and_then(Value::as_str);
    let args: Option<Vec<&str>> = entry
        .get("args")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).collect());
    let want = launch.args();
    if command == Some(launch.exe.as_str()) && args.is_some_and(|a| a == want) {
        Found::Same
    } else {
        Found::Other
    }
}

/// Why a file is left alone, as its app would say it.
fn left_alone(text: Option<&str>, section: &str) -> Result<(), String> {
    match object(text)?.get(section) {
        Some(servers) if !servers.is_object() => Err(format!(
            "has a \"{section}\" that is not a list of servers, so KastenFlow left it as it is."
        )),
        _ => Ok(()),
    }
}

/// The file with the `kasten` entry under `section` set to `entry`, and every other byte as it was.
pub fn json_merge(text: Option<&str>, section: &str, entry: &Value) -> Result<String, String> {
    left_alone(text, section)?;
    let text = text.unwrap_or("");
    Ok(kasten_mcp::json_with(text, section, Some(entry))?.unwrap_or_else(|| text.to_owned()))
}

/// The file without the `kasten` entry under `section`, and every other byte as it was.
pub fn json_without(text: &str, section: &str) -> Result<String, String> {
    left_alone(Some(text), section)?;
    Ok(kasten_mcp::json_with(text, section, None)?.unwrap_or_else(|| text.to_owned()))
}
