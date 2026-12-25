//! A Notion database's columns as a tag's properties: each column's type
//! read from its values (checkbox, number, date, URL, relation, select,
//! multi-select or text), and each row's values as a note's `props`. A date
//! that is a range gets a second property for its end.

use std::collections::HashSet;

use serde_json::{Map, Value, json};

use super::days::parse_day;
use super::markdown::percent_decode;
use super::outline_text::typed;

/// One column: its name in Notion, its key in Kasten, its type.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Column {
    pub name: String,
    pub key: String,
    pub kind: &'static str,
    pub options: Vec<String>,
    /// For a date column with ranges: the key of the day each ends.
    pub end: Option<String>,
}

/// A row's values, and those that say more than a property can hold.
#[derive(Debug, Default)]
pub(crate) struct RowValues {
    pub props: Map<String, Value>,
    pub inexact: Vec<String>,
    /// Pages a relation names that did not come in: the column, and their names.
    pub lost: Vec<(String, Vec<String>)>,
}

/// A column name as a property key: `Due date` → `due_date`.
pub(crate) fn prop_key(name: &str) -> String {
    let mut key = String::new();
    for c in name.trim().chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() {
            key.push(c);
        } else if !key.is_empty() && !key.ends_with('_') {
            key.push('_');
        }
    }
    let key = key.trim_end_matches('_').to_owned();
    if key.is_empty() {
        "property".to_owned()
    } else {
        key
    }
}

/// A date as Notion writes one (`September 20, 2026`, with a time or as a
/// range, or `2026-09-20`), as `YYYY-MM-DD`.
pub(crate) fn notion_date(text: &str) -> Option<String> {
    let start = text.split('→').next()?.trim();
    // Up to the year: a time after it is left out.
    let bytes = start.as_bytes();
    let end = (0..bytes.len().saturating_sub(3))
        .find(|&i| bytes[i..i + 4].iter().all(u8::is_ascii_digit))
        .map(|i| i + 4)?;
    let hour = start[end..].trim_start();
    let timed = hour.starts_with(|c: char| c.is_ascii_digit()) && hour.contains(':');
    let candidates = [start, if timed { &start[..end] } else { start }];
    let formats = [
        "MMMM D, YYYY",
        "MMM D, YYYY",
        "D MMMM YYYY",
        "YYYY-MM-DD",
        "YYYY/MM/DD",
        "MM/DD/YYYY",
    ];
    candidates
        .iter()
        .flat_map(|c| formats.iter().map(move |f| parse_day(f, c)))
        .flatten()
        .next()
}

/// A date at the start of `text` as a mention writes it (`September 20, 2026
/// 2:00 PM`): the day, the time, and how long it is.
pub(crate) fn notion_moment(text: &str) -> Option<(String, Option<String>, usize)> {
    let digits = text.find(|c: char| c.is_ascii_digit() || c == '\n')?;
    let year = text[digits..].find(", ")? + digits + 2;
    let end = year + 4;
    let written = text.get(..end).filter(|_| digits <= 10)?;
    let day = parse_day("MMMM D, YYYY", written).or_else(|| parse_day("MMM D, YYYY", written))?;
    match clock(&text[end..]) {
        Some((time, len)) => Some((day, Some(time), end + len)),
        None => Some((day, None, end)),
    }
}

/// A time after a date, ` 2:00 PM` or ` 14:00`, as `14:00`, and its length.
fn clock(text: &str) -> Option<(String, usize)> {
    let rest = text.strip_prefix(' ')?;
    let (hour, after) = rest.split_once(':')?;
    let minute = after.get(..2)?;
    if hour.is_empty() || hour.len() > 2 {
        return None;
    }
    let (hour, minute): (u32, u32) = (hour.parse().ok()?, minute.parse().ok()?);
    let len = 1 + rest.find(':')? + 3;
    let (hour, len) = match text.get(len..len + 3) {
        Some(" AM") => (hour % 12, len + 3),
        Some(" PM") => (hour % 12 + 12, len + 3),
        _ => (hour, len),
    };
    (hour < 24 && minute < 60).then(|| (format!("{hour:02}:{minute:02}"), len))
}

/// The two ends of a range of dates.
fn range(text: &str) -> (&str, Option<&str>) {
    match text.split_once('→') {
        Some((from, to)) => (from.trim(), Some(to.trim())),
        None => (text.trim(), None),
    }
}

