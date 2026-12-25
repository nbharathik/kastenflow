//! Working out what a change of a tag's properties does to every file, before
//! any is written: the plan a person reads and the edits of the op are one.

use std::collections::HashMap;

use serde_json::Value;

use super::super::Kasten;
use super::super::file_edits::FileEdits;
use super::super::saved_searches::{Followed, Search};
use super::super::tag_lists::check_properties;
use super::notes::{Changing, changed, is_empty};
use super::schema::{items, properties, rewritten};
use super::{GoneOption, PropertyChange, PropertyEffect, PropertyReport};
use crate::error::{Error, Result};
use crate::index::parse_query;
use crate::note::NoteMeta;
use crate::tags::convert::Notes;
use crate::tags::follow::{Names, formula, formula_can_name};
use crate::tags::{PropDef, TagSchema, parse_schema};

fn carries(note: &NoteMeta, tag: &str) -> bool {
    note.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
}

/// A template carries the tag for the pages made from it; it is no row.
fn is_row(note: &NoteMeta) -> bool {
    note.kind != "template"
}

fn key_of(item: &Value) -> &str {
    item.get("key").and_then(Value::as_str).unwrap_or("").trim()
}

/// The texts of a value that may be options, in lower case.
fn choices(value: &Value) -> Vec<String> {
    match value {
        Value::Array(items) => items.iter().flat_map(choices).collect(),
        Value::String(s) => vec![s.trim().to_lowercase()],
        Value::Number(n) => vec![n.to_string()],
        _ => Vec::new(),
    }
}

/// The new names a change gives, checked against the tag as it is.
fn names_of(change: &PropertyChange, old: &[PropDef], new: &[PropDef]) -> Result<Names> {
    let mut names = Names::default();
    for renamed in &change.renamed {
        let (from, to) = (renamed.from.trim(), renamed.to.trim());
        if from == to {
            continue;
        }
        if !old.iter().any(|p| p.key == from) || !new.iter().any(|p| p.key == to) {
            return Err(Error::Invalid(format!(
                "“{from}” cannot be renamed to “{to}”: the properties changed meanwhile"
            )));
        }
        if to.contains([':', '#', '\n', '\r']) {
            return Err(Error::Invalid(format!(
                "“{to}” cannot be a property's name: leave out colons and #"
            )));
        }
        names.keys.insert(from.to_owned(), to.to_owned());
    }
    for option in &change.options {
        let (from, to) = (option.from.trim(), option.to.trim());
        if from != to && !from.is_empty() && !to.is_empty() {
            let list = names.options.entry(option.key.trim().to_owned());
            list.or_default().push((from.to_owned(), to.to_owned()));
        }
    }
    Ok(names)
}

/// A formula cannot name every property a tag may have.
fn formulas_can_say(names: &Names, items: &[Value]) -> Result<()> {
    for (from, to) in names.keys.iter().filter(|(_, to)| !formula_can_name(to)) {
        let asks = |name: &str| (name.split('.').any(|part| part == from)).then(String::new);
        let used = items.iter().find(|item| {
            let text = item.get("formula").and_then(Value::as_str);
            text.is_some_and(|text| formula(text, &asks).is_some())
        });
        if let Some(item) = used {
            let by = item
                .get("key")
                .and_then(Value::as_str)
                .unwrap_or("A formula");
            return Err(Error::Invalid(format!(
                "“{by}” works with “{from}”, and a formula cannot name “{to}”: use letters, digits, - and _"
            )));
        }
    }
    Ok(())
}

