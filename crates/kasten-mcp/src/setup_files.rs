//! `kasten-mcp --setup <app> --write` and `--remove`: puts KastenFlow's entry
//! into an app's own settings file, or takes it out again. The file is the
//! person's and may hold much else, so only the bytes of our entry change:
//! JSON is edited in place (`json_entry`), and Codex' TOML through a parser that
//! keeps comments and order. A file that cannot be read is left alone, and the
//! person is told what to paste instead.

use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use toml_edit::{Array, DocumentMut, Item, Table, value};

use crate::json_entry::{self, Entry};
use crate::setup::{Server, Target};

/// Our name in every app's list of servers.
const NAME: &str = "kasten";
/// The key of that list in the JSON files.
const LIST: &str = "mcpServers";
/// The same in Codex' settings.
const CODEX_LIST: &str = "mcp_servers";

/// What an entry says when the app reaches KastenFlow over HTTP. An entry that starts a program has none of it: with
/// both, an app refuses the entry or takes the wrong half.
const OF_HTTP: [&str; 11] = [
    "url",
    "serverUrl",
    "httpUrl",
    "type",
    "transport",
    "headers",
    "http_headers",
    "env_http_headers",
    "bearer_token",
    "bearer_token_env_var",
    "auth",
];

/// What is to be done with the entry.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Doing {
    Write,
    Remove,
}

/// Where the settings of an app are looked for: folders of the person's account, given so that tests use their own.
pub(crate) struct Places {
    pub home: PathBuf,
    /// Where apps keep their settings: `~/Library/Application Support`, `%APPDATA%`, `~/.config`.
    pub settings: PathBuf,
    /// `CODEX_HOME`, when it is set.
    pub codex: Option<PathBuf>,
}

impl Places {
    pub(crate) fn of_this_computer() -> Option<Places> {
        let var = |name: &str| {
            std::env::var_os(name)
                .filter(|v| !v.is_empty())
                .map(PathBuf::from)
        };
        let home = var("HOME").or_else(|| var("USERPROFILE"))?;
        let settings = if cfg!(target_os = "macos") {
            home.join("Library/Application Support")
        } else if cfg!(windows) {
            var("APPDATA").unwrap_or_else(|| home.join("AppData/Roaming"))
        } else {
            var("XDG_CONFIG_HOME").unwrap_or_else(|| home.join(".config"))
        };
        Some(Places {
            codex: var("CODEX_HOME"),
            home,
            settings,
        })
    }

    /// The settings file of `target`; none for one that keeps no file of its own to write in.
    pub(crate) fn file(&self, target: Target) -> Option<PathBuf> {
        match target {
            Target::ClaudeDesktop => Some(self.settings.join("Claude/claude_desktop_config.json")),
            Target::Cursor => Some(self.home.join(".cursor/mcp.json")),
            Target::Codex => Some(
                self.codex
                    .clone()
                    .unwrap_or_else(|| self.home.join(".codex"))
                    .join("config.toml"),
            ),
            Target::ClaudeCode | Target::Http => None,
        }
    }
}

/// The app's name, as its maker writes it.
fn app(target: Target) -> &'static str {
    match target {
        Target::ClaudeCode => "Claude Code",
        Target::ClaudeDesktop => "Claude Desktop",
        Target::Codex => "Codex",
        Target::Cursor => "Cursor",
        Target::Http => "the app",
    }
}

