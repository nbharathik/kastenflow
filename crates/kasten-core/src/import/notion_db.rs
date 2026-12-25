//! A Notion database's columns as a tag's properties: each column's type
//! read from its values (checkbox, number, date, link, relation, select,
//! multi-select or text), and each row's values as a note's `props`. A date
//! that is a range gets a second property for its end, and a number with a
//! unit has it in its property's name. A column whose values are of several
//! kinds is text, so that each stays as it is written.

use std::collections::HashSet;

use serde_json::{Map, Value, json};

use super::notion_choices::{MULTIS, PEOPLE, PHONES, SELECTS, in_order, is_status};
use super::notion_dates::{Slashes, moment, slashes};
use super::notion_links::{Named, Titles, relations};
use super::notion_numbers::amount;

/// One column: its name in Notion, its key in Kasten, its type.
#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Column {
    pub name: String,
    pub key: String,
    pub kind: &'static str,
    pub options: Vec<String>,
    /// For a date column with ranges: the key of the day each ends.
    pub end: Option<String>,
    /// What a number counts: `eur`, `percent`.
    pub unit: Option<&'static str>,
    /// E-mail addresses, which are links that begin with `mailto:`.
    pub mail: bool,
    /// Which comes first in its slashed dates.
    slashes: Option<Slashes>,
    /// For a relation told only by titles: the database they are in.
    pub titles: Option<usize>,
    /// Why it is text though some of its values are more.
    pub why: Option<&'static str>,
}

/// A row's values, and those that say more than a property can hold.
#[derive(Debug, Default)]
pub(crate) struct RowValues {
    pub props: Map<String, Value>,
    /// Dates with a time zone that has no offset.
    pub zones: Vec<String>,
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

fn is_url(v: &str) -> bool {
    (v.starts_with("http://") || v.starts_with("https://")) && !v.contains(char::is_whitespace)
}

fn is_mail(v: &str) -> bool {
    let plain = |c: char| !c.is_whitespace() && !",;:<>()[]\"/".contains(c);
    v.split_once('@').is_some_and(|(name, host)| {
        !name.is_empty()
            && v.chars().all(plain)
            && !host.contains('@')
            && host
                .split_once('.')
                .is_some_and(|(a, b)| !a.is_empty() && !b.is_empty())
    })
}

/// A list of choices, as Notion writes it: `, ` between them. None when it
/// could not be written back just as it is.
fn choices(v: &str) -> Option<Vec<&str>> {
    let parts: Vec<&str> = v.split(", ").collect();
    let mut seen = HashSet::new();
    let fits =
        |p: &&str| !p.is_empty() && p.trim() == *p && !p.contains(',') && p.chars().count() <= 60;
    parts
        .iter()
        .all(|p| fits(p) && seen.insert(*p))
        .then_some(parts)
}

/// Fields every page has, which a property of the same name would hide.
const TAKEN: [&str; 4] = ["title", "created", "updated", "modified"];

/// The columns after the first, which is each row's title. `titles` are the
/// names of the rows of every database of the export.
pub(crate) fn columns(headers: &[String], rows: &[Vec<String>], titles: &[Titles]) -> Vec<Column> {
    let mut taken: HashSet<String> = TAKEN.iter().map(|&k| k.to_owned()).collect();
    let mut free = |key: String| {
        (1..)
            .map(|n| match n {
                1 => key.clone(),
                n => format!("{key}_{n}"),
            })
            .find(|key| taken.insert(key.clone()))
            .unwrap_or(key)
    };
    let mut out: Vec<Column> = headers
        .iter()
        .enumerate()
        .skip(1)
        .map(|(i, name)| {
            let values: Vec<&str> = rows
                .iter()
                .filter_map(|r| r.get(i))
                .map(|v| v.trim())
                .filter(|v| !v.is_empty())
                .collect();
            let found = read_column(&prop_key(name), &values, rows.len(), titles);
            let named = |unit: &str| found.key.split('_').any(|word| word == unit);
            let key = match found.unit {
                Some(unit) if !named(unit) => format!("{}_{unit}", found.key),
                _ => found.key.clone(),
            };
            Column {
                name: name.trim().to_owned(),
                key: free(key),
                ..found
            }
        })
        .collect();
    // After every column has its own name.
    for column in &mut out {
        if column.end.is_some() {
            column.end = Some(free(format!("{}_end", column.key)));
        }
    }
    out
}

pub(crate) fn first_seen<'a>(items: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut seen = HashSet::new();
    items
        .filter(|item| seen.insert(*item))
        .map(str::to_owned)
        .collect()
}

