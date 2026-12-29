//! `.claude/settings.json`, which may hold settings of the person's own:
//! KastenFlow adds the entries that lack and later takes out those alone.

use serde_json::ser::{PrettyFormatter, Serializer};
use serde_json::{Map, Value, json};

use super::block::{bom, line_break};
use super::rules::{ALLOWED, HOOK, NO_DELETING, NO_EDITS, NO_GIT};

const BYPASS: &str = "disableBypassPermissionsMode";
const EVENT: &str = "PreToolUse";

type Object = Map<String, Value>;

fn denied() -> Vec<String> {
    let git = |shell: &str| NO_GIT.map(|command| format!("{shell}({command})"));
    [NO_EDITS]
        .into_iter()
        .chain(NO_DELETING)
        .map(str::to_owned)
        .chain(git("Bash"))
        .chain(git("PowerShell"))
        .collect()
}

fn allowed() -> Vec<String> {
    ALLOWED.map(str::to_owned).to_vec()
}

fn hook() -> Value {
    json!({ "matcher": "*", "hooks": [{ "type": "command", "command": HOOK, "timeout": 30 }] })
}

fn is_hook(entry: &Value) -> bool {
    entry["command"].as_str().map(str::trim) == Some(HOOK)
}

fn holds_hook(group: &Value) -> bool {
    group["hooks"]
        .as_array()
        .is_some_and(|hooks| hooks.iter().any(is_hook))
}

/// The settings in `text`; an empty file has none. None when it does not read.
fn read(text: &str) -> Option<Object> {
    let (_, text) = bom(text);
    if text.trim().is_empty() {
        return Some(Object::new());
    }
    match serde_json::from_str(text) {
        Ok(Value::Object(map)) => Some(map),
        _ => None,
    }
}

/// `map` as text, indented and ended as `like` is.
fn write(map: &Object, like: &str) -> String {
    let (mark, like) = bom(like);
    let indent: String = like
        .lines()
        .skip(1)
        .find(|line| !line.trim().is_empty() && line.starts_with([' ', '\t']))
        .map(|line| {
            line.chars()
                .take_while(|c| matches!(c, ' ' | '\t'))
                .collect()
        })
        .unwrap_or_else(|| "  ".to_owned());
    let mut out = Vec::new();
    let mut to =
        Serializer::with_formatter(&mut out, PrettyFormatter::with_indent(indent.as_bytes()));
    // Writing plain JSON values to memory has nothing that can fail.
    let _ = serde::Serialize::serialize(map, &mut to);
    let mut text = String::from_utf8(out).unwrap_or_default();
    if like.trim().is_empty() || like.ends_with('\n') {
        text.push('\n');
    }
    format!("{mark}{}", text.replace('\n', line_break(like)))
}

/// The object or list `key` of `map`, made when it is not there; None when it is something else.
fn object<'a>(map: &'a mut Object, key: &str) -> Option<&'a mut Object> {
    map.entry(key).or_insert_with(|| json!({})).as_object_mut()
}

fn list<'a>(map: &'a mut Object, key: &str) -> Option<&'a mut Vec<Value>> {
    map.entry(key).or_insert_with(|| json!([])).as_array_mut()
}

fn add(list: &mut Vec<Value>, entries: Vec<String>) {
    for entry in entries {
        if !list.iter().any(|there| there.as_str() == Some(&entry)) {
            list.push(Value::String(entry));
        }
    }
}

/// Whether KastenFlow's entries, or some of them, are in the settings.
pub(super) fn is_in(text: &str) -> bool {
    read(text).is_some_and(|map| {
        let hooked = map
            .get("hooks")
            .and_then(|hooks| hooks[EVENT].as_array())
            .is_some_and(|groups| groups.iter().any(holds_hook));
        let allows = map
            .get("permissions")
            .and_then(|permissions| permissions["allow"].as_array())
            .is_some_and(|all| all.iter().any(|one| one.as_str() == Some(ALLOWED[0])));
        hooked || allows
    })
}