/// Whether a date says an hour too.
fn has_hour(text: &str) -> bool {
    let (from, to) = range(text);
    from.contains(':') || to.is_some_and(|to| to.contains(':'))
}

/// Notion's ids in a relation cell: `Title (Title%20<32 hex>.md), …`, or
/// in a `notion.so` address: runs of exactly 32 hex digits.
pub(crate) fn notion_ids(text: &str) -> Vec<String> {
    let text = percent_decode(text);
    let bytes = text.as_bytes();
    let mut ids = Vec::new();
    let mut run = 0;
    for (i, b) in bytes.iter().enumerate() {
        if b.is_ascii_hexdigit() {
            run += 1;
        } else {
            if run == 32 {
                ids.push(text[i - 32..i].to_lowercase());
            }
            run = 0;
        }
    }
    if run == 32 {
        ids.push(text[bytes.len() - 32..].to_lowercase());
    }
    ids
}

/// The pages a relation cell names, each with its id.
fn relations(cell: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut rest = cell;
    for id in notion_ids(cell) {
        let Some(at) = rest.to_lowercase().find(&id) else {
            continue;
        };
        let end = rest[at..]
            .find(')')
            .map_or(rest.len(), |close| at + close + 1);
        let named = rest[..at].rfind(" (").unwrap_or(at);
        let title = rest[..named].trim_matches([',', ' ']);
        out.push((if title.is_empty() { &id } else { title }.to_owned(), id));
        rest = &rest[end..];
    }
    out
}

/// A number, and written here just as it is there: `0301234567`, `+49151` and
/// `1.50` stay text.
fn is_number(v: &str) -> bool {
    typed(v).is_number()
}

/// A day or a range of days, whose hour at most is left out.
fn is_date(v: &str) -> bool {
    let (from, to) = range(v);
    notion_date(from).is_some() && to.is_none_or(|to| notion_date(to).is_some() || to.contains(':'))
}

fn is_url(v: &str) -> bool {
    v.starts_with("http://") || v.starts_with("https://")
}

fn parts(v: &str) -> impl Iterator<Item = &str> {
    v.split(',').map(str::trim).filter(|p| !p.is_empty())
}

/// Columns named for one choice of a few, even when they hold numbers
/// (a priority of 1 to 3).
const SELECTS: [&str; 9] = [
    "status", "stage", "state", "type", "category", "priority", "kind", "phase", "level",
];
const MULTIS: [&str; 5] = ["tags", "labels", "topics", "categories", "keywords"];

/// The columns after the first, which is each row's title.
pub(crate) fn columns(headers: &[String], rows: &[Vec<String>]) -> Vec<Column> {
    let mut taken: HashSet<String> = HashSet::new();
    let mut free = |key: String| {
        (1..)
            .map(|n| match n {
                1 => key.clone(),
                n => format!("{key}_{n}"),
            })
            .find(|key| taken.insert(key.clone()))
            .unwrap_or(key)
    };
    let keys: Vec<String> = headers.iter().skip(1).map(|h| free(prop_key(h))).collect();
    headers
        .iter()
        .skip(1)
        .zip(keys)
        .enumerate()
        .map(|(i, (name, key))| {
            let i = i + 1;
            let values: Vec<&str> = rows
                .iter()
                .filter_map(|r| r.get(i))
                .map(|v| v.trim())
                .filter(|v| !v.is_empty())
                .collect();
            let (kind, options) = kind_of(&key, &values);
            let ranges = kind == "date" && values.iter().any(|v| range(v).1.is_some());
            Column {
                end: ranges.then(|| free(format!("{key}_end"))),
                name: name.trim().to_owned(),
                key,
                kind,
                options,
            }
        })
        .collect()
}

fn first_seen<'a>(items: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for item in items {
        if !out.iter().any(|o| o == item) {
            out.push(item.to_owned());
        }
    }
    out
}

