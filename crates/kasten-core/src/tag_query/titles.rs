//! The titles of the notes that relations name: a relation holds ids, and a
//! person filters and sorts by what they read.

use std::borrow::Cow;
use std::collections::HashMap;

use serde_json::Value;

use crate::engine::Kasten;
use crate::error::Result;
use crate::note::NoteMeta;
use crate::tags::{PropDef, TagSchema};

/// Titles by note id and by path.
#[derive(Debug, Default)]
pub struct Titles(HashMap<String, String>);

impl Titles {
    pub fn of(notes: &[NoteMeta]) -> Titles {
        let mut out = HashMap::with_capacity(notes.len() * 2);
        for note in notes {
            let title = super::shown_title(note);
            if let Some(id) = &note.id {
                out.insert(id.clone(), title.to_owned());
            }
            out.insert(note.path.clone(), title.to_owned());
        }
        Titles(out)
    }

    /// `value` as it is read: a relation's notes by title, one that names no
    /// note as written, and any other property's value as it is.
    pub(super) fn shown<'a>(&self, value: &'a Value, def: Option<&PropDef>) -> Cow<'a, Value> {
        if self.0.is_empty() || def.is_none_or(|d| d.kind != "relation") {
            return Cow::Borrowed(value);
        }
        let named = |v: &Value| match v.as_str().and_then(|s| self.0.get(s.trim())) {
            Some(title) => Value::String(title.clone()),
            None => v.clone(),
        };
        Cow::Owned(match value {
            Value::Array(items) => Value::Array(items.iter().map(named).collect()),
            other => named(other),
        })
    }
}

/// Whether a filter or sort of `view` is about one of the schema's relations.
fn asks_for_titles(view: &Value, schema: &TagSchema) -> bool {
    ["filter", "sort"]
        .iter()
        .filter_map(|part| view.get(*part)?.as_array())
        .flatten()
        .filter_map(|entry| entry.get("key")?.as_str())
        .any(|key| {
            schema
                .properties
                .iter()
                .any(|p| p.key == key && p.kind == "relation")
        })
}

impl Kasten {
    /// The rows a view shows, as the app shows them: relations are filtered
    /// and sorted by the titles of the notes they name.
    pub fn view_rows(
        &self,
        notes: Vec<NoteMeta>,
        view: &Value,
        schema: Option<&TagSchema>,
    ) -> Result<Vec<NoteMeta>> {
        let titles = if schema.is_some_and(|s| asks_for_titles(view, s)) {
            Titles::of(&self.list()?)
        } else {
            Titles::default()
        };
        Ok(super::apply_view_among(notes, view, schema, &titles))
    }
}
