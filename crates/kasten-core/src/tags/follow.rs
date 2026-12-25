//! What names a property or an option, followed when one gets another name:
//! filters, sorts, groups, columns and calculations of a view, and formulas.
//! Pure functions over the values a file holds; what they do not know stays.

use std::collections::HashMap;

use serde_json::{Map, Value};

use super::formula::lexer::{Token, lex};

/// New names for a tag's properties, and for the options of some of them.
#[derive(Debug, Default)]
pub(crate) struct Names {
    /// Each renamed property with its new name.
    pub keys: HashMap<String, String>,
    /// By the property's new name: options as they were and as they are now.
    pub options: HashMap<String, Vec<(String, String)>>,
}

/// The settings of a view that are the name of one property.
const NAMING: [&str; 6] = ["group_by", "date", "start", "end", "color_by", "value"];

/// What every note has beside its properties, as a view may name it.
const BUILT_IN: [&str; 7] = [
    "title", "created", "updated", "modified", "project", "type", "tags",
];

/// A setting of `view` that names a property that is not among `known`, with
/// that name.
pub(crate) fn unknown_name<'a>(view: &'a Value, known: &[&str]) -> Option<(&'static str, &'a str)> {
    NAMING.iter().find_map(|setting| {
        let key = view.get(setting)?.as_str()?.trim();
        let there = key.is_empty() || BUILT_IN.contains(&key) || known.contains(&key);
        (!there).then_some((*setting, key))
    })
}

impl Names {
    fn key(&self, old: &str) -> Option<&String> {
        self.keys.get(old.trim())
    }

    /// `value` of the property now called `key` with its options under their
    /// new names, a choice named twice kept once; none when it stays as it is.
    pub fn value(&self, key: &str, value: &Value) -> Option<Value> {
        let options = self.options.get(key)?;
        let renamed = |v: &Value| {
            let text = match v {
                Value::String(s) => s.trim().to_lowercase(),
                Value::Number(n) => n.to_string(),
                _ => return None,
            };
            let (_, to) = options.iter().find(|(old, _)| old.to_lowercase() == text)?;
            Some(Value::String(to.clone()))
        };
        let Value::Array(items) = value else {
            return renamed(value).filter(|new| new != value);
        };
        if !items
            .iter()
            .any(|v| renamed(v).is_some_and(|new| new != *v))
        {
            return None;
        }
        let mut out: Vec<Value> = Vec::with_capacity(items.len());
        for item in items {
            let item = renamed(item).unwrap_or_else(|| item.clone());
            if !out.contains(&item) {
                out.push(item);
            }
        }
        Some(Value::Array(out))
    }

    /// A list of `{key, …}`: filters (whose `value` may be an option) or sorts.
    pub fn entries(&self, list: &mut Value) -> bool {
        let mut changed = false;
        for entry in list.as_array_mut().into_iter().flatten() {
            let Some(key) = entry.get("key").and_then(Value::as_str) else {
                continue;
            };
            let now = self.key(key).cloned().unwrap_or_else(|| key.to_owned());
            let value = entry.get("value").and_then(|v| self.value(&now, v));
            if now != key {
                entry["key"] = Value::String(now);
                changed = true;
            }
            if let Some(value) = value {
                entry["value"] = value;
                changed = true;
            }
        }
        changed
    }

    fn list(&self, list: &mut Value) -> bool {
        let mut changed = false;
        for item in list.as_array_mut().into_iter().flatten() {
            if let Some(now) = item.as_str().and_then(|k| self.key(k)) {
                *item = Value::String(now.clone());
                changed = true;
            }
        }
        changed
    }

    fn map(&self, map: &mut Value) -> bool {
        let Some(old) = map.as_object() else {
            return false;
        };
        if !old.keys().any(|k| self.key(k).is_some()) {
            return false;
        }
        // Rebuilt, so that each setting keeps its place.
        let new: Map<String, Value> = old
            .iter()
            .map(|(k, v)| (self.key(k).unwrap_or(k).clone(), v.clone()))
            .collect();
        *map = Value::Object(new);
        true
    }

