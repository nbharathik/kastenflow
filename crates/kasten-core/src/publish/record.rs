//! `.kasten/published.json`: which site pages go to and what is on it. It is
//! kept in history with the notes. Keys this version does not know stay, and
//! a file that does not read is never written over: it is the only word
//! there is about what can be read on the web.

use std::collections::{HashMap, HashSet};

use serde::Serialize;
use serde_json::{Map, Value, json};

use super::{Item, Site, slugs};
use crate::atomic::{read_if_there, write_atomic};
use crate::error::{Error, Result};
use crate::vault::Vault;

pub const RECORD_PATH: &str = ".kasten/published.json";
const FORMAT: &str = "kasten-published";
const VERSION: u64 = 1;
/// The ids of an item's skipped pages by path, so that a page left out by
/// hand stays out when it is renamed or moved.
const SKIP_IDS: &str = "skipIds";

/// The file as it is, and what this version reads in it.
#[derive(Debug, Default)]
pub(crate) struct Record {
    whole: Map<String, Value>,
    pub site: Option<Site>,
    pub items: Vec<Item>,
}

fn damaged(why: impl std::fmt::Display) -> Error {
    Error::Invalid(format!(
        "{RECORD_PATH}, the list of what is on the web, could not be read ({why}). It is left as it is. Mend it, or put an earlier version from the history in its place"
    ))
}

fn value_of(of: &impl Serialize) -> Result<Value> {
    serde_json::to_value(of).map_err(|err| Error::Invalid(err.to_string()))
}

/// `new` with the keys only `old` has.
fn over(old: Option<&Value>, mut new: Value) -> Value {
    if let (Some(Value::Object(old)), Value::Object(new)) = (old, &mut new) {
        for (key, value) in old {
            new.entry(key.clone()).or_insert_with(|| value.clone());
        }
    }
    new
}

fn list<'a>(of: &'a Value, key: &str) -> &'a [Value] {
    of.get(key)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn id_of(item: &Value) -> &str {
    item.get("id").and_then(Value::as_str).unwrap_or_default()
}

/// What is wrong with an item's place on the site, if anything is.
fn misplaced(item: &Item) -> Option<String> {
    if !slugs::is_plain(&item.slug) {
        return Some(format!("“{}” is not a plain folder name", item.slug));
    }
    let Some((first, rest)) = item.pages.split_first() else {
        return Some(format!("“{}” has no pages", item.title));
    };
    if !first.slug.is_empty() {
        return Some(format!("“{}” has no first page", item.title));
    }
    let mut seen = HashSet::new();
    rest.iter()
        .find(|page| !slugs::is_plain(&page.slug) || !seen.insert(page.slug.to_lowercase()))
        .map(|page| {
            format!(
                "the page folder “{}” is not plain or there twice",
                page.slug
            )
        })
}

impl Record {
    pub(crate) fn read(vault: &Vault) -> Result<Record> {
        match read_if_there(&vault.tracked_file(RECORD_PATH)?)? {
            None => Ok(Record::default()),
            Some(bytes) => Record::parse(&bytes),
        }
    }

    fn parse(bytes: &[u8]) -> Result<Record> {
        let whole: Map<String, Value> = serde_json::from_slice(bytes).map_err(damaged)?;
        if whole.get("format").and_then(Value::as_str) != Some(FORMAT) {
            return Err(damaged(format!("its format is not {FORMAT}")));
        }
        match whole.get("formatVersion").and_then(Value::as_u64) {
            Some(VERSION) => {}
            Some(newer) if newer > VERSION => {
                return Err(Error::Invalid(format!(
                    "{RECORD_PATH} was made by a newer version of KastenFlow. Update KastenFlow to see and change what is on the web"
                )));
            }
            _ => return Err(damaged("it names no version")),
        }
        let site = match whole.get("site") {
            None | Some(Value::Null) => None,
            Some(site) => Some(serde_json::from_value(site.clone()).map_err(damaged)?),
        };
        let items: Vec<Item> = match whole.get("items") {
            None => Vec::new(),
            Some(items) => serde_json::from_value(items.clone()).map_err(damaged)?,
        };
        let (mut ids, mut slugs) = (HashSet::new(), HashSet::new());
        for item in &items {
            if let Some(why) = misplaced(item) {
                return Err(damaged(why));
            }
            if item.id.is_empty()
                || !ids.insert(item.id.as_str())
                || !slugs.insert(item.slug.to_lowercase())
            {
                return Err(damaged(format!("“{}” is there twice", item.title)));
            }
        }
        Ok(Record { whole, site, items })
    }

