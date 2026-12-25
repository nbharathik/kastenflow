//! Two tags' files made one: the tag that stays keeps everything it has, and
//! gets the properties, options and views it lacks.

use serde_json::Value;

use super::super::tag_props::schema::items;
use crate::tag_yaml::{add_list_items, replace_list_item, set_list};
use crate::tags::TagSchema;

/// What the tag that stays gets, in words for the person.
#[derive(Debug, Default)]
pub(super) struct Joined {
    pub yaml: String,
    pub properties: Vec<String>,
    pub views: Vec<String>,
    /// Views that got another name on the way: as it was, as it is.
    pub renamed_views: Vec<(String, String)>,
    /// Properties both have, with different types: the staying tag's holds.
    pub differs: Vec<String>,
}

fn name_of(view: &Value) -> Option<&str> {
    view.get("name").and_then(Value::as_str).map(str::trim)
}

/// "Board", else "Board 2", "Board 3"…, as the app names a view.
fn free_name(taken: &[String], base: &str) -> String {
    let used = |name: &str| {
        taken
            .iter()
            .any(|t| t.to_lowercase() == name.to_lowercase())
    };
    if !used(base) {
        return base.to_owned();
    }
    (2..)
        .map(|n| format!("{base} {n}"))
        .find(|name| !used(name))
        .unwrap_or_default()
}

fn added(yaml: &str, key: &str, new: &[Value]) -> String {
    if new.is_empty() {
        return yaml.to_owned();
    }
    add_list_items(yaml, key, new).unwrap_or_else(|| {
        let mut all = items(yaml, key);
        all.extend(new.iter().cloned());
        set_list(yaml, key, &all)
    })
}

/// The staying tag's text (`into`, read as `there`) with what the text of
/// the other (`from`, read as `gone`) has besides.
pub(super) fn joined(from: &str, gone: &TagSchema, into: &str, there: &TagSchema) -> Joined {
    let mut out = Joined {
        yaml: into.to_owned(),
        ..Joined::default()
    };
    let old = items(into, "properties");
    let mut new_properties = Vec::new();
    for item in items(from, "properties") {
        let Some(key) = item.get("key").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(def) = gone.properties.iter().find(|p| p.key == key) else {
            continue;
        };
        let Some(same) = there.properties.iter().find(|p| p.key == key) else {
            out.properties.push(key.to_owned());
            new_properties.push(item);
            continue;
        };
        if same.kind != def.kind {
            out.differs.push(key.to_owned());
            continue;
        }
        let lacks: Vec<String> = def
            .options
            .iter()
            .filter(|o| {
                let known = |k: &String| k.to_lowercase() == o.to_lowercase();
                !same.options.iter().any(known)
            })
            .cloned()
            .collect();
        // Without a list any option goes, so there is none to add to.
        if lacks.is_empty() || same.options.is_empty() {
            continue;
        }
        let at = old
            .iter()
            .position(|o| o.get("key").and_then(Value::as_str).map(str::trim) == Some(key));
        if let Some(at) = at {
            let mut all = items(&out.yaml, "properties");
            let options = [same.options.clone(), lacks].concat();
            all[at]["options"] = Value::from(options);
            out.yaml = replace_list_item(&out.yaml, "properties", at, &all[at])
                .unwrap_or_else(|| set_list(&out.yaml, "properties", &all));
        }
    }
    out.yaml = added(&out.yaml, "properties", &new_properties);

    let old = items(into, "views");
    let mut taken: Vec<String> = old.iter().filter_map(name_of).map(str::to_owned).collect();
    let mut new_views = Vec::new();
    for mut view in items(from, "views") {
        let Some(name) = name_of(&view).map(str::to_owned) else {
            continue;
        };
        if old.contains(&view) {
            continue;
        }
        let free = free_name(&taken, &name);
        if free != name {
            view["name"] = Value::String(free.clone());
            out.renamed_views.push((name, free.clone()));
        }
        taken.push(free.clone());
        out.views.push(free);
        new_views.push(view);
    }
    out.yaml = added(&out.yaml, "views", &new_views);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tags::parse_schema;

    #[test]
    fn the_tag_that_stays_keeps_its_lines_and_gets_what_it_lacks() {
        let from = "name: film\ncolor: red\nproperties:\n  - {key: status, type: select, options: [todo, Lent]}\n  - {key: stars, type: number}\n  - {key: year, type: text}\nviews:\n  - {name: Board, type: kanban}\n  - {name: All, type: table}\n";
        let into = "name: movie # mine\nproperties:\n  - {key: status, type: select, options: [Todo, Seen]} # s\n  # the year it came out\n  - {key: year, type: number}\n\nviews:\n  - {name: All, type: table}\n  - {name: board, type: list}\n";
        let read = |text: &str| parse_schema("tags/x.yaml", text).unwrap();
        let out = joined(from, &read(from), into, &read(into));
        assert_eq!(
            out.yaml,
            "name: movie # mine\nproperties:\n  - {key: status, type: select, options: [Todo, Seen, Lent]} # s\n  # the year it came out\n  - {key: year, type: number}\n  - {key: stars, type: number}\n\nviews:\n  - {name: All, type: table}\n  - {name: board, type: list}\n  - {name: Board 2, type: kanban}\n"
        );
        assert_eq!(out.properties, ["stars"]);
        assert_eq!(out.differs, ["year"]);
        assert_eq!(
            out.renamed_views,
            [("Board".to_owned(), "Board 2".to_owned())]
        );
    }
}
