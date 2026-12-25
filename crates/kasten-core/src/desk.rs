//! `.kasten/desk.json`: how the person arranged the vault for themselves, so
//! that it is the same on each of their computers: favourites, pins, the
//! order of the projects and the tab sets. What two computers changed is
//! joined entry by entry. Keys this version does not know stay, and a file
//! that does not read is never written over.

use serde_json::{Map, Value, json};

use crate::error::{Error, Result};

pub const DESK_PATH: &str = ".kasten/desk.json";
const FORMAT: &str = "kasten-desk";
const VERSION: u64 = 1;
/// The lists of names in it, in the person's order.
const NAMES: [&str; 4] = [
    "favourites",
    "pinnedPages",
    "pinnedProjects",
    "projectOrder",
];
/// The tab sets, each with a `name` of its own.
const SETS: &str = "tabSets";
/// More than anybody arranges by hand, and small enough to read at each start.
const MOST_BYTES: usize = 4 * 1024 * 1024;

type Desk = Map<String, Value>;

fn damaged(why: impl std::fmt::Display) -> Error {
    Error::Invalid(format!(
        "{DESK_PATH}, which keeps your favourites, pins and tab sets, could not be read ({why}). It is left as it is"
    ))
}

/// The file's text as a desk.
pub(crate) fn parse(bytes: &[u8]) -> Result<Desk> {
    let whole: Desk = serde_json::from_slice(bytes).map_err(damaged)?;
    if whole.get("format").and_then(Value::as_str) != Some(FORMAT) {
        return Err(damaged(format!("its format is not {FORMAT}")));
    }
    match whole.get("formatVersion").and_then(Value::as_u64) {
        Some(VERSION) => Ok(whole),
        Some(newer) if newer > VERSION => Err(Error::Invalid(format!(
            "{DESK_PATH} was made by a newer version of KastenFlow. Update KastenFlow to have the same favourites, pins and tab sets here"
        ))),
        _ => Err(damaged("it names no version")),
    }
}

/// A desk as the file's text, or an error when it is not one to keep.
pub(crate) fn text(desk: &Desk) -> Result<Vec<u8>> {
    let mut whole = desk.clone();
    whole.insert("format".into(), FORMAT.into());
    whole.insert("formatVersion".into(), VERSION.into());
    let mut text = serde_json::to_vec_pretty(&whole).map_err(damaged)?;
    text.push(b'\n');
    if text.len() > MOST_BYTES {
        return Err(Error::Invalid(
            "There are too many favourites, pins and tab sets to keep".into(),
        ));
    }
    Ok(text)
}

/// The five lists of `desk` alone, each there.
pub(crate) fn lists(desk: &Desk) -> Desk {
    NAMES
        .into_iter()
        .chain([SETS])
        .map(|key| (key.to_owned(), desk.get(key).cloned().unwrap_or(json!([]))))
        .collect()
}

fn entries<'a>(desk: &'a Desk, key: &str) -> Vec<&'a Value> {
    let named = |one: &&Value| name_of(one).is_some();
    desk.get(key)
        .and_then(Value::as_array)
        .map(|list| list.iter().filter(named).collect())
        .unwrap_or_default()
}

/// What an entry is known by: itself, or a set's name as people compare it.
fn name_of(entry: &Value) -> Option<String> {
    match entry {
        Value::String(name) => Some(name.clone()),
        Value::Object(set) => set.get("name")?.as_str().map(str::to_lowercase),
        _ => None,
    }
}

fn find<'a>(list: &[&'a Value], name: &str) -> Option<&'a Value> {
    list.iter()
        .find(|entry| name_of(entry).as_deref() == Some(name))
        .copied()
}

/// `set` under a name nobody has in `taken`.
fn renamed(set: &Value, taken: &[Value]) -> Value {
    let name = set["name"].as_str().unwrap_or_default();
    let free = (2..)
        .map(|n| format!("{name} ({n})"))
        .find(|name| {
            !taken
                .iter()
                .any(|t| name_of(t) == Some(name.to_lowercase()))
        })
        .unwrap_or_default();
    let mut set = set.clone();
    set["name"] = free.into();
    set
}

