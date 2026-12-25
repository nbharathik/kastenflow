//! The spec `build_deck` and a script's run read: one slide at a time, checked, every problem added to a list so they
//! are all told at once. Making the slides from what is read is in `build.rs`.

use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use super::build_design::{Shown, read_shown};
use crate::model::Paragraph;

/// The most clicks a slide has.
const MOST_STEPS: u64 = 50;
const SLIDE_FIELDS: [&str; 12] = [
    "layout", "slots", "design", "items", "table", "chart", "image", "elements", "notes", "steps",
    "hidden", "backup",
];
const RECIPES: [&str; 3] = ["reveal", "walkthrough", "spotlight"];

/// How a slide's clicks are asked for.
pub(super) enum Steps {
    Count(u64),
    Recipe {
        recipe: String,
        ids: Option<Vec<String>>,
    },
}

/// One slide of the spec, once it is known to be well formed.
pub(super) struct Wanted {
    pub(super) layout: String,
    /// Whether the spec names the layout; one it leaves out is chosen from what is on the slide.
    pub(super) named: bool,
    /// The design, table or chart the slide shows.
    pub(super) shown: Option<Shown>,
    /// The slide's one short sentence, set larger.
    pub(super) lead: Option<Vec<Paragraph>>,
    pub(super) content: BTreeMap<String, String>,
    pub(super) image: Option<(String, Option<String>)>,
    pub(super) elements: Vec<Value>,
    pub(super) notes: Option<String>,
    pub(super) hidden: bool,
    pub(super) backup: bool,
    pub(super) steps: Option<Steps>,
}

/// Where a field is, for a message: `slides[2].notes`, or `title` at the top.
fn path(at: &str, key: &str) -> String {
    if at.is_empty() {
        key.to_owned()
    } else {
        format!("{at}.{key}")
    }
}

pub(super) fn text<'a>(
    object: &'a Map<String, Value>,
    key: &str,
    at: &str,
    errors: &mut Vec<String>,
) -> Option<&'a str> {
    match object.get(key) {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s.as_str()),
        Some(_) => {
            errors.push(format!("`{}` must be text", path(at, key)));
            None
        }
    }
}

fn flag(object: &Map<String, Value>, key: &str, at: &str, errors: &mut Vec<String>) -> bool {
    match object.get(key) {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(_) => {
            errors.push(format!("`{}` must be true or false", path(at, key)));
            false
        }
    }
}

fn steps_of(value: &Value, at: &str, errors: &mut Vec<String>) -> Option<Steps> {
    let told = format!(
        "`{at}.steps` is a number of clicks (0 to {MOST_STEPS}), a recipe ({}), or {{recipe, ids?}}",
        RECIPES.join(", ")
    );
    let recipe = |name: &str| RECIPES.contains(&name).then(|| name.to_owned());
    let found = match value {
        Value::Null => return None,
        Value::Number(n) => n.as_u64().filter(|n| *n <= MOST_STEPS).map(Steps::Count),
        Value::String(name) => recipe(name).map(|recipe| Steps::Recipe { recipe, ids: None }),
        Value::Object(object) => object
            .get("recipe")
            .and_then(Value::as_str)
            .and_then(recipe)
            .map(|recipe| {
                let ids = object.get("ids").and_then(Value::as_array).map(|list| {
                    list.iter()
                        .filter_map(|v| v.as_str().map(str::to_owned))
                        .collect()
                });
                Steps::Recipe { recipe, ids }
            }),
        _ => None,
    };
    if found.is_none() {
        errors.push(told);
    }
    found
}

impl Wanted {
    /// Scales the boxes of the slide's elements from a page of 960 by 540 units to one of `w` by `h` (a script builds
    /// on the first), and their table columns with them.
    pub(super) fn scaled(&mut self, w: f64, h: f64) {
        fn go(value: &mut Value, sx: f64, sy: f64) {
            let Some(map) = value.as_object_mut() else {
                return;
            };
            for (keys, by) in [(["x", "w"], sx), (["y", "h"], sy)] {
                for key in keys {
                    if let Some(n) = map.get(key).and_then(Value::as_f64) {
                        map.insert(key.to_owned(), json!(n * by));
                    }
                }
            }
            if let Some(Value::Array(columns)) = map.get_mut("columns") {
                for column in columns {
                    if let Some(n) = column.as_f64() {
                        *column = json!(n * sx);
                    }
                }
            }
            if let Some(Value::Array(children)) = map.get_mut("children") {
                for child in children {
                    go(child, sx, sy);
                }
            }
        }
        let (sx, sy) = (w / 960.0, h / 540.0);
        if (sx - 1.0).abs() < 1e-9 && (sy - 1.0).abs() < 1e-9 {
            return;
        }
        for element in &mut self.elements {
            go(element, sx, sy);
        }
    }
}

/// Reads one slide of the spec, adding what is wrong with it to `errors`.
pub(super) fn read_slide(item: &Value, at: &str, errors: &mut Vec<String>) -> Option<Wanted> {
    let Some(object) = item.as_object() else {
        errors.push(format!("`{at}` must be an object {{layout, slots, ...}}"));
        return None;
    };
    let before = errors.len();
    for key in object
        .keys()
        .filter(|k| !SLIDE_FIELDS.contains(&k.as_str()))
    {
        errors.push(format!(
            "`{at}.{key}` is not a field of a slide. The fields are: {}",
            SLIDE_FIELDS.join(", ")
        ));
    }
    let given = text(object, "layout", at, errors);
    let shown = read_shown(object, at, errors);
    let mut content = BTreeMap::new();
    match object.get("slots") {
        None | Some(Value::Null) => {}
        Some(Value::Object(slots)) => {
            for (role, words) in slots {
                match words {
                    Value::String(words) => {
                        content.insert(role.clone(), words.clone());
                    }
                    _ => errors.push(format!("`{at}.slots.{role}` must be Markdown text")),
                }
            }
        }
        Some(_) => errors.push(format!(
            "`{at}.slots` must be an object of the words for each slot, by role"
        )),
    }
    let image = match object.get("image") {
        None | Some(Value::Null) => None,
        Some(Value::Object(picture)) => match picture
            .get("src")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
        {
            Some(src) => Some((
                src.to_owned(),
                picture
                    .get("alt")
                    .and_then(Value::as_str)
                    .map(str::to_owned),
            )),
            None => {
                errors.push(format!(
                    "`{at}.image.src` is missing: the picture's path, such as assets/figure.png"
                ));
                None
            }
        },
        Some(_) => {
            errors.push(format!("`{at}.image` must be {{src, alt?}}"));
            None
        }
    };
    let elements = match object.get("elements") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(list)) if list.iter().all(Value::is_object) => list.clone(),
        Some(_) => {
            errors.push(format!(
                "`{at}.elements` must be a list of elements, as add_elements takes them"
            ));
            Vec::new()
        }
    };
    let notes = text(object, "notes", at, errors).map(str::to_owned);
    let (hidden, backup) = (
        flag(object, "hidden", at, errors),
        flag(object, "backup", at, errors),
    );
    let steps = object.get("steps").and_then(|v| steps_of(v, at, errors));
    (errors.len() == before).then_some(Wanted {
        layout: given.unwrap_or("title-body").to_owned(),
        named: given.is_some(),
        shown,
        lead: None,
        content,
        image,
        elements,
        notes,
        hidden,
        backup,
        steps,
    })
}
