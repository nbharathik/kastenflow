//! The files of marks beside a PDF or a page (`.highlights.json` and
//! `.comments.json`), joined mark by mark when two computers changed them:
//!
//! - what either added is there, and what either removed is gone, unless the
//!   other changed it meanwhile;
//! - a mark both changed has both changes, key by key; two different wordings
//!   of one comment both stay, one below the other;
//! - a passage over several pages (one `group`) stays or goes as one.
//!
//! Keys that KastenFlow does not know go the same way.

use serde_json::{Map, Value};

use crate::companions::{COMMENTS, HIGHLIGHTS, list::ListDoc};

/// Whether the file at `path` is a list of marks.
pub(crate) fn is_marks(path: &str) -> bool {
    path.ends_with(HIGHLIGHTS) || path.ends_with(COMMENTS)
}

type Item = Map<String, Value>;

fn id_of(item: &Value) -> Option<&str> {
    item.get("id").and_then(Value::as_str)
}

/// What a mark stays or goes with: itself, or its passage.
fn passage(item: &Value) -> Option<&str> {
    item.get("group").and_then(Value::as_str).or(id_of(item))
}

fn find<'a>(items: &'a [Value], id: &str) -> Option<&'a Value> {
    items.iter().find(|item| id_of(item) == Some(id))
}

/// Both wordings of a comment, or the one that holds the other.
fn both(ours: &str, theirs: &str) -> String {
    if ours.contains(theirs.trim()) {
        ours.to_owned()
    } else if theirs.contains(ours.trim()) {
        theirs.to_owned()
    } else {
        format!("{ours}\n\n{theirs}")
    }
}

/// Two versions of an object, key by key. `wording` is the key of what a
/// person wrote in it; of anything else that both changed, ours stays.
fn objects(base: &Item, ours: &Item, theirs: &Item, wording: &str) -> Item {
    let mut out = Item::new();
    let only_there = theirs.keys().filter(|key| !ours.contains_key(*key));
    for key in ours.keys().chain(only_there) {
        let (b, o, t) = (base.get(key), ours.get(key), theirs.get(key));
        let value = if o == b {
            t.cloned()
        } else if t == b || o == t {
            o.cloned()
        } else {
            match (o, t) {
                (Some(Value::String(o)), Some(Value::String(t))) if key == wording => {
                    Some(both(o, t).into())
                }
                // Changed on one side and taken away on the other.
                (Some(one), None) | (None, Some(one)) => Some(one.clone()),
                _ => o.cloned(),
            }
        };
        if let Some(value) = value {
            out.insert(key.clone(), value);
        }
    }
    out
}

/// Whether `side` still has every mark of the passage as `base` had it, and
/// no new one.
fn untouched(base: &[Value], side: &[Value], of: &str) -> bool {
    let in_it = |items: &[Value]| -> Vec<Value> {
        let its = items.iter().filter(|item| passage(item) == Some(of));
        its.cloned().collect()
    };
    in_it(base) == in_it(side)
}

