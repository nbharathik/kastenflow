//! A tag database's views and properties, saved into the tag's YAML by
//! rewriting only that list (tag_yaml.rs). A person's view changes are batched
//! like typing; a property change commits at once, since values are checked
//! against it.

use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use serde_json::Value;

use super::tag_props::schema;
use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::frontmatter::yaml_scalar;
use crate::history::Actor;
use crate::slug::slugify;
use crate::tag_yaml::set_list;
use crate::tags::follow::Names;
use crate::tags::{KINDS, TagSchema, VIEW_KINDS, parse_schema};
use crate::time::Instant;

fn text_of<'a>(item: &'a Value, key: &str) -> Option<&'a str> {
    item.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

/// The text of a tag's file, or how a new one begins.
fn text_or_new(file: &Path, name: &str) -> Result<String> {
    match fs::read_to_string(file) {
        Ok(text) => Ok(text),
        Err(err) if err.kind() == ErrorKind::NotFound => {
            Ok(format!("name: {}\n", yaml_scalar(name)))
        }
        Err(err) => Err(err.into()),
    }
}

/// Whether a tag database shows a view: a mapping with a name and a type
/// it knows. Others, written by another tool, are kept as they are.
pub(super) fn shown(view: &Value) -> bool {
    view.is_object()
        && text_of(view, "name").is_some()
        && view
            .get("type")
            .and_then(Value::as_str)
            .is_some_and(|kind| VIEW_KINDS.contains(&kind))
}

pub(super) fn check_views(tag: &str, views: &[Value]) -> Result<()> {
    let bad = |why: String| Error::Invalid(format!("Views of “{tag}”: {why}"));
    let mut names: Vec<String> = Vec::new();
    for view in views {
        if !view.is_object() {
            return Err(bad("each view must be a mapping".into()));
        }
        let name = text_of(view, "name").ok_or_else(|| bad("each view needs a name".into()))?;
        let kind = view.get("type").and_then(Value::as_str).unwrap_or("");
        if !VIEW_KINDS.contains(&kind) {
            return Err(bad(format!(
                "“{name}” has an unknown type “{kind}”; the view types are {}",
                VIEW_KINDS.join(", ")
            )));
        }
        crate::tags::sub_items::check_view(view).map_err(bad)?;
        crate::tags::entries::check_view(view).map_err(bad)?;
        crate::tags::view_order::check_view(view).map_err(bad)?;
        let lower = name.to_lowercase();
        if names.contains(&lower) {
            return Err(bad(format!("two views are called “{name}”")));
        }
        names.push(lower);
    }
    Ok(())
}

/// `view` without the settings a stored view has just so: they are not this
/// change's to answer for.
fn only_new(view: &Value, stored: &[Value]) -> Value {
    let mut out = view.clone();
    let Some(map) = out.as_object_mut() else {
        return out;
    };
    map.retain(|key, value| {
        ["name", "type", "start"].contains(&key.as_str())
            || !stored.iter().any(|v| v.get(key) == Some(value))
    });
    if let Some(calcs) = map.get_mut("calcs").and_then(Value::as_object_mut) {
        calcs.retain(|key, fun| {
            !stored
                .iter()
                .any(|v| v.get("calcs").and_then(|c| c.get(key)) == Some(fun))
        });
    }
    out
}

/// `only_new` for a chart, whose measure and value go together: a value that
/// stands serves a new measure, and a measure left without one is looked at.
fn new_in_chart(view: &Value, stored: &[Value]) -> Value {
    let mut out = only_new(view, stored);
    let set = |v: &Value, key: &str| v.get(key).is_some_and(|x| !x.is_null());
    let measure = view.get("measure").cloned().unwrap_or(Value::Null);
    let known = measure
        .as_str()
        .is_some_and(|m| crate::tags::chart::MEASURES.contains(&m.trim()));
    if let Some(map) = out.as_object_mut().filter(|_| known) {
        if !set(view, "value") {
            map.insert("measure".to_owned(), measure);
        } else if !map.contains_key("value") {
            map.remove("measure");
        }
    }
    out
}