impl Kasten {
    /// What `change` does to the tag, with the edits it takes in `edits`.
    pub(super) fn work_out_properties(
        &self,
        tag: &str,
        change: &PropertyChange,
        edits: &mut FileEdits,
    ) -> Result<PropertyReport> {
        let tag = tag.trim().trim_start_matches('#').trim();
        check_properties(tag, &without_formulas(&change.properties))?;
        let (path, yaml) = self.tag_file_now(tag)?;
        let schemas = self.tag_schemas()?;
        let old = parse_schema(&path, &yaml)?;
        let asked = parse_schema(&path, &rewritten("", "properties", &[], &change.properties))?;
        let names = names_of(change, &old.properties, &asked.properties)?;
        let everything = self.index().notes()?;
        let tagged: Vec<&NoteMeta> = everything
            .iter()
            .filter(|n| n.kind != crate::note::AUTOMATION && carries(n, tag))
            .collect();

        let mut changing: Vec<Changing> = Vec::new();
        let mut effects: Vec<PropertyEffect> = Vec::new();
        for def in &asked.properties {
            let from = names
                .keys
                .iter()
                .find(|(_, to)| **to == def.key)
                .map_or(&def.key, |(from, _)| from);
            let Some(was) = old.properties.iter().find(|p| p.key == *from) else {
                continue;
            };
            if from == &def.key && was.kind == def.kind && !names.options.contains_key(&def.key) {
                continue;
            }
            changing.push(Changing {
                from: from.clone(),
                kind_was: was.kind.clone(),
                def: def.clone(),
                notes: 0,
                changed: 0,
                unfit: 0,
                examples: Vec::new(),
                clashes: Vec::new(),
                shared: 0,
            });
        }

        let ids = Ids::of(&everything);
        let related = Notes {
            title: &|name| ids.title(name),
            id: &|name| ids.id(name),
        };
        let mut written = 0;
        for note in &tagged {
            if changing.is_empty() || !changing.iter().any(|c| note.props.get(&c.from).is_some()) {
                continue;
            }
            let file = self.vault.path_of(&note.path)?;
            let Some(text) = edits.text(&note.path, &file) else {
                continue;
            };
            let shared = |key: &str| {
                schemas.iter().any(|s| {
                    s.path != path
                        && carries(note, &s.name)
                        && s.properties.iter().any(|p| p.key == key)
                })
            };
            if let Some(after) = changed(note, &text, &mut changing, &names, &related, &shared)? {
                edits.set(&note.path, file, after);
                written += usize::from(is_row(note));
            }
        }

        // The values may have brought options with them.
        let mut wanted = change.properties.clone();
        for c in &changing {
            let asked = asked.properties.iter().find(|p| p.key == c.def.key);
            let had = asked.map_or(0, |p| p.options.len());
            let added = c.def.options[had..].to_vec();
            if !added.is_empty()
                && let Some(item) = wanted.iter_mut().find(|i| key_of(i) == c.def.key)
            {
                item["options"] = Value::from(c.def.options.clone());
            }
            effects.push(PropertyEffect {
                key: c.def.key.clone(),
                was: (c.from != c.def.key).then(|| c.from.clone()),
                type_was: (c.kind_was != c.def.kind).then(|| c.kind_was.clone()),
                notes: c.notes,
                changed: c.changed,
                unfit: c.unfit,
                examples: c.examples.clone(),
                clashes: c.clashes.clone(),
                shared: c.shared,
                added_options: added,
                ..PropertyEffect::default()
            });
        }
        going(&old, &asked, &names, &tagged, &mut effects);

        // The tag's own file.
        let leads_here = |owner: &str, relation: &str, key: &str| {
            leads_to(&everything, &ids, &schemas, (owner, relation), (tag, key))
        };
        formulas_can_say(&names, &wanted)?;
        let was = items(&yaml, "properties");
        let own = |relation: &str| names.keys.keys().any(|key| leads_here(tag, relation, key));
        let (now, mut formulas) = properties(&was, &wanted, &names, &own);
        check_properties(tag, &now)?;
        let mut after = rewritten(&yaml, "properties", &was, &now);
        let old_views = items(&yaml, "views");
        let mut new_views = old_views.clone();
        let mut views = 0;
        for view in &mut new_views {
            views += usize::from(names.view(view));
        }
        after = rewritten(&after, "views", &old_views, &new_views);
        let schema = parse_schema(&path, &after)?;
        edits.set(&path, self.vault.file_of(&path, &[".yaml"])?, after);

        // Formulas of other tags that read this tag's notes through a relation.
        for other in schemas.iter().filter(|s| s.path != path) {
            formulas += self.follow_formulas(other, &names, &leads_here, edits)?;
        }
        let followed = Followed::of(&self.vault, &everything, edits, &mut |kind, search| {
            about(kind, search, tag) && follow(kind, search, &names)
        })?;
        Ok(PropertyReport {
            notes: written,
            properties: effects,
            views,
            formulas,
            collections: followed.collections,
            projects: followed.projects,
            smart_pages: followed.smart,
            schema,
            commit: None,
            undo: None,
        })
    }