/// One list both sides may have changed since `base`. What either added is in
/// it, and what either took out is not. The order is the one of the side that
/// changed it, ours when both did.
fn joined(base: &[&Value], ours: &[&Value], theirs: &[&Value]) -> Vec<Value> {
    let (lead, other) = if ours == base {
        (theirs, ours)
    } else {
        (ours, theirs)
    };
    // Whether an entry only one side has was taken out by the other. A set
    // that was saved anew meanwhile stays.
    let gone = |entry: &Value, name: &str| find(base, name) == Some(entry);
    let mut out: Vec<Value> = Vec::new();
    let mut twice = Vec::new();
    for entry in lead {
        let Some(name) = name_of(entry) else { continue };
        if find(&out.iter().collect::<Vec<_>>(), &name).is_some() {
            continue;
        }
        match find(other, &name) {
            None if gone(entry, &name) => {}
            None => out.push((*entry).clone()),
            Some(there) if there == *entry => out.push((*entry).clone()),
            Some(there) if find(base, &name) == Some(*entry) => out.push(there.clone()),
            Some(there) => {
                out.push((*entry).clone());
                if find(base, &name) != Some(there) {
                    twice.push(there);
                }
            }
        }
    }
    // The entries only the other side has go in behind the one they follow there.
    let mut behind: Option<String> = None;
    for entry in other {
        let Some(name) = name_of(entry) else { continue };
        if find(lead, &name).is_none() && !gone(entry, &name) {
            let place = |at: &Option<String>| {
                at.as_ref()
                    .and_then(|name| out.iter().position(|o| name_of(o).as_ref() == Some(name)))
                    .map_or(out.len(), |at| at + 1)
            };
            if !out.iter().any(|o| name_of(o).as_ref() == Some(&name)) {
                out.insert(place(&behind), (*entry).clone());
            }
        }
        if out.iter().any(|o| name_of(o).as_ref() == Some(&name)) {
            behind = Some(name);
        }
    }
    // A set both saved differently under one name: both stay.
    for set in twice {
        let set = renamed(set, &out);
        out.push(set);
    }
    out
}

/// The desks of two computers, or of the app and the file, as one: what has
/// changed on either since `base`.
pub(crate) fn join(base: &Desk, ours: &Desk, theirs: &Desk) -> Desk {
    let mut whole = theirs.clone();
    for (key, value) in ours {
        // Of a key nobody here knows, the side that changed it is right.
        if theirs
            .get(key)
            .is_none_or(|there| base.get(key) == Some(there))
        {
            whole.insert(key.clone(), value.clone());
        }
    }
    for key in NAMES.into_iter().chain([SETS]) {
        let of = |desk| entries(desk, key);
        whole.insert(key.into(), joined(&of(base), &of(ours), &of(theirs)).into());
    }
    whole
}

/// The files of two computers as one, or None when one does not read.
pub(crate) fn merged(base: &[u8], ours: &[u8], theirs: &[u8]) -> Option<Vec<u8>> {
    let base = parse(base).unwrap_or_default();
    text(&join(&base, &parse(ours).ok()?, &parse(theirs).ok()?)).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn desk(value: Value) -> Desk {
        value.as_object().unwrap().clone()
    }

    fn favourites(base: &[&str], ours: &[&str], theirs: &[&str]) -> Value {
        let of = |list: &[&str]| desk(json!({ "favourites": list }));
        join(&of(base), &of(ours), &of(theirs))["favourites"].clone()
    }

    #[test]
    fn both_additions_stay_and_what_either_took_out_is_gone() {
        let got = favourites(&["a", "b", "c"], &["b", "c", "new"], &["a", "x", "b"]);
        assert_eq!(got, json!(["b", "new", "x"]));
    }

    #[test]
    fn the_order_is_the_one_of_the_side_that_changed_it() {
        assert_eq!(
            favourites(&["a", "b"], &["a", "b"], &["b", "a"]),
            json!(["b", "a"])
        );
        assert_eq!(
            favourites(&["a", "b", "c"], &["c", "a", "b"], &["a", "new", "b", "c"]),
            json!(["c", "a", "new", "b"])
        );
    }

    #[test]
    fn two_that_met_for_the_first_time_have_the_entries_of_both() {
        assert_eq!(
            favourites(&[], &["a", "b"], &["b", "c"]),
            json!(["a", "b", "c"])
        );
    }

    #[test]
    fn a_set_saved_twice_under_one_name_is_there_twice_and_a_changed_one_outlives_its_removal() {
        let of = |sets: Value| desk(json!({ "tabSets": sets }));
        let set = |name: &str, tab: &str| json!({ "name": name, "tabs": [tab] });
        let base = of(json!([set("Work", "a")]));
        let ours = of(json!([set("Work", "b")]));
        let theirs = of(json!([set("work", "c"), set("Trip", "d")]));
        assert_eq!(
            join(&base, &ours, &theirs)["tabSets"],
            json!([set("Work", "b"), set("Trip", "d"), set("work (2)", "c")])
        );
        assert_eq!(
            join(&base, &ours, &of(json!([])))["tabSets"],
            json!([set("Work", "b")])
        );
        assert_eq!(
            join(&base, &base, &of(json!([])))["tabSets"],
            json!([]),
            "taken out there and not touched here"
        );
    }

    #[test]
    fn unknown_keys_stay_and_another_kind_of_file_is_not_joined() {
        let file = |extra: &str| {
            let mut of = desk(json!({ "favourites": ["a"] }));
            of.insert(extra.into(), 1.into());
            text(&of).unwrap()
        };
        let got = parse(&merged(b"", &file("here"), &file("there")).unwrap()).unwrap();
        assert_eq!((&got["here"], &got["there"]), (&json!(1), &json!(1)));
        assert!(merged(b"", &file("here"), b"{}").is_none());
        assert!(parse(br#"{"format":"kasten-desk","formatVersion":2}"#).is_err());
    }
}