/// JSON settings with our entry in the object called `list`, or out of it; none when that is how they are already.
pub fn json_with(text: &str, list: &str, entry: Option<&Value>) -> Result<Option<String>, String> {
    let blank = text.trim().is_empty();
    let root: Value = if blank {
        json!({})
    } else {
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?
    };
    if !root.is_object() || root.get(list).is_some_and(|servers| !servers.is_object()) {
        return Err(format!("“{list}” in it is not a list of servers"));
    }
    let old = root.get(list).and_then(|servers| servers.get(NAME));
    let Some(entry) = entry else {
        return match old {
            Some(_) => json_entry::edit(text, list, NAME, Entry::Remove).map(Some),
            None => Ok(None),
        };
    };
    // What the person added to our entry (a time limit, tools they allowed) stays.
    let mut wanted = old
        .filter(|old| old.is_object())
        .cloned()
        .unwrap_or(json!({}));
    if entry.get("command").is_some()
        && let Some(wanted) = wanted.as_object_mut()
    {
        wanted.retain(|key, value| value == "stdio" || !OF_HTTP.contains(&key.as_str()));
    }
    for (key, value) in entry.as_object().into_iter().flatten() {
        wanted[key] = value.clone();
    }
    if old == Some(&wanted) {
        return Ok(None);
    }
    if blank {
        let whole = json!({ list: { NAME: wanted } });
        let text = serde_json::to_string_pretty(&whole).map_err(|e| e.to_string())?;
        return Ok(Some(format!("{text}\n")));
    }
    json_entry::edit(text, list, NAME, Entry::Set(&wanted)).map(Some)
}

/// `written` with the line ends its lines had in `text`; a new line ends as the first one there does. (The parser writes
/// every line end as `\n`.)
fn with_line_ends(written: &str, text: &str) -> String {
    let parts = |line: &'_ str| {
        let bare = line.trim_end_matches(['\r', '\n']).len();
        (line[..bare].to_owned(), line[bare..].to_owned())
    };
    let old: Vec<(String, String)> = text.split_inclusive('\n').map(parts).collect();
    let usual = old.first().map_or("\n", |(_, end)| end.as_str());
    let usual = if usual.is_empty() { "\n" } else { usual };
    let mut at = 0;
    let mut out = String::with_capacity(written.len() + 64);
    for line in written.split_inclusive('\n') {
        let (bare, end) = parts(line);
        out.push_str(&bare);
        if end.is_empty() {
            continue;
        }
        match old[at..].iter().position(|(known, _)| *known == bare) {
            Some(skipped) => {
                at += skipped + 1;
                let end = old[at - 1].1.as_str();
                out.push_str(if end.is_empty() { usual } else { end });
            }
            None => out.push_str(usual),
        }
    }
    out
}

/// What `edit` makes of a TOML file; none when that is what it says already.
fn toml_edited(
    text: &str,
    edit: impl FnOnce(&mut DocumentMut) -> Result<(), String>,
) -> Result<Option<String>, String> {
    let mut doc: DocumentMut = text.parse().map_err(|e| format!("{e}"))?;
    edit(&mut doc)?;
    let written = with_line_ends(&doc.to_string(), text);
    Ok((written != text).then_some(written))
}

/// Codex' settings with our entry in; none when it is there already.
fn toml_set(text: &str, server: &Server, vault: &str) -> Result<Option<String>, String> {
    toml_edited(text, |doc| {
        let list = doc.entry(CODEX_LIST).or_insert_with(|| {
            // Only its entries have a heading: `[mcp_servers.kasten]`.
            let mut table = Table::new();
            table.set_implicit(true);
            Item::Table(table)
        });
        let not_a_list = || format!("“{CODEX_LIST}” in it is not a list of servers");
        let list = list.as_table_like_mut().ok_or_else(not_a_list)?;
        let ours = list
            .entry(NAME)
            .or_insert_with(|| Item::Table(Table::new()))
            .as_table_like_mut()
            .ok_or_else(not_a_list)?;
        for key in OF_HTTP {
            ours.remove(key);
        }
        let mut args = Array::new();
        for arg in &server.args {
            args.push(arg.as_str());
        }
        ours.insert("command", value(server.command.as_str()));
        ours.insert("args", value(args));
        let env = ours
            .entry("env")
            .or_insert_with(|| Item::Table(Table::new()))
            .as_table_like_mut()
            .ok_or_else(not_a_list)?;
        env.insert("KASTEN_VAULT", value(vault));
        Ok(())
    })
}