/// What a column of `rows` rows holds, from its values.
fn read_column(key: &str, values: &[&str], rows: usize, titles: &[Titles]) -> Column {
    let of = |kind: &'static str| Column {
        key: key.to_owned(),
        kind,
        ..Column::default()
    };
    let all = |f: &dyn Fn(&str) -> bool| !values.is_empty() && values.iter().all(|v| f(v));
    let phone = PHONES.contains(&key);
    // A checkbox is never empty; a choice called Yes may be.
    if values.len() == rows && all(&|v| v == "Yes" || v == "No") {
        return of("checkbox");
    }
    let amounts: Vec<_> = values.iter().filter_map(|v| amount(v)).collect();
    let numbers = !phone && !amounts.is_empty() && amounts.len() == values.len();
    if numbers && amounts.iter().all(|a| a.unit == amounts[0].unit) {
        let unit = amounts[0].unit;
        if unit.is_some() || !SELECTS.contains(&key) {
            return Column {
                unit,
                ..of("number")
            };
        }
    }
    let order = slashes(values);
    let dates = values
        .iter()
        .filter_map(|v| moment(v, order))
        .collect::<Vec<_>>();
    if !values.is_empty() && dates.len() == values.len() {
        let ranges = dates.iter().any(|d| d.end.is_some());
        return Column {
            slashes: order,
            end: ranges.then(String::new),
            ..of("date")
        };
    }
    if all(&|v| relations(v).is_some()) {
        return of("relation");
    }
    if all(&is_url) {
        return of("url");
    }
    if all(&is_mail) {
        return Column {
            mail: true,
            ..of("url")
        };
    }
    let named = |names: &[&str]| names.contains(&key);
    if !phone && !named(&SELECTS) && !named(&MULTIS) {
        let titles = titles.iter().position(|t| all(&|v| t.split(v).is_some()));
        if titles.is_some() {
            return Column {
                titles,
                ..of("relation")
            };
        }
    }
    let either_day = order.is_none()
        && all(&|v| {
            moment(v, Some(Slashes::MonthFirst)).is_some()
                || moment(v, Some(Slashes::DayFirst)).is_some()
        });
    let several = numbers
        || !dates.is_empty()
        || (!phone && !amounts.is_empty() && amounts.len() * 2 >= values.len());
    let text = Column {
        why: if either_day {
            Some("as a date such as 03/04/2024 can be two days")
        } else if several && !named(&SELECTS) {
            Some("as its values are of several kinds")
        } else {
            None
        },
        ..of("text")
    };
    if either_day || (several && !named(&SELECTS)) || phone {
        return text;
    }
    let lists: Option<Vec<Vec<&str>>> = values.iter().map(|v| choices(v)).collect();
    let Some(lists) = lists.filter(|lists| !lists.is_empty()) else {
        return text;
    };
    let count: usize = lists.iter().map(Vec::len).sum();
    let options = first_seen(lists.iter().flatten().copied());
    // Words that come again and again are choices; those that hardly do are text.
    let again = options.len() * 4 <= count * 3;
    let several = lists.iter().any(|l| l.len() > 1);
    let kind = if several && (again || named(&MULTIS) || named(&PEOPLE)) || named(&MULTIS) {
        "multi_select"
    } else if !several && options.len() <= 20 && (again || named(&SELECTS) || named(&PEOPLE)) {
        "select"
    } else {
        return text;
    };
    Column {
        options: in_order(key, options),
        ..of(kind)
    }
}