    /// The formulas `relation.key` of another tag, where the relation leads to
    /// the tag whose property `key` has a new name.
    fn follow_formulas(
        &self,
        other: &TagSchema,
        names: &Names,
        leads_here: &dyn Fn(&str, &str, &str) -> bool,
        edits: &mut FileEdits,
    ) -> Result<usize> {
        if names.keys.is_empty() || !other.properties.iter().any(|p| p.formula.is_some()) {
            return Ok(0);
        }
        let file = self.vault.file_of(&other.path, &[".yaml"])?;
        let Some(yaml) = edits.text(&other.path, &file) else {
            return Ok(0);
        };
        let now = |name: &str| {
            let (relation, key) = name.split_once('.')?;
            let new = names.keys.get(key).filter(|new| formula_can_name(new))?;
            leads_here(&other.name, relation, key).then(|| format!("{relation}.{new}"))
        };
        let was = items(&yaml, "properties");
        let mut list = was.clone();
        let mut followed = 0;
        for item in &mut list {
            let new = item
                .get("formula")
                .and_then(Value::as_str)
                .and_then(|text| formula(text, &now));
            if let Some(new) = new {
                item["formula"] = Value::String(new);
                followed += 1;
            }
        }
        if followed > 0 {
            edits.set(
                &other.path,
                file,
                rewritten(&yaml, "properties", &was, &list),
            );
        }
        Ok(followed)
    }
}

/// `properties` with formulas as text: they are checked once the names they
/// use have followed.
fn without_formulas(properties: &[Value]) -> Vec<Value> {
    properties
        .iter()
        .map(|item| {
            let mut item = item.clone();
            if item.get("type").and_then(Value::as_str) == Some("formula") {
                item["type"] = Value::from("text");
            }
            item
        })
        .collect()
}

/// The properties and options that go, with how many notes have a value.
fn going(
    old: &TagSchema,
    asked: &TagSchema,
    names: &Names,
    tagged: &[&NoteMeta],
    effects: &mut Vec<PropertyEffect>,
) {
    let having = |key: &str| {
        let has = |n: &&&NoteMeta| is_row(n) && n.props.get(key).is_some_and(|v| !is_empty(v));
        tagged.iter().filter(has).count()
    };
    for was in &old.properties {
        let key = names.keys.get(&was.key).unwrap_or(&was.key);
        let Some(now) = asked.properties.iter().find(|p| p.key == *key) else {
            effects.push(PropertyEffect {
                key: was.key.clone(),
                removed: true,
                notes: having(&was.key),
                ..PropertyEffect::default()
            });
            continue;
        };
        if !matches!(now.kind.as_str(), "select" | "multi_select") {
            continue;
        }
        let renamed = names.options.get(key);
        let gone: Vec<GoneOption> = was
            .options
            .iter()
            .filter(|o| {
                let same = |name: &String| name.to_lowercase() == o.to_lowercase();
                !now.options.iter().any(same)
                    && !renamed.is_some_and(|list| list.iter().any(|(from, _)| same(from)))
            })
            .map(|o| {
                let wanted = o.to_lowercase();
                let has = |n: &&&NoteMeta| {
                    let value = n.props.get(&was.key);
                    is_row(n) && value.is_some_and(|v| choices(v).contains(&wanted))
                };
                GoneOption {
                    name: o.clone(),
                    notes: tagged.iter().filter(has).count(),
                }
            })
            .collect();
        if gone.is_empty() {
            continue;
        }
        match effects.iter_mut().find(|e| e.key == *key && !e.removed) {
            Some(effect) => effect.gone_options = gone,
            None => effects.push(PropertyEffect {
                key: key.clone(),
                notes: having(&was.key),
                gone_options: gone,
                ..PropertyEffect::default()
            }),
        }
    }
}