    /// Everything in a view that names a property or an option.
    pub fn view(&self, view: &mut Value) -> bool {
        let mut changed = false;
        for key in NAMING {
            let now = view
                .get(key)
                .and_then(Value::as_str)
                .and_then(|k| self.key(k))
                .cloned();
            if let Some(now) = now {
                view[key] = Value::String(now);
                changed = true;
            }
        }
        for (part, follow) in [
            ("filter", Names::entries as fn(&Names, &mut Value) -> bool),
            ("sort", Names::entries),
            ("columns", Names::list),
            ("calcs", Names::map),
            ("widths", Names::map),
        ] {
            if let Some(part) = view.get_mut(part) {
                changed |= follow(self, part);
            }
        }
        changed
    }
}

/// `formula` with each name `now` gives another for replaced, and everything
/// else (spaces, text in quotes) as typed; none when nothing changes or it
/// cannot be read.
pub(crate) fn formula(formula: &str, now: &dyn Fn(&str) -> Option<String>) -> Option<String> {
    let tokens = lex(formula).ok()?;
    let chars: Vec<char> = formula.chars().collect();
    let mut out = String::with_capacity(formula.len());
    let mut from = 0;
    for (at, (token, position)) in tokens.iter().enumerate() {
        let Token::Name(name) = token else { continue };
        // A name before a bracket is a function's.
        if matches!(tokens.get(at + 1), Some((Token::Open, _))) {
            continue;
        }
        if let Some(new) = now(name) {
            out.extend(&chars[from..position - 1]);
            out.push_str(&new);
            from = position - 1 + name.chars().count();
        }
    }
    if from == 0 {
        return None;
    }
    out.extend(&chars[from..]);
    Some(out)
}

/// The names of a tag's own formulas: `status`, and the relation of `tasks.points`.
pub(crate) fn own_name(names: &Names, name: &str) -> Option<String> {
    match name.split_once('.') {
        Some((relation, key)) => Some(format!("{}.{key}", names.key(relation)?)),
        None => names.key(name).cloned(),
    }
}

/// Whether a formula can name a property called `key`.
pub(crate) fn formula_can_name(key: &str) -> bool {
    matches!(lex(key).as_deref(), Ok([(Token::Name(name), _), _]) if name == key && !name.contains('.'))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn names() -> Names {
        Names {
            keys: HashMap::from([
                ("status".to_owned(), "state".to_owned()),
                ("a".to_owned(), "b".to_owned()),
                ("b".to_owned(), "a".to_owned()),
            ]),
            options: HashMap::from([(
                "state".to_owned(),
                vec![("Todo".to_owned(), "To do".to_owned())],
            )]),
        }
    }

    #[test]
    fn a_view_follows_and_keeps_what_it_does_not_know() {
        let mut view = json!({
            "name": "status", "type": "table", "group_by": "status", "mine": "status",
            "filter": [{"key": "status", "op": "is", "value": "todo", "note": 1}, {"key": "due", "op": "empty"}],
            "sort": [{"key": "status", "dir": "desc"}], "columns": ["due", "status"],
            "calcs": {"a": "sum", "b": "count"}, "widths": {"title": 200, "status": 90}
        });
        assert!(names().view(&mut view));
        assert_eq!(
            view,
            json!({
                "name": "status", "type": "table", "group_by": "state", "mine": "status",
                "filter": [{"key": "state", "op": "is", "value": "To do", "note": 1}, {"key": "due", "op": "empty"}],
                "sort": [{"key": "state", "dir": "desc"}], "columns": ["due", "state"],
                "calcs": {"b": "sum", "a": "count"}, "widths": {"title": 200, "state": 90}
            })
        );
        assert!(!names().view(&mut json!({"name": "x", "columns": ["due"]})));
    }

    #[test]
    fn options_follow_in_one_value_and_in_a_list() {
        let n = names();
        assert_eq!(n.value("state", &json!("TODO")), Some(json!("To do")));
        assert_eq!(
            n.value("state", &json!(["Todo", "x", "To do"])),
            Some(json!(["To do", "x"]))
        );
        assert_eq!(n.value("state", &json!("Done")), None);
        assert_eq!(n.value("status", &json!("Todo")), None);
    }

    #[test]
    fn a_formula_follows_and_keeps_its_text() {
        let n = names();
        let own = |s: &str| formula(s, &|name| own_name(&n, name));
        assert_eq!(
            own("if_empty( status,  \"status é\")").unwrap(),
            "if_empty( state,  \"status é\")"
        );
        assert_eq!(own("sum(a.status, b)").unwrap(), "sum(b.status, a)");
        assert_eq!(own("count(due)"), None);
        assert!(formula_can_name("next_step") && !formula_can_name("next step"));
    }
}
