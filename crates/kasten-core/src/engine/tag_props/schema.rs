//! The tag's own file with its new properties, and its views and formulas
//! following the new names. A line that says the same as before stays as it
//! was written.

use serde_json::{Map, Value};

use crate::loose::Loose;
use crate::tag_yaml::{add_list_items, replace_list_item, set_items, set_list};
use crate::tags::follow::{Names, formula, own_name};

/// The items of a top-level list, as written; none when there is no such list.
pub(in crate::engine) fn items(yaml: &str, key: &str) -> Vec<Value> {
    serde_saphyr::from_str::<Loose>(yaml)
        .ok()
        .and_then(|Loose(value)| value.get(key)?.as_array().cloned())
        .unwrap_or_default()
}

fn text(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_owned()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn options(item: &Value) -> Vec<String> {
    let list = item.get("options").and_then(Value::as_array);
    list.into_iter()
        .flatten()
        .filter_map(|o| text(Some(o)))
        .collect()
}

/// `old` (as written, with keys only another tool knows) saying what `new` does.
fn overlaid(old: Option<&Value>, new: &Value) -> Value {
    let Some(old) = old.filter(|o| o.is_object()) else {
        return new.clone();
    };
    let mut out: Map<String, Value> = old.as_object().cloned().unwrap_or_default();
    for key in ["key", "type", "options", "formula"] {
        let default = (key == "type").then(|| "text".to_owned());
        let same = match key {
            "options" => options(old) == options(new),
            _ => text(old.get(key)).or(default.clone()) == text(new.get(key)).or(default),
        };
        if same {
            continue;
        }
        match new.get(key) {
            Some(Value::Array(list)) if list.is_empty() => {
                out.shift_remove(key);
            }
            Some(value) if !value.is_null() => {
                out.insert(key.to_owned(), value.clone());
            }
            _ => {
                out.shift_remove(key);
            }
        }
    }
    // What the caller sends besides is set as it is.
    for (key, value) in new.as_object().into_iter().flatten() {
        if !["key", "type", "options", "formula"].contains(&key.as_str()) {
            out.insert(key.clone(), value.clone());
        }
    }
    Value::Object(out)
}

/// The list `key` of `yaml` made to hold `new`: only the lines of items that
/// changed where that can be done, else the whole list.
pub(in crate::engine) fn rewritten(yaml: &str, key: &str, old: &[Value], new: &[Value]) -> String {
    if old == new {
        return yaml.to_owned();
    }
    if old.len() == new.len() {
        let mut out = Some(yaml.to_owned());
        for (at, (was, now)) in old.iter().zip(new).enumerate() {
            if was != now {
                out = out.and_then(|text| replace_list_item(&text, key, at, now));
            }
        }
        if let Some(out) = out {
            return out;
        }
    }
    // New ones at the end leave the lines before them alone.
    if !old.is_empty()
        && new.starts_with(old)
        && let Some(out) = add_list_items(yaml, key, &new[old.len()..])
    {
        return out;
    }
    // Lines that lean on one another (an anchor and what names it) may not
    // read the same apart: then the whole list is written.
    set_items(yaml, key, old, new)
        .filter(|out| items(out, key) == new)
        .unwrap_or_else(|| set_list(yaml, key, new))
}

/// The properties to write: each of `new` over the lines it has now, its
/// formula following `names`, and entries that are no properties kept.
/// Returns them with how many formulas followed.
pub(in crate::engine) fn properties(
    old: &[Value],
    new: &[Value],
    names: &Names,
    leads_here: &dyn Fn(&str) -> bool,
) -> (Vec<Value>, usize) {
    let mut followed = 0;
    let mut out: Vec<Value> = new
        .iter()
        .map(|item| {
            let key = text(item.get("key")).unwrap_or_default();
            let was = names
                .keys
                .iter()
                .find(|(_, to)| **to == key)
                .map_or(key.as_str(), |(from, _)| from.as_str());
            let old = old
                .iter()
                .find(|o| text(o.get("key")).as_deref() == Some(was));
            let mut item = overlaid(old, item);
            let now = |name: &str| followed_name(names, name, leads_here);
            if let Some(text) = item.get("formula").and_then(Value::as_str)
                && let Some(new) = formula(text, &now)
            {
                item["formula"] = Value::String(new);
                followed += 1;
            }
            item
        })
        .collect();
    out.extend(old.iter().filter(|o| text(o.get("key")).is_none()).cloned());
    (out, followed)
}

/// A name in one of the tag's own formulas: `relation.key` follows both parts
/// when the relation leads to notes of this tag.
fn followed_name(names: &Names, name: &str, leads_here: &dyn Fn(&str) -> bool) -> Option<String> {
    let first = own_name(names, name);
    let Some((relation, key)) = name.split_once('.') else {
        return first;
    };
    let Some(key) = names.keys.get(key).filter(|_| leads_here(relation)) else {
        return first;
    };
    let relation = names.keys.get(relation).map_or(relation, String::as_str);
    Some(format!("{relation}.{key}"))
}
