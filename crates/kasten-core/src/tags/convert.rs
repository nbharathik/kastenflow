//! A property's values when its type changes: each is written the way the new
//! type holds it when that keeps what it says. One that cannot be is left as
//! the person wrote it and counted, never dropped.

use serde_json::Value;

use super::{PropDef, check};
use crate::days::day_of;

/// The most options a property gets from the values its notes hold.
pub(crate) const MAX_ADDED: usize = 100;

/// What becomes of one value.
#[derive(Debug, PartialEq)]
pub(crate) enum Turned {
    /// It is held as it is.
    Same,
    To(Value),
    /// The new type cannot hold it: it stays as written.
    Unfit,
}

/// How notes and their titles stand for each other, for relations.
pub(crate) struct Notes<'a> {
    pub title: &'a dyn Fn(&str) -> Option<String>,
    /// The id of the one note with this title, id or path.
    pub id: &'a dyn Fn(&str) -> Option<String>,
}

fn one_text(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => Some(s.trim().to_owned()),
        Value::Bool(b) => Some(if *b { "Yes" } else { "No" }.to_owned()),
        Value::Number(n) => Some(match n.as_f64() {
            Some(f) if f.fract() == 0.0 && f.abs() < 1e15 => format!("{f:.0}"),
            _ => n.to_string(),
        }),
        _ => None,
    }
}

/// The parts of a value: a list's items, or text cut at its commas.
fn parts(value: &Value, cut: bool) -> Option<Vec<String>> {
    match value {
        Value::Array(items) => items.iter().map(one_text).collect(),
        Value::String(s) if cut => Some(s.split([',', ';']).map(str::to_owned).collect()),
        other => one_text(other).map(|text| vec![text]),
    }
    .map(|list| {
        let mut out: Vec<String> = Vec::new();
        for item in list {
            let item = item.trim();
            if !item.is_empty() && !out.iter().any(|o| o.eq_ignore_ascii_case(item)) {
                out.push(item.to_owned());
            }
        }
        out
    })
}

fn yes_or_no(text: &str) -> Option<bool> {
    match text.trim().to_lowercase().as_str() {
        "yes" | "y" | "true" | "done" | "x" | "1" | "on" => Some(true),
        "no" | "n" | "false" | "0" | "off" => Some(false),
        _ => None,
    }
}

/// `text` as one of the options, which it joins when it is not there yet.
fn option(def: &mut PropDef, text: &str) -> Option<String> {
    let known = def
        .options
        .iter()
        .find(|o| o.to_lowercase() == text.to_lowercase());
    if let Some(known) = known {
        return Some(known.clone());
    }
    if def.options.len() >= MAX_ADDED {
        return None;
    }
    def.options.push(text.to_owned());
    Some(text.to_owned())
}

/// `value`, held by a property of type `from` until now, as `def` holds it.
/// Options it needs are added to `def`.
pub(crate) fn turn(value: &Value, from: &str, def: &mut PropDef, notes: &Notes) -> Turned {
    let related = |v: &Value| {
        let Some(list) = parts(v, false) else {
            return v.clone();
        };
        let named = list
            .into_iter()
            .map(|item| Value::String((notes.title)(&item).unwrap_or(item)));
        Value::Array(named.collect())
    };
    // A relation's ids mean nothing in another type: its titles do.
    let shown = if from == "relation" && def.kind != "relation" {
        related(value)
    } else {
        value.clone()
    };
    let to = match def.kind.as_str() {
        "text" => match &shown {
            Value::Array(_) => parts(&shown, false).map(|list| Value::String(list.join(", "))),
            other => one_text(other).map(Value::String),
        },
        "multi_select" => parts(&shown, from == "text").and_then(|list| {
            list.iter()
                .map(|item| option(def, item).map(Value::String))
                .collect::<Option<Vec<_>>>()
                .map(Value::Array)
        }),
        "select" => match parts(&shown, false) {
            Some(list) if list.len() == 1 => option(def, &list[0]).map(Value::String),
            _ => None,
        },
        "relation" => parts(&shown, false).and_then(|list| {
            list.iter()
                .map(|item| (notes.id)(item).map(Value::String))
                .collect::<Option<Vec<_>>>()
                .map(Value::Array)
        }),
        "checkbox" => match &shown {
            Value::Bool(_) => Some(shown.clone()),
            other => one_text(other)
                .and_then(|text| yes_or_no(&text))
                .map(Value::Bool),
        },
        "number" => match &shown {
            Value::Bool(b) => Some(Value::from(u8::from(*b))),
            Value::Array(items) if items.len() == 1 => check(def, &items[0]).ok(),
            other => check(def, other).ok(),
        },
        // A day written inside a list of one, or with a time after it, is one.
        "date" => {
            let one = match &shown {
                Value::Array(items) if items.len() == 1 => &items[0],
                other => other,
            };
            one.as_str()
                .filter(|s| day_of(s).is_some())
                .and_then(|_| check(def, one).ok())
        }
        // Worked out when rows are read; what the notes hold is not used.
        "formula" => None,
        _ => check(def, &shown).ok(),
    };
    match to {
        Some(to) if to == *value => Turned::Same,
        Some(to) => Turned::To(to),
        None => Turned::Unfit,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn turned(value: Value, from: &str, to: &str) -> (Turned, Vec<String>) {
        let mut def = PropDef {
            key: "k".to_owned(),
            kind: to.to_owned(),
            options: vec!["Todo".to_owned()],
            formula: None,
        };
        let notes = Notes {
            title: &|id| (id == "A").then(|| "Plan".to_owned()),
            id: &|name| matches!(name, "A" | "Plan").then(|| "A".to_owned()),
        };
        (turn(&value, from, &mut def, &notes), def.options)
    }

    #[test]
    fn a_value_says_the_same_in_its_new_type() {
        for (value, from, to, want) in [
            (json!(5.0), "number", "text", json!("5")),
            (json!(true), "checkbox", "text", json!("Yes")),
            (json!(["a", "b"]), "multi_select", "text", json!("a, b")),
            (
                json!(["A", "gone"]),
                "relation",
                "text",
                json!("Plan, gone"),
            ),
            (json!(" 12 "), "text", "number", json!(12)),
            (json!("Done"), "text", "checkbox", json!(true)),
            (json!("Todo"), "select", "multi_select", json!(["Todo"])),
            (
                json!("todo; b, B"),
                "text",
                "multi_select",
                json!(["Todo", "b"]),
            ),
            (json!(["b"]), "multi_select", "select", json!("b")),
            (json!("Plan"), "text", "relation", json!(["A"])),
        ] {
            assert_eq!(
                turned(value, from, to).0,
                Turned::To(want),
                "{from} to {to}"
            );
        }
        assert_eq!(turned(json!("x"), "url", "text").0, Turned::Same);
        assert_eq!(
            turned(json!("Blocked"), "text", "select").1,
            ["Todo", "Blocked"]
        );
    }

    #[test]
    fn what_a_type_cannot_hold_is_said_to_be_unfit() {
        for (value, from, to) in [
            (json!("many"), "text", "number"),
            (json!("soon"), "text", "date"),
            (json!("maybe"), "text", "checkbox"),
            (json!(["a", "b"]), "multi_select", "select"),
            (json!("No such page"), "text", "relation"),
            (json!("x"), "text", "formula"),
            (json!("x"), "text", "url"),
        ] {
            assert_eq!(turned(value, from, to).0, Turned::Unfit, "{from} to {to}");
        }
    }
}