/// Codex' settings without our entry; none when it is not there.
fn toml_removed(text: &str) -> Result<Option<String>, String> {
    let mut there = false;
    let without = toml_edited(text, |doc| {
        there = doc
            .get_mut(CODEX_LIST)
            .and_then(Item::as_table_like_mut)
            .and_then(|list| list.remove(NAME))
            .is_some();
        Ok(())
    })?;
    Ok(without.filter(|_| there))
}

/// The settings with the entry written or removed; none when nothing is to be changed.
fn changed(
    target: Target,
    doing: Doing,
    text: &str,
    server: &Server,
    vault: &str,
) -> Result<Option<String>, String> {
    match (target, doing) {
        (Target::Codex, Doing::Write) => toml_set(text, server, vault),
        (Target::Codex, Doing::Remove) => toml_removed(text),
        (_, Doing::Write) => {
            let config = crate::setup::mcp_config(server, vault);
            json_with(text, LIST, Some(&config[LIST][NAME]))
        }
        (_, Doing::Remove) => json_with(text, LIST, None),
    }
}

/// Writes the whole file beside the old one and puts it in its place, so a crash leaves the old or the new. A file that is a
/// link (settings kept in a folder of their own) is written where it leads, and keeps who may read it.
fn put(file: &Path, text: &str) -> Result<(), String> {
    let real = std::fs::canonicalize(file).unwrap_or_else(|_| file.to_path_buf());
    let folder = real.parent().ok_or("it has no folder")?;
    std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let mut name = real.file_name().unwrap_or_default().to_owned();
    name.push(format!(".{}.tmp", std::process::id()));
    let temp = folder.join(name);
    let written = std::fs::write(&temp, text)
        .and_then(|()| match std::fs::metadata(&real) {
            Ok(old) => std::fs::set_permissions(&temp, old.permissions()),
            Err(_) => Ok(()),
        })
        .and_then(|()| kasten_core::in_use::rename(&temp, &real));
    written.map_err(|err| {
        let _ = std::fs::remove_file(&temp);
        err.to_string()
    })
}

/// Writes or removes the entry for `target`: what was done, in a sentence, or why not.
pub(crate) fn run(
    places: &Places,
    target: Target,
    doing: Doing,
    server: &Server,
    vault: &str,
) -> Result<String, String> {
    let app = app(target);
    let Some(file) = places.file(target) else {
        return Err(match (target, doing) {
            (Target::ClaudeCode, Doing::Write) => format!(
                "Claude Code keeps its own list of servers. Add KastenFlow to it with this line:\n{}",
                crate::setup::claude_code(server, vault)
            ),
            (Target::ClaudeCode, Doing::Remove) => "Claude Code keeps its own list of servers. Take KastenFlow off it with this line:\nclaude mcp remove --scope user kasten".to_owned(),
            _ => "There is no file to write for http: --setup http says what to do".to_owned(),
        });
    };
    let shown = file.display();
    let text = match std::fs::read_to_string(&file) {
        Ok(text) => text,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(err) => {
            return Err(format!(
                "{shown} could not be read: {err}. Nothing was changed"
            ));
        }
    };
    let changed = changed(target, doing, &text, server, vault).map_err(|why| {
        format!(
            "{shown} could not be read as {app}'s settings ({}). Nothing was changed. `--setup` without --write prints what to put in it by hand",
            why.trim().trim_end_matches('.')
        )
    })?;
    let Some(new) = changed else {
        return Ok(match doing {
            Doing::Write => {
                format!("{app} is connected to this vault already. Nothing was changed in {shown}")
            }
            Doing::Remove => format!("KastenFlow is not in {shown}. Nothing was changed"),
        });
    };
    put(&file, &new).map_err(|err| format!("{shown} could not be written: {err}"))?;
    Ok(match doing {
        Doing::Write => format!(
            "{app} is connected to {vault}. The entry “{NAME}” is in {shown}; the rest of the file is as it was. Close {app} completely and start it again"
        ),
        Doing::Remove => format!(
            "KastenFlow is out of {shown}; the rest of the file is as it was. Your notes are untouched. Start {app} again"
        ),
    })
}

#[cfg(test)]
#[path = "setup_files_tests.rs"]
mod tests;
