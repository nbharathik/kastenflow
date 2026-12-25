//! The order of a view's rows. Each row's values are read once into keys and
//! only the keys are compared, so a long table sorts quickly. What a property
//! cannot hold (a word in a number property, a day that is none, an option
//! that is gone) comes after what it can, and rows without a value last,
//! whichever way the view is sorted. The app does the same (`features/tags/sort.ts`).

use std::cmp::Ordering;
use std::collections::HashMap;

use serde_json::Value;

use super::{Titles, as_number, day_of, first_text, is_empty, truthy, value_of};
use crate::days;
use crate::natural::NaturalKey;
use crate::note::NoteMeta;
use crate::tags::{PropDef, TagSchema};

/// What a value is compared by.
#[derive(Debug, PartialEq)]
enum By {
    Nothing,
    Number(f64),
    /// A moment, or the place of an option in its list.
    Place(u64, NaturalKey),
    Text(NaturalKey),
}

/// One value of one row: whether the property can hold it (0), cannot (1) or
/// has none (2), and what it is compared by.
struct Key(u8, By);

impl Key {
    fn text(place: u8, text: &str) -> Key {
        Key(place, By::Text(NaturalKey::of(text)))
    }

    fn of(note: &NoteMeta, key: &str, def: Option<&PropDef>, titles: &Titles) -> Key {
        let value = value_of(note, key);
        let kind = def.map(|d| d.kind.as_str()).unwrap_or(match key {
            "modified" => "number",
            "created" | "updated" => "stamp",
            _ => "text",
        });
        // An unticked box is a value: it says no.
        if kind == "checkbox" {
            return Key(0, By::Number(f64::from(u8::from(truthy(&value)))));
        }
        if is_empty(&value) {
            return Key(2, By::Nothing);
        }
        match kind {
            "number" | "formula" => match as_number(&value) {
                Some(n) => Key(0, By::Number(n)),
                None => Key::text(1, &first_text(&value)),
            },
            // Stamps written in different places are in order as moments.
            "stamp" => {
                let text = first_text(&value);
                match days::moment(value.as_str()) {
                    0 => Key::text(1, &text),
                    at => Key(0, By::Place(at, NaturalKey::of(&text))),
                }
            }
            "date" => Key::text(u8::from(day_of(&value).is_none()), &first_text(&value)),
            "select" => {
                let text = first_text(&value);
                let options = def.map_or(&[][..], |d| d.options.as_slice());
                match options.iter().position(|o| o.to_lowercase() == text) {
                    Some(at) => Key(0, By::Place(at as u64, NaturalKey::of(&text))),
                    None => Key::text(1, &text),
                }
            }
            _ => Key::text(0, &first_text(&titles.shown(&value, def))),
        }
    }

    fn cmp(&self, other: &Key, desc: bool) -> Ordering {
        if self.0 != other.0 {
            return self.0.cmp(&other.0);
        }
        let order = match (&self.1, &other.1) {
            (By::Number(a), By::Number(b)) => a.total_cmp(b),
            (By::Place(a, x), By::Place(b, y)) => a.cmp(b).then_with(|| x.cmp(y)),
            (By::Text(a), By::Text(b)) => a.cmp(b),
            _ => Ordering::Equal,
        };
        if desc { order.reverse() } else { order }
    }
}

/// Each id of the view's `order` with its place; none without a usable list.
fn by_hand(view: &Value) -> Option<HashMap<&str, usize>> {
    let ids = view.get("order")?.as_array().filter(|o| !o.is_empty())?;
    let mut places = HashMap::with_capacity(ids.len());
    for id in ids.iter().filter_map(Value::as_str) {
        let next = places.len();
        places.entry(id).or_insert(next);
    }
    Some(places)
}

/// `notes` in the view's order: its `sort` list, else the order a person put
/// the rows in by hand, with the others after them; titles break ties.
pub(super) fn sorted(
    notes: Vec<NoteMeta>,
    view: &Value,
    schema: Option<&TagSchema>,
    titles: &Titles,
) -> Vec<NoteMeta> {
    let empty = Vec::new();
    let sorts: Vec<(&str, bool, Option<&PropDef>)> = view
        .get("sort")
        .and_then(Value::as_array)
        .unwrap_or(&empty)
        .iter()
        .filter_map(|s| {
            let key = s.get("key")?.as_str()?;
            let desc = s.get("dir").and_then(Value::as_str) == Some("desc");
            let def = schema.and_then(|s| s.properties.iter().find(|p| p.key == key));
            Some((key, desc, def))
        })
        .collect();
    let places = if sorts.is_empty() {
        by_hand(view)
    } else {
        None
    };
    // The rows with what they are compared by.
    let mut rows: Vec<(usize, Vec<Key>, NaturalKey, NoteMeta)> = notes
        .into_iter()
        .map(|note| {
            let place = places
                .as_ref()
                .and_then(|p| p.get(note.id.as_deref()?).copied())
                .unwrap_or(usize::MAX);
            let keys = sorts
                .iter()
                .map(|(key, _, def)| Key::of(&note, key, *def, titles))
                .collect();
            let title = NaturalKey::of(super::shown_title(&note));
            (place, keys, title, note)
        })
        .collect();
    rows.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| {
                sorts
                    .iter()
                    .zip(a.1.iter().zip(&b.1))
                    .map(|((_, desc, _), (x, y))| x.cmp(y, *desc))
                    .find(|order| *order != Ordering::Equal)
                    .unwrap_or(Ordering::Equal)
            })
            .then_with(|| a.2.cmp(&b.2))
            .then_with(|| a.3.path.cmp(&b.3.path))
    });
    rows.into_iter().map(|(_, _, _, note)| note).collect()
}
