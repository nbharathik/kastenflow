//! The keys each kind of start and step may have. A key this version does not
//! know is refused by its name.

use serde_json::Value;

type Kinds = [(&'static str, &'static [&'static str])];

pub(super) const STARTS: [(&str, &[&str]); 4] = [
    ("time", &["every", "days", "day", "at"]),
    ("button", &[]),
    ("capture", &[]),
    ("tag", &["tag"]),
];

pub(super) const STEPS: [(&str, &[&str]); 7] = [
    ("add-tag", &["tag"]),
    ("remove-tag", &["tag"]),
    ("move", &["project"]),
    ("journal", &["text"]),
    ("create", &["template", "title", "project"]),
    ("fill", &["what", "into"]),
    ("ask", &["engine", "provider", "model"]),
];

/// Refuses `value` unless its `kind` is one of `kinds` and it has no key that
/// kind does not have. `what` names it in the sentence.
pub(super) fn known(value: &Value, kinds: &Kinds, what: &str) -> Result<(), String> {
    let kind = value.get("kind").and_then(Value::as_str);
    let (Some(map), Some(kind)) = (value.as_object(), kind) else {
        return Err(format!("{what} has no kind"));
    };
    let Some((_, keys)) = kinds.iter().find(|(name, _)| *name == kind) else {
        let names: Vec<&str> = kinds.iter().map(|(name, _)| *name).collect();
        return Err(format!(
            "{what} says “{kind}”, which this version does not know: it is one of {}",
            names.join(", ")
        ));
    };
    match map
        .keys()
        .find(|key| *key != "kind" && !keys.contains(&key.as_str()))
    {
        Some(key) => Err(format!(
            "{what} has “{key}”, which this version does not know for {kind}"
        )),
        None => Ok(()),
    }
}