/// `views` with those of `old` a tag database does not show, each where it
/// was in the list.
fn with_unshown(views: &[Value], old: &[Value]) -> Vec<Value> {
    let mut out = views.to_vec();
    for (at, view) in old.iter().enumerate().filter(|(_, v)| !shown(v)) {
        out.insert(at.min(out.len()), view.clone());
    }
    out
}

pub(super) fn check_properties(tag: &str, properties: &[Value]) -> Result<()> {
    let bad = |why: String| Error::Invalid(format!("Properties of “{tag}”: {why}"));
    let mut keys: Vec<&str> = Vec::new();
    for prop in properties {
        if !prop.is_object() {
            return Err(bad("each property must be a mapping".into()));
        }
        let key = text_of(prop, "key").ok_or_else(|| bad("each property needs a key".into()))?;
        let kind = prop.get("type").and_then(Value::as_str).unwrap_or("text");
        if !KINDS.contains(&kind) {
            return Err(bad(format!("“{key}” has an unknown type “{kind}”")));
        }
        if let Some(options) = prop.get("options") {
            let names = options
                .as_array()
                .is_some_and(|o| o.iter().all(|v| v.is_string() || v.is_number()));
            if !names {
                return Err(bad(format!(
                    "the options of “{key}” must be a list of names"
                )));
            }
        }
        if keys.contains(&key) {
            return Err(bad(format!("two properties are called “{key}”")));
        }
        keys.push(key);
    }
    crate::tags::formula::check_list(properties).map_err(bad)?;
    Ok(())
}

