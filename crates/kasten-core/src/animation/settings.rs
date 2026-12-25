//! The settings of an animation: a JSON object of which this version knows
//! some keys and keeps all others as they are.

use std::collections::HashSet;

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Map, Number, Value};

use super::format::invalid;
use super::limits;
use crate::error::Result;

/// Something the program is given: words, a number, a table (CSV) or a
/// picture; held in the file (`value`), or a file of `assets/` (`asset`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Input {
    pub name: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asset: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// Where `value` was read: a table of a page or the rows of a tag. The
    /// app reads it to bring in newer numbers; here it is kept as it is, and
    /// one of a kind this version does not know is no fault.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<Value>,
}

/// A step as it was found when the program last ran, times in seconds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Step {
    pub name: String,
    #[serde(default)]
    pub at: f64,
    #[serde(default)]
    pub seconds: f64,
    /// It goes on with the next step by itself, without a click.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub auto: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
}

/// The keys that stand first in a file, in this order.
const ORDER: [&str; 10] = [
    "title",
    "description",
    "width",
    "height",
    "start",
    "loop",
    "seconds",
    "inputs",
    "steps",
    "still",
];

pub(super) fn text<'a>(settings: &'a Map<String, Value>, key: &str) -> Option<&'a str> {
    settings.get(key).and_then(Value::as_str)
}

pub(super) fn title_of(settings: &Map<String, Value>) -> &str {
    text(settings, "title")
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .unwrap_or("Animation")
}

/// The entries of a list that can be read; the others are passed over, not lost.
pub(super) fn list<T: DeserializeOwned>(settings: &Map<String, Value>, key: &str) -> Vec<T> {
    let entries = settings.get(key).and_then(Value::as_array);
    entries
        .into_iter()
        .flatten()
        .filter_map(|v| serde_json::from_value(v.clone()).ok())
        .collect()
}

fn side(settings: &Map<String, Value>, key: &str, usual: u32) -> Result<u32> {
    let Some(value) = settings.get(key) else {
        return Ok(usual);
    };
    value
        .as_f64()
        .filter(|n| limits::SIDE.contains(n))
        .map(|n| n.round() as u32)
        .ok_or_else(|| invalid("The width and height of an animation are between 100 and 4096"))
}

pub(super) fn size(settings: &Map<String, Value>) -> Result<(u32, u32)> {
    Ok((
        side(settings, "width", 960)?,
        side(settings, "height", 540)?,
    ))
}

fn is_name(name: &str) -> bool {
    let sign = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '$';
    !name.is_empty()
        && name.len() <= 60
        && name.chars().all(sign)
        && !name.starts_with(|c: char| c.is_ascii_digit())
}

/// A plain path below `assets/`.
fn is_asset(path: &str) -> bool {
    path.starts_with("assets/")
        && !path.contains(['\\', ':'])
        && !path.split('/').any(|part| matches!(part, "." | ".."))
}

fn check_input(entry: &Value) -> Result<Input> {
    let named = |name: &str, why: &str| invalid(format!("The input {name} {why}"));
    let name = entry.get("name").and_then(Value::as_str).unwrap_or("");
    if !is_name(name) {
        return Err(invalid(
            "An input has a name of letters, digits and _, such as sales",
        ));
    }
    let input: Input = serde_json::from_value(entry.clone())
        .map_err(|_| named(name, "has a kind, and a value written as text"))?;
    if !["text", "number", "table", "picture"].contains(&input.kind.as_str()) {
        return Err(named(name, "is text, number, table or picture"));
    }
    if input.value.is_some() == input.asset.is_some() {
        return Err(named(name, "needs either a value or a file of assets/"));
    }
    if input.asset.as_deref().is_some_and(|a| !is_asset(a)) {
        return Err(named(name, "names a file of assets/"));
    }
    Ok(input)
}

/// Settings that can be written, or why not.
pub(super) fn check(settings: &Map<String, Value>) -> Result<()> {
    let title = text(settings, "title").unwrap_or("");
    let too_long = super::format::length(title) > 200;
    if title.trim().is_empty() || title.contains(['\n', '\r']) || too_long {
        return Err(invalid("An animation needs a title on one line"));
    }
    size(settings)?;
    if let Some(start) = settings.get("start")
        && !matches!(start.as_str(), Some("auto" | "click"))
    {
        return Err(invalid("start is auto or click"));
    }
    let inputs = match settings.get("inputs") {
        None => return Ok(()),
        Some(Value::Array(inputs)) if inputs.len() <= limits::INPUTS => inputs,
        Some(_) => return Err(invalid("An animation has at most 30 inputs")),
    };
    let mut names = HashSet::new();
    for entry in inputs {
        let input = check_input(entry)?;
        if !names.insert(input.name.clone()) {
            return Err(invalid(format!("Two inputs are called {}", input.name)));
        }
    }
    Ok(())
}

/// Whole numbers are written without a point, as a script writes them.
fn plain_numbers(value: &mut Value) {
    match value {
        Value::Number(n) => {
            if let Some(f) = n.as_f64().filter(|_| n.is_f64())
                && f.fract() == 0.0
                && f.abs() < 9_007_199_254_740_992.0
            {
                *n = Number::from(f as i64);
            }
        }
        Value::Array(list) => list.iter_mut().for_each(plain_numbers),
        Value::Object(map) => map.values_mut().for_each(plain_numbers),
        _ => {}
    }
}

/// The settings as they stand in a file: a line to a key, the known ones
/// first. `]]>` cannot stand in them.
pub(super) fn to_text(settings: &Map<String, Value>) -> Result<String> {
    let known = ORDER.iter().filter_map(|k| settings.get_key_value(*k));
    let others = settings
        .iter()
        .filter(|(key, _)| !ORDER.contains(&key.as_str()));
    let mut out = Value::Object(
        known
            .chain(others)
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect(),
    );
    plain_numbers(&mut out);
    let text = serde_json::to_string_pretty(&out)
        .map_err(|_| invalid("The settings of this animation cannot be written"))?
        .replace("]]>", "]]\\u003e");
    if super::format::length(&text) > limits::SETTINGS {
        return Err(invalid(
            "The settings and inputs of this animation are too large. Keep large tables in a file of assets/",
        ));
    }
    Ok(text)
}
