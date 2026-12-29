//! One note's values under a tag's changed properties.

use serde_json::{Map, Value};

use super::KeptValue;
use crate::error::Result;
use crate::frontmatter::{join, split, still_readable};
use crate::note::NoteMeta;
use crate::ops::eol_of;
use crate::props::{props_of, rename_props, set_props};
use crate::tags::PropDef;
use crate::tags::convert::{Notes, Turned, turn};
use crate::tags::follow::Names;

/// One property that changes: its name and type until now, and what it is.
pub(super) struct Changing {
    pub from: String,
    pub kind_was: String,
    pub def: PropDef,
    pub notes: usize,
    pub changed: usize,
    pub unfit: usize,
    pub examples: Vec<KeptValue>,
    pub clashes: Vec<String>,
    pub shared: usize,
}

/// How many values that stay as they are a report names.
const EXAMPLES: usize = 3;

pub(super) fn is_empty(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(s) => s.trim().is_empty(),
        Value::Array(items) => items.is_empty(),
        _ => false,
    }
}

/// Which of the renames can be made in a note that holds `props`: not onto a
/// name that has another value, unless that value moves away itself.
fn free(props: &Map<String, Value>, changing: &[Changing]) -> Vec<bool> {
    let renames = |c: &Changing| c.from != c.def.key && props.contains_key(&c.from);
    let mut moves: Vec<bool> = changing.iter().map(renames).collect();
    loop {
        let stuck = (0..changing.len()).find(|&i| {
            let to = &changing[i].def.key;
            let vacated = (0..changing.len()).any(|j| moves[j] && changing[j].from == *to);
            moves[i] && !vacated && props.get(to).is_some_and(|v| !is_empty(v))
        });
        match stuck {
            Some(i) => moves[i] = false,
            None => return moves,
        }
    }
}

/// The note's text with its values under the new names, options and types;
/// none when nothing in it changes. `shared` says whether another tag of the
/// note has a property of that name. What happened is counted in `changing`.
pub(super) fn changed(
    note: &NoteMeta,
    text: &str,
    changing: &mut [Changing],
    names: &Names,
    notes: &Notes,
    shared: &dyn Fn(&str) -> bool,
) -> Result<Option<String>> {
    let parts = split(text);
    let props = props_of(parts.prefix);
    let moves = free(&props, changing);
    // A template is changed too; it is no row, so it is not counted.
    let row = note.kind != "template";
    let one = usize::from(row);
    let mut renames: Vec<(String, String)> = Vec::new();
    let mut cleared = Map::new();
    let mut sets = Map::new();
    for (at, change) in changing.iter_mut().enumerate() {
        let Some(value) = props.get(&change.from) else {
            continue;
        };
        let empty = is_empty(value);
        let renamed = change.from != change.def.key;
        if !empty {
            change.notes += one;
        }
        if renamed && !moves[at] {
            if !empty && row {
                change.clashes.push(note.title.clone());
            }
            continue;
        }
        let key = change.def.key.clone();
        if renamed {
            if shared(&change.from) {
                change.shared += one;
                sets.insert(key.clone(), value.clone());
            } else {
                // An empty value in the way goes with its line.
                if props.contains_key(&key) && !changing_from(&renames, &key) {
                    cleared.insert(key.clone(), Value::Null);
                }
                renames.push((change.from.clone(), key.clone()));
            }
        }
        if empty {
            continue;
        }
        let option = names.value(&key, value);
        let current = option.as_ref().unwrap_or(value);
        let turned = if change.kind_was == change.def.kind {
            Turned::Same
        } else {
            turn(current, &change.kind_was, &mut change.def, notes)
        };
        let new = match turned {
            Turned::To(new) => Some(new),
            Turned::Same => option,
            Turned::Unfit => {
                change.unfit += one;
                if row && change.examples.len() < EXAMPLES {
                    change.examples.push(KeptValue {
                        path: note.path.clone(),
                        title: note.title.clone(),
                        value: value.clone(),
                    });
                }
                option
            }
        };
        if renamed || new.is_some() {
            change.changed += one;
        }
        if let Some(new) = new {
            sets.insert(key, new);
        }
    }
    // One that another rename leaves is not in the way.
    cleared.retain(|key, _| !renames.iter().any(|(from, _)| from == key));
    if renames.is_empty() && sets.is_empty() {
        return Ok(None);
    }
    let eol = eol_of(text);
    let mut prefix = parts.prefix.to_owned();
    if !cleared.is_empty() {
        prefix = set_props(&prefix, &cleared, eol)?;
    }
    if !renames.is_empty() {
        prefix = rename_props(&prefix, &renames, eol);
    }
    if !sets.is_empty() {
        prefix = set_props(&prefix, &sets, eol)?;
    }
    still_readable(parts.prefix, &prefix)?;
    let after = join(&prefix, parts.body, eol);
    Ok((after != text).then_some(after))
}

fn changing_from(renames: &[(String, String)], key: &str) -> bool {
    renames.iter().any(|(from, _)| from == key)
}