    fn text(&self) -> Result<Vec<u8>> {
        let mut whole = json!({ "format": FORMAT, "formatVersion": VERSION });
        whole = over(Some(&Value::Object(self.whole.clone())), whole);
        let mut text = serde_json::to_vec_pretty(&whole).map_err(damaged)?;
        text.push(b'\n');
        Ok(text)
    }

    /// Writes the record. What is written reads again, or nothing is.
    pub(crate) fn write(&self, vault: &Vault) -> Result<()> {
        let text = self.text()?;
        Record::parse(&text)?;
        write_atomic(&vault.tracked_file(RECORD_PATH)?, &text)?;
        Ok(())
    }

    /// The items as they stand in the file, unknown keys included.
    fn raw_items(&self) -> Vec<Value> {
        self.whole
            .get("items")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    }

    /// Notes which site it is. One that still holds pages is not swapped for
    /// another: they would stay on the web with nothing here to say so.
    pub(crate) fn set_site(&mut self, site: &Site) -> Result<()> {
        if let Some(old) = &self.site
            && old.mark != site.mark
            && !self.items.is_empty()
        {
            return Err(Error::Invalid(format!(
                "Pages are still published in {}. Take them back before you use another place",
                old.repo
            )));
        }
        // What an unknown key says about one site says nothing about another.
        let same = self.site.as_ref().is_some_and(|old| old.mark == site.mark);
        let old = self.whole.get("site").filter(|_| same);
        let value = over(old, value_of(site)?);
        self.whole.insert("site".to_owned(), value);
        self.site = Some(site.clone());
        Ok(())
    }

    /// Puts `item` in place of the one with its id, or after the others.
    /// `skip_ids`: the note ids of its skipped pages, by path.
    pub(crate) fn put(&mut self, item: &Item, skip_ids: &HashMap<String, String>) -> Result<()> {
        if let Some(why) = misplaced(item) {
            return Err(Error::Invalid(format!("This cannot be recorded: {why}")));
        }
        let slug = item.slug.to_lowercase();
        if let Some(other) = self
            .items
            .iter()
            .find(|other| other.id != item.id && other.slug.to_lowercase() == slug)
        {
            return Err(Error::Invalid(format!(
                "“{}” is published at this address already",
                other.title
            )));
        }
        let mut raw = self.raw_items();
        let at = raw.iter().position(|old| id_of(old) == item.id);
        let old = at.map(|at| &raw[at]);
        let mut value = over(old, value_of(item)?);
        let was = |page: &Value| {
            let pages = old.map_or(&[][..], |old| list(old, "pages"));
            pages
                .iter()
                .find(|p| p.get("slug") == page.get("slug"))
                .cloned()
        };
        let pages: Vec<Value> = list(&value, "pages")
            .iter()
            .map(|page| over(was(page).as_ref(), page.clone()))
            .collect();
        value["pages"] = pages.into();
        value[SKIP_IDS] = value_of(
            &skip_ids
                .iter()
                .collect::<std::collections::BTreeMap<_, _>>(),
        )?;
        match at {
            Some(at) => raw[at] = value,
            None => raw.push(value),
        }
        self.whole.insert("items".to_owned(), raw.into());
        self.items.retain(|other| other.id != item.id);
        self.items.push(item.clone());
        Ok(())
    }

    /// Takes the item `id` out and gives it.
    pub(crate) fn take(&mut self, id: &str) -> Option<Item> {
        let at = self.items.iter().position(|item| item.id == id)?;
        let mut raw = self.raw_items();
        raw.retain(|item| id_of(item) != id);
        self.whole.insert("items".to_owned(), raw.into());
        Some(self.items.remove(at))
    }

    /// The note ids of an item's skipped pages, by the path they had.
    pub(crate) fn skip_ids(&self, id: &str) -> HashMap<String, String> {
        self.raw_items()
            .iter()
            .find(|item| id_of(item) == id)
            .and_then(|item| serde_json::from_value(item.get(SKIP_IDS)?.clone()).ok())
            .unwrap_or_default()
    }
}