/// A row's values as `props`, relations as the ids `find` gives the pages.
pub(crate) fn props(
    columns: &[Column],
    row: &[String],
    titles: &[Titles],
    find: impl Fn(&Named, &Column) -> Option<String>,
) -> RowValues {
    let mut found = RowValues::default();
    for (i, column) in columns.iter().enumerate() {
        let whole = row.get(i + 1).map_or("", String::as_str);
        let raw = whole.trim();
        if raw.is_empty() {
            continue;
        }
        // What cannot be read as the column's kind stays as it is written.
        let mut end = None;
        let value = match column.kind {
            "checkbox" => json!(raw == "Yes"),
            "number" => amount(raw).map_or(json!(raw), |a| a.value),
            "date" => match moment(raw, column.slashes) {
                Some(date) => {
                    end = column.end.clone().zip(date.end);
                    if date.zone_lost {
                        found.zones.push(format!("{} {raw}", column.name));
                    }
                    json!(date.start)
                }
                None => json!(raw),
            },
            "relation" => {
                let (mut here, mut lost) = (Vec::new(), Vec::new());
                for page in named_in(raw, column, titles) {
                    match find(&page, column) {
                        Some(id) => here.push(Value::String(id)),
                        None => lost.push(page.title),
                    }
                }
                if !lost.is_empty() {
                    found.lost.push((column.name.clone(), lost));
                }
                if here.is_empty() {
                    continue;
                }
                Value::Array(here)
            }
            "multi_select" => json!(raw.split(", ").collect::<Vec<_>>()),
            "url" if column.mail => json!(format!("mailto:{raw}")),
            "text" => json!(whole.replace("\r\n", "\n")),
            _ => json!(raw),
        };
        found.props.insert(column.key.clone(), value);
        if let Some((key, end)) = end {
            found.props.insert(key, json!(end));
        }
    }
    found
}

/// The pages a relation's cell names.
fn named_in(raw: &str, column: &Column, titles: &[Titles]) -> Vec<Named> {
    let by_title = || titles.get(column.titles?)?.split(raw);
    relations(raw).or_else(by_title).unwrap_or_else(|| {
        vec![Named {
            title: raw.to_owned(),
            id: None,
        }]
    })
}

/// The table an export shows of a database: the columns it had, and all rows
/// in its order.
#[derive(Debug, Default)]
pub(crate) struct Shown {
    /// The keys of its columns, when it did not show all.
    pub columns: Option<Vec<String>>,
    /// The ids of the rows.
    pub order: Vec<String>,
}

/// The column a board is made by, and the one a calendar is.
pub(crate) fn board(columns: &[Column]) -> Option<&Column> {
    columns
        .iter()
        .find(|c| c.kind == "select" && is_status(&c.key, &c.options))
}

pub(crate) fn calendar(columns: &[Column]) -> Option<&Column> {
    let own = |c: &&Column| {
        let mut names = CLOCKS.iter().flat_map(|names| names.iter());
        !names.any(|name| c.name.eq_ignore_ascii_case(name))
    };
    columns.iter().filter(|c| c.kind == "date").find(own)
}

/// What Notion calls the times it keeps by itself: when a page was made, and
/// last changed.
const CLOCKS: [&[&str]; 2] = [&["Created time"], &["Last edited time", "Last edited"]];

/// When a row was made and last changed, where its database has columns for that.
pub(crate) fn clocks(columns: &[Column], props: &Map<String, Value>) -> [Option<String>; 2] {
    CLOCKS.map(|names| {
        let column = columns
            .iter()
            .filter(|c| c.kind == "date")
            .find(|c| names.iter().any(|n| c.name.eq_ignore_ascii_case(n)))?;
        props.get(&column.key)?.as_str().map(str::to_owned)
    })
}

/// The tag schema for a database: its columns, a table, a board by its
/// status and a calendar by its first date.
pub(crate) fn schema(columns: &[Column], shown: &Shown) -> Value {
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
    let table = |name: &str| {
        let mut view = Map::new();
        view.insert("name".to_owned(), json!(name));
        view.insert("type".to_owned(), json!("table"));
        view
    };
    let mut first = table(if shown.columns.is_some() {
        "Table"
    } else {
        "All"
    });
    if let Some(keys) = &shown.columns {
        first.insert("columns".to_owned(), json!(keys));
    }
    let mut views = vec![first];
    if shown.columns.is_some() {
        views.push(table("All"));
    }
    if !shown.order.is_empty() {
        for view in &mut views {
            view.insert("order".to_owned(), json!(shown.order));
        }
    }
    let mut views: Vec<Value> = views.into_iter().map(Value::Object).collect();
    if let Some(status) = board(columns) {
        views.push(json!({"name": "Board", "type": "kanban", "group_by": status.key}));
    }
    if let Some(date) = calendar(columns) {
        views.push(json!({"name": "Calendar", "type": "calendar", "date": date.key}));
    }
    json!({"properties": properties, "views": views})
}

#[cfg(test)]
#[path = "notion_db_tests.rs"]
mod tests;