fn kind_of(key: &str, values: &[&str]) -> (&'static str, Vec<String>) {
    let all = |f: fn(&str) -> bool| !values.is_empty() && values.iter().all(|v| f(v));
    if all(|v| v.eq_ignore_ascii_case("yes") || v.eq_ignore_ascii_case("no")) {
        return ("checkbox", Vec::new());
    }
    if all(is_number) && !SELECTS.contains(&key) {
        return ("number", Vec::new());
    }
    if all(is_date) {
        return ("date", Vec::new());
    }
    if all(is_url) {
        return ("url", Vec::new());
    }
    if all(|v| !notion_ids(v).is_empty() && v.contains('(')) {
        return ("relation", Vec::new());
    }
    let short = values.iter().all(|v| v.chars().count() <= 60);
    let split: Vec<&str> = values.iter().flat_map(|v| parts(v)).collect();
    let repeats = |items: &[&str]| {
        let distinct = first_seen(items.iter().copied()).len();
        distinct < items.len()
    };
    if short && values.iter().any(|v| v.contains(',')) && (repeats(&split) || MULTIS.contains(&key))
    {
        return ("multi_select", first_seen(split.into_iter()));
    }
    let distinct = first_seen(values.iter().copied());
    if short
        && !values.is_empty()
        && distinct.len() <= 20
        && (repeats(values) || SELECTS.contains(&key) || MULTIS.contains(&key))
    {
        let kind = if MULTIS.contains(&key) {
            "multi_select"
        } else {
            "select"
        };
        return (kind, distinct);
    }
    ("text", Vec::new())
}

/// A row's values as `props`, relations as the ids `ids` gives Notion's.
pub(crate) fn props(
    columns: &[Column],
    row: &[String],
    ids: impl Fn(&str) -> Option<String>,
) -> RowValues {
    let mut found = RowValues::default();
    for (i, column) in columns.iter().enumerate() {
        let raw = row.get(i + 1).map_or("", |v| v.trim());
        if raw.is_empty() {
            continue;
        }
        let value = match column.kind {
            "checkbox" => json!(raw.eq_ignore_ascii_case("yes")),
            "number" => typed(raw),
            "date" => notion_date(raw).map_or(Value::Null, Value::String),
            "relation" => {
                let (here, lost): (Vec<_>, Vec<_>) = relations(raw)
                    .into_iter()
                    .map(|(title, id)| ids(&id).map(Value::String).ok_or(title))
                    .partition(Result::is_ok);
                let lost: Vec<String> = lost.into_iter().filter_map(Result::err).collect();
                if !lost.is_empty() {
                    found.lost.push((column.name.clone(), lost));
                }
                match here.into_iter().flatten().collect::<Vec<_>>() {
                    none if none.is_empty() => Value::Null,
                    here => Value::Array(here),
                }
            }
            "multi_select" => Value::Array(parts(raw).map(|p| json!(p)).collect()),
            _ => json!(raw),
        };
        if !value.is_null() {
            found.props.insert(column.key.clone(), value);
        }
        if column.kind == "date" {
            let to = range(raw).1.and_then(notion_date);
            if let (Some(key), Some(to)) = (&column.end, to) {
                found.props.insert(key.clone(), json!(to));
            }
            if has_hour(raw) {
                found.inexact.push(format!("{} {raw}", column.name));
            }
        }
    }
    found
}

/// The tag schema for a database: its columns, a table, a board by the
/// first select column and a calendar by the first date column.
pub(crate) fn schema(columns: &[Column]) -> Value {
    let properties: Vec<Value> = columns
        .iter()
        .flat_map(|c| {
            let mut entry = Map::new();
            entry.insert("key".to_owned(), json!(c.key));
            entry.insert("type".to_owned(), json!(c.kind));
            if !c.options.is_empty() {
                entry.insert("options".to_owned(), json!(c.options));
            }
            let end = c.end.iter().map(|key| json!({"key": key, "type": "date"}));
            std::iter::once(Value::Object(entry))
                .chain(end)
                .collect::<Vec<_>>()
        })
        .collect();
    let mut views = vec![json!({"name": "All", "type": "table"})];
    if let Some(select) = columns.iter().find(|c| c.kind == "select") {
        views.push(json!({"name": "Board", "type": "kanban", "group_by": select.key}));
    }
    if let Some(date) = columns.iter().find(|c| c.kind == "date") {
        views.push(json!({"name": "Calendar", "type": "calendar", "date": date.key}));
    }
    json!({"properties": properties, "views": views})
}

#[cfg(test)]
#[path = "notion_db_tests.rs"]
mod tests;
