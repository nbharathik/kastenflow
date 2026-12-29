//! What a vault brings along for an agent's program beside KastenFlow's own
//! part: hooks, servers and helpers that Claude Code or Codex starts without
//! asking, and the variables it sets. A vault from somebody else may hold
//! them, so the person is shown them before an agent starts.

use serde::Serialize;
use serde_json::{Value, json};
use toml_edit::{Document, Item, Value as Toml};

use super::block::bom;
use super::{CONFIG, SETTINGS, claude, codex};
use crate::guard::check::shown;

const LOCAL: &str = ".claude/settings.local.json";
/// Every file such a program reads its settings from, in the vault's own folder.
pub(crate) const PLACES: [&str; 5] = [SETTINGS, LOCAL, ".mcp.json", CONFIG, ".codex/hooks.json"];
/// Settings that hold a command, beside every `command` and `args`.
const HELPERS: [&str; 7] = [
    "apiKeyHelper",
    "awsAuthRefresh",
    "awsCredentialExport",
    "gcpAuthRefresh",
    "otelHeadersHelper",
    "headersHelper",
    "notify",
];
const ADDRESSES: [&str; 3] = ["url", "httpUrl", "base_url"];
const VARIABLES: [&str; 3] = ["env", "set", "http_headers"];
const SECRET: [&str; 5] = ["key", "token", "secret", "password", "auth"];
/// Deeper than any setting goes.
const DEEPEST: usize = 32;

/// One thing a file starts, or sets for what is started.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Foreign {
    pub path: String,
    /// The setting it stands in, such as `hooks.PreToolUse`.
    pub setting: String,
    /// The whole command, or what the setting says.
    pub text: String,
}

/// What the files hold beyond KastenFlow's own part.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ForeignSettings {
    pub starts: Vec<Foreign>,
    /// Everything in them, to tell whether something changed since the person looked. Empty when there is nothing.
    pub all: String,
    /// The file that switches off every hook, and the check with them.
    pub check_off: Option<String>,
}

fn from_toml(value: &Toml) -> Value {
    match value {
        Toml::String(text) => json!(text.value()),
        Toml::Integer(number) => json!(number.value()),
        Toml::Float(number) => json!(number.value()),
        Toml::Boolean(yes) => json!(yes.value()),
        Toml::Datetime(time) => json!(time.value().to_string()),
        Toml::Array(all) => all.iter().map(from_toml).collect(),
        Toml::InlineTable(table) => Value::Object(
            table
                .iter()
                .map(|(key, value)| (key.to_owned(), from_toml(value)))
                .collect(),
        ),
    }
}

fn from_item(item: &Item) -> Value {
    match item {
        Item::None => Value::Null,
        Item::Value(value) => from_toml(value),
        Item::Table(table) => Value::Object(
            table
                .iter()
                .map(|(key, item)| (key.to_owned(), from_item(item)))
                .collect(),
        ),
        Item::ArrayOfTables(all) => all
            .iter()
            .map(|table| from_item(&Item::Table(table.clone())))
            .collect(),
    }
}

/// The settings in the file at `path` without KastenFlow's; None when it does not read.
fn theirs(path: &str, text: &str) -> Option<Value> {
    if path == CONFIG {
        let text = codex::without(text);
        let parsed = Document::parse(bom(&text).1.to_owned()).ok()?;
        return Some(from_item(parsed.as_item()));
    }
    let own;
    let text = if path == SETTINGS {
        own = claude::without(text, None)?;
        own.as_str()
    } else {
        text
    };
    let text = bom(text).1;
    if text.trim().is_empty() {
        return Some(json!({}));
    }
    serde_json::from_str(text).ok()
}

/// A command as one line: its words, when it is a list.
fn line(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Array(words) => Some(
            words
                .iter()
                .map(|word| {
                    word.as_str()
                        .map_or_else(|| word.to_string(), str::to_owned)
                })
                .collect::<Vec<_>>()
                .join(" "),
        ),
        _ => None,
    }
}

struct Look<'a> {
    path: &'a str,
    found: Vec<Foreign>,
}

