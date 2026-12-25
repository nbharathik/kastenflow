//! The file of an automation: reading, checking and writing it. What does
//! not read exactly as this version knows it is refused with a sentence and
//! never runs: a key passed over in silence could be the one that held it
//! back.

use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use super::keys::{STARTS, STEPS, known};
use super::{Draft, KIND, Limits, Step, When};
use crate::frontmatter::{
    join, read_map, set_key, set_key_raw, split, yaml_flow_scalar, yaml_scalar,
};

pub use super::check::check;

/// The longest file that is read: far past any prompt.
const MOST_BYTES: usize = 64 * 1024;

/// One file in `automations/` that says it is an automation.
#[derive(Debug, Clone, PartialEq)]
pub struct AutomationFile {
    pub path: String,
    pub id: Option<String>,
    pub hash: String,
    pub title: String,
    /// What it says, or why it cannot run.
    pub draft: Result<Draft, String>,
}

/// What a file says, checked. The error is a sentence for the person.
pub fn read(text: &str) -> Result<Draft, String> {
    if text.len() > MOST_BYTES {
        return Err("The file is too long: an automation is at most 64 KB".to_owned());
    }
    let parts = split(text);
    let keys = keys_of(parts.prefix)?;
    if keys.get("type").and_then(Value::as_str) != Some(KIND) {
        return Err(format!("The top of the file should say type: {KIND}"));
    }
    let steps = steps_of(&keys)?;
    let asks = steps.iter().any(|step| matches!(step, Step::Ask { .. }));
    let draft = Draft {
        title: title_of(&keys)?,
        when: when_of(&keys)?,
        steps,
        // Without an agent the text is only the person's own notes on it.
        prompt: if asks {
            prompt_in(parts.body)
        } else {
            String::new()
        },
        limits: limits_of(&keys)?,
        without_review: review_of(&keys)?,
    };
    check(&draft)?;
    Ok(draft)
}

fn keys_of(prefix: &str) -> Result<Map<String, Value>, String> {
    read_map(prefix).map_err(|err| format!("The top of the file cannot be read: {err}"))
}

fn prompt_in(body: &str) -> String {
    body.trim().replace("\r\n", "\n")
}

fn title_of(keys: &Map<String, Value>) -> Result<String, String> {
    match keys.get("title") {
        Some(Value::String(title)) if !title.trim().is_empty() => Ok(title.trim().to_owned()),
        Some(Value::Number(title)) => Ok(title.to_string()),
        _ => Err("It needs a title".to_owned()),
    }
}

fn typed<T: DeserializeOwned>(value: &Value, what: &str) -> Result<T, String> {
    serde_json::from_value(value.clone()).map_err(|err| format!("{what} cannot be read: {err}"))
}

fn when_of(keys: &Map<String, Value>) -> Result<When, String> {
    let when = keys
        .get("when")
        .ok_or("It does not say when it starts (when)")?;
    known(when, &STARTS, "What starts it (when)")?;
    typed(when, "What starts it (when)")
}

fn steps_of(keys: &Map<String, Value>) -> Result<Vec<Step>, String> {
    let Some(Value::Array(steps)) = keys.get("do") else {
        return Err("It does not say what it does: do is a list of steps".to_owned());
    };
    steps
        .iter()
        .enumerate()
        .map(|(at, step)| {
            let what = format!("Step {}", at + 1);
            known(step, &STEPS, &what)?;
            typed(step, &what)
        })
        .collect()
}

fn limits_of(keys: &Map<String, Value>) -> Result<Limits, String> {
    match keys.get("limits") {
        None => Ok(Limits::default()),
        Some(limits) => typed(limits, "Its limits"),
    }
}

/// Whether it writes at once: only the plain word `false` says so.
fn review_of(keys: &Map<String, Value>) -> Result<bool, String> {
    match keys.get("review") {
        None => Ok(false),
        Some(Value::Bool(review)) => Ok(!review),
        Some(_) => Err("review is true or false".to_owned()),
    }
}

/// A new file for a draft. (`check` it first.)
pub fn write(draft: &Draft, id: &str, created: &str) -> String {
    let mut prefix = String::from("---\n---\n");
    let mut put = |key: &str, value: &str| prefix = set_raw(&prefix, key, Some(value), "\n");
    put("id", &yaml_scalar(id));
    put("type", KIND);
    put("title", &yaml_scalar(draft.title.trim()));
    put("when", &when_yaml(&draft.when));
    put("do", &steps_yaml(&draft.steps, "\n"));
    if draft.limits != Limits::default() {
        put("limits", &limits_yaml(&draft.limits));
    }
    if draft.without_review {
        put("review", "false");
    }
    put("created", &yaml_scalar(created));
    let prompt = prompt_in(&draft.prompt);
    if prompt.is_empty() {
        prefix
    } else {
        format!("{prefix}\n{prompt}\n")
    }
}