/// The settings with KastenFlow's entries; None when the file does not read as settings.
pub(super) fn with(text: &str) -> Option<String> {
    let before = read(text)?;
    let mut map = before.clone();
    let permissions = object(&mut map, "permissions")?;
    add(list(permissions, "allow")?, allowed());
    add(list(permissions, "deny")?, denied());
    permissions.insert(BYPASS.to_owned(), json!("disable"));
    let groups = list(object(&mut map, "hooks")?, EVENT)?;
    if !groups.contains(&hook()) {
        for group in groups.iter_mut().filter(|group| holds_hook(group)) {
            drop_hook(group);
        }
        groups.retain(|group| group["hooks"].as_array().is_none_or(|h| !h.is_empty()));
        groups.push(hook());
    }
    Some(if map == before {
        text.to_owned()
    } else {
        write(&map, text)
    })
}

fn drop_hook(group: &mut Value) {
    if let Some(hooks) = group["hooks"].as_array_mut() {
        hooks.retain(|entry| !is_hook(entry));
    }
}

/// The entries of `first`, the person's file before KastenFlow wrote into it, in one list.
fn entries(first: Option<&Object>, key: &str) -> Vec<Value> {
    first
        .and_then(|map| map.get("permissions"))
        .and_then(|permissions| permissions[key].as_array())
        .cloned()
        .unwrap_or_default()
}

fn drop_empty(map: &mut Object, key: &str) {
    let empty = match map.get(key) {
        Some(Value::Array(list)) => list.is_empty(),
        Some(Value::Object(inner)) => inner.is_empty(),
        _ => false,
    };
    if empty {
        map.shift_remove(key);
    }
}

/// The settings without KastenFlow's entries: empty when nothing else was in
/// them, None when the file does not read. `first` is the person's file as it
/// was before, when it is known: what they had themselves stays.
pub(super) fn without(text: &str, first: Option<&str>) -> Option<String> {
    if let Some(first) = first
        && with(first).as_deref() == Some(text)
    {
        return Some(first.to_owned());
    }
    let before = read(text)?;
    let mut map = before.clone();
    let had = first.and_then(read);
    if let Some(Value::Object(permissions)) = map.get_mut("permissions") {
        for (key, ours) in [("allow", allowed()), ("deny", denied())] {
            let theirs = entries(had.as_ref(), key);
            if let Some(Value::Array(list)) = permissions.get_mut(key) {
                list.retain(|one| {
                    theirs.contains(one) || !ours.iter().any(|o| one.as_str() == Some(o))
                });
            }
            drop_empty(permissions, key);
        }
        let theirs = had
            .as_ref()
            .and_then(|map| map.get("permissions"))
            .and_then(|permissions| permissions.get(BYPASS));
        match theirs {
            Some(value) => {
                permissions.insert(BYPASS.to_owned(), value.clone());
            }
            None => {
                permissions.shift_remove(BYPASS);
            }
        }
    }
    drop_empty(&mut map, "permissions");
    if let Some(Value::Object(hooks)) = map.get_mut("hooks") {
        if let Some(Value::Array(groups)) = hooks.get_mut(EVENT) {
            groups.retain_mut(|group| {
                let ours = holds_hook(group);
                drop_hook(group);
                !ours || group["hooks"].as_array().is_some_and(|h| !h.is_empty())
            });
        }
        drop_empty(hooks, EVENT);
    }
    drop_empty(&mut map, "hooks");
    Some(if map == before {
        text.to_owned()
    } else if map.is_empty() && had.is_none() {
        String::new()
    } else {
        write(&map, text)
    })
}

/// The settings for a copy of the vault the agent may edit freely: only
/// git's history stays closed. For safe mode.
pub(super) fn for_copy(text: &str) -> Option<String> {
    let mut map = read(text)?;
    let closed = |entry: &Value| {
        entry
            .as_str()
            .is_some_and(|one| one == NO_EDITS || NO_DELETING.contains(&one))
    };
    list(object(&mut map, "permissions")?, "deny")?.retain(|entry| !closed(entry));
    Some(write(&map, text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn in_a_copy_files_are_open_and_history_is_not() {
        let text = for_copy(&with("{}").unwrap()).unwrap();
        assert!(!text.contains(NO_EDITS) && !text.contains("Bash(rm *)"));
        assert!(text.contains("Bash(git reset *)") && text.contains(HOOK));
    }
}