impl Kasten {
    /// Timeline views read the tag's date and choice properties, and table and
    /// chart views group and calculate by them; they are checked against the tag's
    /// schema as it is saved.
    fn check_timelines(&self, tag: &str, views: &[Value]) -> Result<()> {
        let of_kind = |kind: &'static str| {
            views
                .iter()
                .filter(move |v| v.get("type").and_then(Value::as_str) == Some(kind))
        };
        if ["timeline", "table", "chart"]
            .iter()
            .all(|kind| of_kind(kind).next().is_none())
        {
            return Ok(());
        }
        let schemas = self.tag_schemas()?;
        let known = schemas.iter().find(|s| s.name.eq_ignore_ascii_case(tag));
        let props: &[crate::tags::PropDef] = known.map_or(&[], |s| s.properties.as_slice());
        // A setting saved as it already is stays, even when a property it
        // names has gone since (the properties are changed on their own and
        // do not look at views) or a newer version wrote it: only what is new
        // is checked, so a stale setting never blocks saving another.
        let stored: &[Value] = known.map_or(&[], |s| s.views.as_slice());
        let kind_of = |key: &str| props.iter().find(|p| p.key == key).map(|p| p.kind.as_str());
        for view in of_kind("timeline") {
            let start = view.get("start");
            let stands = stored.iter().any(|v| v.get("start") == start);
            let stood = start.and_then(Value::as_str).filter(|_| stands);
            let kind_of = |key: &str| {
                if stood.is_some_and(|s| s.trim() == key) {
                    return Some("date");
                }
                kind_of(key)
            };
            crate::tags::timeline::check_view(&only_new(view, stored), &kind_of)
                .map_err(|why| Error::Invalid(format!("Views of “{tag}”: {why}")))?;
        }
        for view in of_kind("table") {
            crate::tags::table_options::check_view(&only_new(view, stored), &kind_of)
                .map_err(|why| Error::Invalid(format!("Views of “{tag}”: {why}")))?;
        }
        for view in of_kind("chart").filter(|v| !stored.contains(v)) {
            crate::tags::chart::check_view(&new_in_chart(view, stored), &kind_of)
                .map_err(|why| Error::Invalid(format!("Views of “{tag}”: {why}")))?;
        }
        Ok(())
    }

    /// Replaces the views a tag database shows in the tag's YAML. The views it
    /// does not show (another tool's, or of a kind a newer version has) stay
    /// where they are, sent along or not, and so does the rest of the file as
    /// written; makes the file for a tag that has none.
    pub fn set_tag_views(
        &self,
        actor: &Actor,
        tag: &str,
        views: &[Value],
        now: Instant,
    ) -> Result<TagSchema> {
        let name = tag.trim().trim_start_matches('#').trim();
        let schemas = self.tag_schemas()?;
        let known = schemas.iter().find(|s| s.name.eq_ignore_ascii_case(name));
        let stored = known.map_or(&[][..], |s| &s.views);
        let ours: Vec<Value> = views
            .iter()
            .filter(|view| shown(view) || !stored.contains(view))
            .cloned()
            .collect();
        let views = &ours[..];
        let checked: Vec<Value> = views.iter().map(|v| only_new(v, stored)).collect();
        check_views(name, &checked)?;
        self.check_timelines(name, views)?;
        // An agent changes the views of a tag that has a schema; making the
        // schema is `update_tag_schema`, which waits for review.
        if actor.is_agent() {
            self.tag_views_refusals(name, views)?;
        }
        self.set_tag_list(actor, name, "views", views, true, now)
    }

    /// Replaces a tag's properties the same way.
    pub fn set_tag_properties(
        &self,
        actor: &Actor,
        tag: &str,
        properties: &[Value],
        now: Instant,
    ) -> Result<TagSchema> {
        let name = tag.trim().trim_start_matches('#').trim();
        check_properties(name, properties)?;
        self.set_tag_list(actor, name, "properties", properties, false, now)
    }

    /// The file whose name is this tag, whatever it is called, or the one it
    /// would get.
    pub(super) fn tag_path(&self, name: &str) -> Result<String> {
        if !name.chars().any(char::is_alphanumeric) {
            return Err(Error::Invalid(format!("Not a tag name: “{name}”")));
        }
        let known = self
            .tag_schemas()?
            .into_iter()
            .find(|s| s.name.eq_ignore_ascii_case(name));
        Ok(known.map_or_else(|| format!("tags/{}.yaml", slugify(name)), |s| s.path))
    }

    /// A tag's file and what it holds, or would hold to begin with.
    pub(super) fn tag_file_now(&self, name: &str) -> Result<(String, String)> {
        let path = self.tag_path(name)?;
        let text = text_or_new(&self.vault.file_of(&path, &[".yaml"])?, name)?;
        Ok((path, text))
    }

    fn set_tag_list(
        &self,
        actor: &Actor,
        name: &str,
        key: &str,
        items: &[Value],
        batch: bool,
        now: Instant,
    ) -> Result<TagSchema> {
        let path = self.tag_path(name)?;
        self.apply(actor, "update_tag_schema", batch, now.millis, |vault| {
            let file = vault.file_of(&path, &[".yaml"])?;
            let before = text_or_new(&file, name)?;
            let old = schema::items(&before, key);
            // What another tool wrote with a property stays with it.
            let all = if key == "properties" {
                schema::properties(&old, items, &Names::default(), &|_| false).0
            } else {
                with_unshown(items, &old)
            };
            let yaml = if all.is_empty() {
                set_list(&before, key, &all)
            } else {
                schema::rewritten(&before, key, &old, &all)
            };
            // A file that no longer parses is left alone.
            let schema = parse_schema(&path, &yaml)?;
            if let Some(dir) = file.parent() {
                fs::create_dir_all(dir)?;
            }
            write_atomic(&file, yaml.as_bytes())?;
            Ok(Change {
                message: format!("{key}: #{}", schema.name),
                paths: vec![path.clone()],
                value: schema,
            })
        })
    }
}
