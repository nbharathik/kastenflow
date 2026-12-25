//! Links in a page's properties (`area: "[[Health]]"`), kept going where they
//! went like the ones in its text.

use std::collections::HashMap;

use serde_json::Value;

use super::keep::keep_links;
use super::{Directory, Place, parts, scan, title_key};
use crate::frontmatter::read_map;

/// Whether a link in `props` names `key`, a title or path as links match it.
pub(crate) fn names(props: &Value, key: &str) -> bool {
    match props {
        Value::String(text) => scan::link_spans(text)
            .into_iter()
            .any(|span| title_key(parts(&text[span]).target) == key),
        Value::Array(items) => {
            if let Some(title) = bare(items) {
                return title_key(parts(title).target) == key;
            }
            items.iter().any(|v| names(v, key))
        }
        Value::Object(map) => map.values().any(|v| names(v, key)),
        _ => false,
    }
}

/// The inner text of `[[Title]]` without quotation marks, which YAML reads as
/// a list in a list.
fn bare(items: &[Value]) -> Option<&str> {
    let [Value::Array(inner)] = items else {
        return None;
    };
    let [Value::String(title)] = inner.as_slice() else {
        return None;
    };
    Some(title)
}

/// Every note's links before and after an op, and what moved in it.
pub(super) struct Change<'a> {
    pub before: &'a Directory<'a>,
    pub after: &'a Directory<'a>,
    pub moved: &'a HashMap<String, String>,
}

impl Change<'_> {
    fn text(&self, text: &str, was: Place, now: Place) -> Option<String> {
        if !text.contains("[[") {
            return None;
        }
        keep_links(text, self.before, self.after, self.moved, was, now)
    }

    /// `value` with its links kept; None when none of them changes.
    fn value(&self, value: &Value, was: Place, now: Place) -> Option<Value> {
        match value {
            Value::String(text) => self.text(text, was, now).map(Value::String),
            Value::Array(items) => {
                if let Some(title) = bare(items) {
                    let kept = self.text(&format!("[[{title}]]"), was, now)?;
                    let kept = kept.trim_start_matches("[[").trim_end_matches("]]");
                    return Some(Value::from(vec![vec![kept]]));
                }
                let kept: Vec<Option<Value>> =
                    items.iter().map(|v| self.value(v, was, now)).collect();
                kept.iter().any(Option::is_some).then(|| {
                    let both = kept.into_iter().zip(items);
                    Value::Array(both.map(|(k, v)| k.unwrap_or_else(|| v.clone())).collect())
                })
            }
            Value::Object(map) => {
                let mut out = map.clone();
                let mut changed = false;
                for (key, value) in map {
                    if let Some(kept) = self.value(value, was, now) {
                        out.insert(key.clone(), kept);
                        changed = true;
                    }
                }
                changed.then_some(Value::Object(out))
            }
            _ => None,
        }
    }

    /// The page's properties with their links kept, None when nothing
    /// changes. An error when the new link cannot stand where the old one
    /// did, as a title with a quotation mark in quoted text: then the file
    /// would hold something else than the link, so it is left as it is.
    pub fn prefix(&self, prefix: &str, was: Place, now: Place) -> Result<Option<String>, ()> {
        let Some(text) = self.text(prefix, was, now) else {
            return Ok(None);
        };
        let Ok(map) = read_map(prefix) else {
            return Ok(None);
        };
        let Some(wanted) = self.value(&Value::Object(map), was, now) else {
            return Ok(None);
        };
        match read_map(&text) {
            Ok(map) if wanted.as_object() == Some(&map) => Ok(Some(text)),
            _ => Err(()),
        }
    }
}