/// The records of two computers as one: what either put on the web since
/// `base` is in it, and what either took back is not, unless the other sent
/// it again since. None when that cannot be told (one does not read, or they
/// go to two sites).
pub(crate) fn merged(base: &[u8], ours: &[u8], theirs: &[u8]) -> Option<Vec<u8>> {
    let base = Record::parse(base).unwrap_or_default();
    let (ours, theirs) = (Record::parse(ours).ok()?, Record::parse(theirs).ok()?);
    let site = if theirs.site == base.site || theirs.site == ours.site {
        ours.whole.get("site")
    } else if ours.site == base.site {
        theirs.whole.get("site")
    } else {
        return None;
    };
    let (old, here, there) = (base.raw_items(), ours.raw_items(), theirs.raw_items());
    let in_list = |items: &[Value], id: &str| items.iter().find(|i| id_of(i) == id).cloned();
    let time = |item: &Value| item.get("at").and_then(Value::as_str).map(str::to_owned);
    let mut items: Vec<Value> = Vec::new();
    let only_there = there.iter().filter(|i| in_list(&here, id_of(i)).is_none());
    for item in here.iter().chain(only_there) {
        let id = id_of(item);
        let was = in_list(&old, id);
        let kept = match (in_list(&here, id), in_list(&there, id)) {
            (Some(a), Some(b)) if was.as_ref() == Some(&a) => b,
            (Some(a), Some(b)) if was.as_ref() == Some(&b) || time(&a) >= time(&b) => a,
            (Some(_), Some(b)) => b,
            // Taken back on one computer, and not sent again on the other.
            (Some(one), None) | (None, Some(one)) if was.as_ref() == Some(&one) => continue,
            (Some(one), None) | (None, Some(one)) => one,
            (None, None) => continue,
        };
        // Both put something at one address: the later one is what is there.
        let slug = |item: &Value| {
            item.get("slug")
                .and_then(Value::as_str)
                .map(str::to_lowercase)
        };
        match items.iter().position(|other| slug(other) == slug(&kept)) {
            Some(at) if time(&items[at]) < time(&kept) => items[at] = kept,
            Some(_) => {}
            None => items.push(kept),
        }
    }
    let mut whole = ours.whole.clone();
    for (key, value) in &theirs.whole {
        whole.entry(key.clone()).or_insert_with(|| value.clone());
    }
    match site {
        Some(site) => whole.insert("site".to_owned(), site.clone()),
        None => whole.remove("site"),
    };
    whole.insert("items".to_owned(), items.into());
    let text = Record {
        whole,
        ..Record::default()
    }
    .text()
    .ok()?;
    Record::parse(&text).is_ok().then_some(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::publish::ItemPage;

    fn site(mark: &str) -> Site {
        Site {
            repo: "me/pages".into(),
            url: "https://me.github.io/pages/".into(),
            public: false,
            mark: mark.into(),
        }
    }

    fn item(id: &str, slug: &str, at: &str) -> Item {
        Item {
            id: id.into(),
            path: format!("library/{slug}.md"),
            title: slug.into(),
            slug: slug.into(),
            at: at.into(),
            pages: vec![ItemPage {
                path: format!("library/{slug}.md"),
                ..ItemPage::default()
            }],
            ..Item::default()
        }
    }

    fn record(items: &[Item]) -> Vec<u8> {
        let mut record = Record::default();
        record.set_site(&site("M")).unwrap();
        for item in items {
            record.put(item, &HashMap::new()).unwrap();
        }
        record.text().unwrap()
    }

    fn ids(bytes: &[u8]) -> Vec<String> {
        let mut ids: Vec<_> = Record::parse(bytes)
            .unwrap()
            .items
            .into_iter()
            .map(|i| i.id)
            .collect();
        ids.sort();
        ids
    }

    #[test]
    fn what_two_computers_published_is_all_in_the_merged_record() {
        let (a, b, c) = (
            item("A", "a", "1"),
            item("B", "b", "2"),
            item("C", "c", "3"),
        );
        let base = record(std::slice::from_ref(&a));
        let ours = record(&[a.clone(), b]);
        let theirs = record(&[a, c.clone()]);
        assert_eq!(
            ids(&merged(&base, &ours, &theirs).unwrap()),
            ["A", "B", "C"]
        );
        // Taken back here, untouched there; sent again there, taken back here.
        let ours = record(&[c]);
        assert_eq!(ids(&merged(&base, &ours, &base).unwrap()), ["C"]);
        let again = record(&[item("A", "a", "9")]);
        assert_eq!(ids(&merged(&base, &ours, &again).unwrap()), ["A", "C"]);
        // The first record on each of two computers, with one address twice.
        let (one, two) = (
            record(&[item("X", "a", "5")]),
            record(&[item("Y", "A", "6")]),
        );
        assert_eq!(ids(&merged(b"", &one, &two).unwrap()), ["Y"]);
        assert!(merged(&base, b"half", &base).is_none());
    }

    #[test]
    fn a_record_with_a_folder_that_is_not_plain_is_damaged() {
        let text = String::from_utf8(record(&[item("A", "a", "1")])).unwrap();
        assert!(Record::parse(text.as_bytes()).is_ok());
        for bad in ["..", "look", "a/b", ""] {
            let bad = text.replace("\"slug\": \"a\"", &format!("\"slug\": \"{bad}\""));
            assert!(Record::parse(bad.as_bytes()).is_err());
        }
        assert!(Record::parse(b"").is_err());
        assert!(Record::parse(b"{}").is_err());
    }
}