/// The marks of both, joined. None when one does not read, or the two are
/// not the same kind of file.
pub(super) fn merged(path: &str, base: &str, ours: &str, theirs: &str) -> Option<String> {
    let (key, wording) = if path.ends_with(COMMENTS) {
        ("comments", "text")
    } else {
        ("highlights", "comment")
    };
    let read = |text: &str| ListDoc::parse(text, key, "a file of marks").ok();
    let (o, t) = (read(ours)?, read(theirs)?);
    let b = read(base).or_else(|| read("{}"))?;
    if o.get("format") != t.get("format") {
        return None;
    }
    let (old, here, there) = (b.items(), o.items(), t.items());
    let mut items: Vec<Value> = Vec::new();
    for (at, item) in here.iter().chain(there).enumerate() {
        let from_there = at >= here.len();
        let Some(id) = id_of(item) else {
            // Without an id it can only be told apart by all that is in it.
            let gone = old.contains(item) && !(here.contains(item) && there.contains(item));
            if !gone && (!from_there || !here.contains(item)) {
                items.push(item.clone());
            }
            continue;
        };
        if find(&items, id).is_some() {
            continue;
        }
        let was = find(old, id);
        let kept = match (find(here, id), find(there, id)) {
            (Some(Value::Object(a)), Some(Value::Object(b))) => {
                let was = was.and_then(Value::as_object).cloned().unwrap_or_default();
                Value::Object(objects(&was, a, b, wording))
            }
            (Some(_), Some(_)) => item.clone(),
            // Removed on the other side, with the whole of its passage, while
            // nothing about that passage changed on this one.
            _ if was.is_some()
                && passage(item).is_some_and(|of| {
                    untouched(old, if from_there { there } else { here }, of)
                }) =>
            {
                continue;
            }
            _ => item.clone(),
        };
        items.push(kept);
    }
    let mut whole = o.clone();
    whole.join(&b, &t, |b, o, t| objects(b, o, t, ""));
    *whole.items_mut() = items;
    Some(whole.to_text())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const PDF: &str = "sources/a.highlights.json";

    fn file(items: Value) -> String {
        json!({ "title": "A", "highlights": items }).to_string()
    }

    fn mark(id: &str) -> Value {
        json!({ "id": id, "page": 1, "text": "words", "color": "yellow" })
    }

    fn with(mut item: Value, key: &str, value: &str) -> Value {
        item[key] = value.into();
        item
    }

    fn join(base: &str, ours: &str, theirs: &str) -> Vec<Value> {
        let text = merged(PDF, base, ours, theirs).unwrap();
        let doc: Value = serde_json::from_str(&text).unwrap();
        doc["highlights"].as_array().unwrap().clone()
    }

    fn ids(items: &[Value]) -> Vec<&str> {
        items.iter().filter_map(id_of).collect()
    }

    #[test]
    fn what_both_marked_is_all_there_and_what_one_removed_is_gone() {
        let base = file(json!([mark("a"), mark("b")]));
        let ours = file(json!([mark("a"), mark("b"), mark("c")]));
        let theirs = file(json!([mark("b"), mark("d")]));
        assert_eq!(ids(&join(&base, &ours, &theirs)), ["b", "c", "d"]);
        assert_eq!(ids(&join(&base, &theirs, &ours)), ["b", "d", "c"]);
        // The first marks of all, made on both.
        assert_eq!(ids(&join("", &ours, &theirs)), ["a", "b", "c", "d"]);
    }

    #[test]
    fn a_mark_both_changed_has_both_changes_and_no_wording_is_lost() {
        let base = file(json!([with(mark("a"), "comment", "One")]));
        let green = with(with(mark("a"), "comment", "One"), "color", "green");
        let ours = file(json!([with(green, "comment", "Mine")]));
        let theirs = file(json!([with(
            with(mark("a"), "comment", "Theirs"),
            "card_id",
            "X"
        )]));
        let got = &join(&base, &ours, &theirs)[0];
        assert_eq!(got["color"], "green");
        assert_eq!(got["card_id"], "X");
        assert_eq!(got["comment"], "Mine\n\nTheirs");
    }

    #[test]
    fn a_mark_changed_on_one_side_outlives_its_removal_on_the_other() {
        let base = file(json!([mark("a")]));
        let none = file(json!([]));
        let changed = file(json!([with(mark("a"), "comment", "Keep")]));
        for got in [join(&base, &none, &changed), join(&base, &changed, &none)] {
            assert_eq!(got[0]["comment"], "Keep");
        }
    }

    #[test]
    fn a_passage_over_pages_stays_or_goes_as_one() {
        let part = |id| with(mark(id), "group", "a");
        let base = file(json!([part("a"), part("b"), mark("z")]));
        let without = file(json!([mark("z")]));
        assert_eq!(ids(&join(&base, &without, &base)), ["z"]);
        let changed = file(json!([
            with(part("a"), "comment", "Keep"),
            part("b"),
            mark("z")
        ]));
        for got in [
            join(&base, &without, &changed),
            join(&base, &changed, &without),
        ] {
            let mut got = ids(&got);
            got.sort_unstable();
            assert_eq!(got, ["a", "b", "z"]);
        }
    }

    #[test]
    fn keys_and_entries_nobody_knows_are_kept_and_two_kinds_are_not_mixed() {
        let base = file(json!([{ "note": 1 }]));
        let ours = file(json!([{ "note": 1 }, { "note": 2 }]));
        let theirs = r#"{"title":"B","shelf":3,"highlights":[{"note":1},{"note":3}]}"#;
        let text = merged(PDF, &base, &ours, theirs).unwrap();
        let doc: Value = serde_json::from_str(&text).unwrap();
        assert_eq!((&doc["title"], &doc["shelf"]), (&json!("B"), &json!(3)));
        assert_eq!(
            doc["highlights"],
            json!([{ "note": 1 }, { "note": 2 }, { "note": 3 }])
        );
        let web = r#"{"format":"kasten-text-highlights","highlights":[]}"#;
        assert!(merged(PDF, "", &ours, web).is_none());
        assert!(merged(PDF, "", "half", web).is_none());
    }
}