/// The file with only what differs from the draft written anew: every other
/// line, comment and key stays byte for byte. A file whose lines cannot be
/// told apart safely is refused rather than guessed at.
pub fn change(old: &str, draft: &Draft) -> crate::Result<String> {
    let bad = crate::Error::Invalid;
    check(draft).map_err(bad)?;
    let parts = split(old);
    let eol = crate::ops::eol_of(old);
    let keys = keys_of(parts.prefix)
        .map_err(|why| bad(format!("{why}. Mend it in a text editor first")))?;
    let mut prefix = parts.prefix.to_owned();
    if keys.get("type").and_then(Value::as_str) != Some(KIND) {
        prefix = set_key(&prefix, "type", Some(KIND), eol);
    }
    if title_of(&keys).as_deref() != Ok(draft.title.trim()) {
        prefix = set_key(&prefix, "title", Some(draft.title.trim()), eol);
    }
    if when_of(&keys).as_ref() != Ok(&draft.when) {
        prefix = set_raw(&prefix, "when", Some(&when_yaml(&draft.when)), eol);
    }
    if steps_of(&keys).as_ref() != Ok(&draft.steps) {
        prefix = set_raw(&prefix, "do", Some(&steps_yaml(&draft.steps, eol)), eol);
    }
    if limits_of(&keys) != Ok(draft.limits) {
        prefix = set_raw(&prefix, "limits", Some(&limits_yaml(&draft.limits)), eol);
    }
    if review_of(&keys) != Ok(draft.without_review) {
        let review = draft.without_review.then_some("false");
        prefix = set_raw(&prefix, "review", review, eol);
    }
    let text = join(&prefix, &body_with(parts.body, draft, eol), eol);
    let meant = Draft {
        title: draft.title.trim().to_owned(),
        prompt: prompt_in(&draft.prompt),
        ..draft.clone()
    };
    match read(&text) {
        Ok(got) if got == meant => Ok(text),
        _ => Err(bad(
            "This file is written in a way that cannot be changed here without losing something in it. Change it in a text editor"
                .to_owned(),
        )),
    }
}

/// The body with the draft's prompt in the old one's place. Without an agent
/// what is written there stays: it is the person's.
fn body_with(body: &str, draft: &Draft, eol: &str) -> String {
    let prompt = prompt_in(&draft.prompt);
    if draft.asks().is_none() || prompt == prompt_in(body) {
        return body.to_owned();
    }
    let prompt = prompt.replace('\n', eol);
    let old = body.trim();
    if old.is_empty() {
        return format!("{eol}{prompt}{eol}");
    }
    let start = body.len() - body.trim_start().len();
    format!("{}{prompt}{}", &body[..start], &body[start + old.len()..])
}

/// `set_key_raw`, where a value that begins on the next line leaves no space
/// after its key.
fn set_raw(prefix: &str, key: &str, value: Option<&str>, eol: &str) -> String {
    let set = set_key_raw(prefix, key, value, eol);
    set.replace(&format!("{key}: {eol}  - "), &format!("{key}:{eol}  - "))
}

fn when_yaml(when: &When) -> String {
    flow(&json(when), &["kind", "every", "days", "day", "at"])
}

/// One step a line.
fn steps_yaml(steps: &[Step], eol: &str) -> String {
    let first = ["kind", "what", "template", "title", "engine", "provider"];
    steps
        .iter()
        .map(|step| format!("{eol}  - {}", flow(&json(step), &first)))
        .collect()
}

fn limits_yaml(limits: &Limits) -> String {
    let order = ["turns", "minutes", "tokens", "dollars", "runs-a-day"];
    flow(&json(limits), &order)
}

fn json(value: &impl serde::Serialize) -> Value {
    serde_json::to_value(value).unwrap_or_default()
}

/// `value` as YAML on one line, with the keys named in `first` first.
fn flow(value: &Value, first: &[&str]) -> String {
    match value {
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            let place = |key: &str| first.iter().position(|f| *f == key).unwrap_or(first.len());
            keys.sort_by_key(|key| place(key));
            let pairs: Vec<String> = keys
                .into_iter()
                .map(|key| match (&map[key], key.as_str()) {
                    // `16:00` bare is a number to older readers of YAML.
                    (at @ Value::String(_), "at") => format!("{key}: {at}"),
                    (value, _) => format!("{key}: {}", flow(value, first)),
                })
                .collect();
            format!("{{{}}}", pairs.join(", "))
        }
        Value::Array(items) => {
            let items: Vec<String> = items.iter().map(|item| flow(item, first)).collect();
            format!("[{}]", items.join(", "))
        }
        Value::String(text) => yaml_flow_scalar(text),
        other => other.to_string(),
    }
}