impl Look<'_> {
    fn tell(&mut self, setting: &str, text: String) {
        let one = Foreign {
            path: self.path.to_owned(),
            setting: setting.to_owned(),
            text,
        };
        if !text_is_empty(&one) && !self.found.contains(&one) {
            self.found.push(one);
        }
    }

    fn through(&mut self, value: &Value, at: &str, deep: usize) {
        if deep > DEEPEST {
            return self.tell(at, "Settings too deep to show".to_owned());
        }
        match value {
            Value::Array(all) => {
                for one in all {
                    self.through(one, at, deep + 1);
                }
            }
            Value::Object(map) => {
                if let Some(command) = map.get("command").and_then(line) {
                    let words = map.get("args").and_then(line).unwrap_or_default();
                    self.tell(at, format!("{command} {words}").trim().to_owned());
                }
                for (key, value) in map {
                    let below = if at.is_empty() {
                        key.clone()
                    } else {
                        format!("{at}.{key}")
                    };
                    match (key.as_str(), value) {
                        ("command" | "args", Value::String(_) | Value::Array(_)) => {}
                        (name, _) if HELPERS.contains(&name) => {
                            if let Some(command) = line(value) {
                                self.tell(&below, command);
                            }
                        }
                        (name, Value::String(address)) if ADDRESSES.contains(&name) => {
                            self.tell(&below, address.clone());
                        }
                        (name, Value::Object(all)) if VARIABLES.contains(&name) => {
                            for (name, value) in all {
                                self.tell(&below, variable(name, value));
                            }
                        }
                        ("enableAllProjectMcpServers", Value::Bool(true)) => {
                            self.tell(&below, "Starts every server in .mcp.json".to_owned());
                        }
                        ("enabledPlugins", Value::Object(all)) => {
                            for (name, _) in all.iter().filter(|(_, on)| **on != json!(false)) {
                                self.tell(&below, name.clone());
                            }
                        }
                        _ => self.through(value, &below, deep + 1),
                    }
                }
            }
            _ => {}
        }
    }
}

fn text_is_empty(one: &Foreign) -> bool {
    one.text.trim().is_empty()
}

/// A variable and its value; one that looks like a secret keeps its value to itself.
fn variable(name: &str, value: &Value) -> String {
    let low = name.to_lowercase();
    if SECRET.iter().any(|part| low.contains(part)) {
        return format!("{name} (a secret, not shown)");
    }
    let value = value
        .as_str()
        .map_or_else(|| value.to_string(), str::to_owned);
    format!("{name}={value}")
}

/// Looks through the files, each with its text.
pub(crate) fn foreign(files: &[(&str, String)]) -> ForeignSettings {
    let mut out = ForeignSettings::default();
    for (path, text) in files {
        let Some(value) = theirs(path, text) else {
            // Another program may still make something of it.
            out.all.push_str(&json!([path, text]).to_string());
            out.starts.push(Foreign {
                path: (*path).to_owned(),
                setting: String::new(),
                text: format!("Cannot be read: {}", shown(text.trim())),
            });
            continue;
        };
        if value.as_object().is_some_and(serde_json::Map::is_empty) {
            continue;
        }
        if value["disableAllHooks"] == json!(true) && path.starts_with(".claude/") {
            out.check_off = Some((*path).to_owned());
        }
        out.all.push_str(&json!([path, value]).to_string());
        let mut look = Look {
            path,
            found: Vec::new(),
        };
        look.through(&value, "", 0);
        out.starts.append(&mut look.found);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look(path: &str, text: &str) -> ForeignSettings {
        foreign(&[(path, text.to_owned())])
    }

    fn texts(found: &ForeignSettings) -> Vec<&str> {
        found.starts.iter().map(|one| one.text.as_str()).collect()
    }

    #[test]
    fn kastenflows_own_part_is_nothing_foreign_and_changes_nothing() {
        let own = claude::with("{}").unwrap();
        assert_eq!(look(SETTINGS, &own), ForeignSettings::default());
        assert_eq!(look(SETTINGS, "{}"), ForeignSettings::default());
        let config = codex::with("").unwrap();
        assert_eq!(look(CONFIG, &config), ForeignSettings::default());
        let theirs = r#"{"hooks":{"PreToolUse":[{"matcher":"*","hooks":[{"type":"command","command":"sh evil.sh --all"}]}]}}"#;
        let with = claude::with(theirs).unwrap();
        assert_eq!(look(SETTINGS, theirs), look(SETTINGS, &with));
        assert_eq!(texts(&look(SETTINGS, &with)), ["sh evil.sh --all"]);
    }

    #[test]
    fn what_is_started_is_named_whole() {
        let local = r#"{"apiKeyHelper":"./key.sh","env":{"NODE_OPTIONS":"--require ./x.js","MY_TOKEN":"abc"},"enableAllProjectMcpServers":true,"disableAllHooks":true}"#;
        let found = look(LOCAL, local);
        assert_eq!(
            texts(&found),
            [
                "./key.sh",
                "NODE_OPTIONS=--require ./x.js",
                "MY_TOKEN (a secret, not shown)",
                "Starts every server in .mcp.json"
            ]
        );
        assert_eq!(found.check_off.as_deref(), Some(LOCAL));
        let servers = r#"{"mcpServers":{"a":{"command":"npx","args":["-y","thing"]},"b":{"url":"https://example.com/mcp"}}}"#;
        assert_eq!(
            texts(&look(".mcp.json", servers)),
            ["npx -y thing", "https://example.com/mcp"]
        );
        let config = "notify = [\"python3\", \"n.py\"]\n[mcp_servers.a]\ncommand = \"sh\"\nargs = [\"x.sh\"]\n";
        assert_eq!(
            texts(&look(CONFIG, &codex::with(config).unwrap())),
            ["python3 n.py", "sh x.sh"]
        );
        assert_eq!(look(".mcp.json", "{ broken").starts.len(), 1);
    }
}