/// Whether a search kept elsewhere is about the notes of `tag`.
pub(in crate::engine) fn about(kind: Search, search: &Value, tag: &str) -> bool {
    let is = |name: &str| {
        name.trim()
            .trim_start_matches('#')
            .eq_ignore_ascii_case(tag)
    };
    match kind {
        Search::Smart => search.get("tag").and_then(Value::as_str).is_some_and(is),
        Search::Collection | Search::Table => {
            let asked = search
                .get("query")
                .and_then(Value::as_str)
                .is_some_and(|q| parse_query(q).1.tags.iter().any(|t| is(t)));
            // A project's view over its tasks says so instead of filtering by the tag.
            let of_tasks = kind == Search::Table
                && search.get("name").is_some()
                && search.get("of").and_then(Value::as_str) == Some("tasks")
                && is("task");
            asked
                || of_tasks
                || search
                    .get("filter")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .any(|f| {
                        f.get("key").and_then(Value::as_str) == Some("tags")
                            && f.get("op").and_then(Value::as_str) == Some("is")
                            && f.get("value").and_then(Value::as_str).is_some_and(is)
                    })
        }
    }
}

fn follow(kind: Search, search: &mut Value, names: &Names) -> bool {
    let mut changed = names.view(search);
    if kind == Search::Collection
        && let Some(display) = search.get_mut("display")
    {
        changed |= names.view(display);
    }
    changed
}

/// Notes by what a relation may name them with.
pub(in crate::engine) struct Ids<'a> {
    by_name: HashMap<&'a str, &'a NoteMeta>,
    by_title: HashMap<String, Option<&'a NoteMeta>>,
}

impl<'a> Ids<'a> {
    pub fn of(notes: &'a [NoteMeta]) -> Ids<'a> {
        let mut by_name = HashMap::new();
        let mut by_title: HashMap<String, Option<&NoteMeta>> = HashMap::new();
        for note in notes {
            by_name.insert(note.path.as_str(), note);
            if let Some(id) = &note.id {
                by_name.insert(id.as_str(), note);
            }
            if note.kind != "template" {
                by_title
                    .entry(note.title.trim().to_lowercase())
                    .and_modify(|one| *one = None)
                    .or_insert(Some(note));
            }
        }
        Ids { by_name, by_title }
    }

    fn note(&self, name: &str) -> Option<&'a NoteMeta> {
        self.by_name.get(name.trim()).copied()
    }

    fn title(&self, name: &str) -> Option<String> {
        self.note(name).map(|n| n.title.clone())
    }

    /// The id of the one note `name` stands for: by id, path or title.
    fn id(&self, name: &str) -> Option<String> {
        let titled = || self.by_title.get(&name.trim().to_lowercase()).copied()?;
        self.note(name).or_else(titled)?.id.clone()
    }
}

/// Whether the notes that `relation` of the tag `owner` names have their `key`
/// from `tag`. With no such note yet, it does when no other tag has the key.
fn leads_to(
    notes: &[NoteMeta],
    ids: &Ids,
    schemas: &[TagSchema],
    (owner, relation): (&str, &str),
    (tag, key): (&str, &str),
) -> bool {
    let named: Vec<&NoteMeta> = notes
        .iter()
        .filter(|n| carries(n, owner))
        .filter_map(|n| n.props.get(relation))
        .flat_map(|value| match value {
            Value::Array(items) => items.iter().collect::<Vec<_>>(),
            other => vec![other],
        })
        .filter_map(|item| ids.note(item.as_str()?))
        .collect();
    if named.is_empty() {
        // A formula reads no other formula, so one of that name is not meant.
        let holds = |p: &PropDef| p.key == key && p.formula.is_none();
        return !schemas
            .iter()
            .any(|s| !s.name.eq_ignore_ascii_case(tag) && s.properties.iter().any(holds));
    }
    let having = |n: &&&NoteMeta| n.props.get(key).is_some();
    named.iter().any(|n| carries(n, tag)) && !named.iter().filter(having).any(|n| !carries(n, tag))
}
