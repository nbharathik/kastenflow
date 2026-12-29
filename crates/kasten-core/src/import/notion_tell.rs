//! What the plan and the report say of a Notion database: the kinds its
//! columns were read as, and the views made for it, as an export holds
//! neither.

use std::collections::HashSet;

use super::notion_db::{Column, Shown, board, calendar, prop_key};
use super::notion_read::Database;
use super::plan::{in_words, plural};

/// What a column became, in a few words.
fn kind(column: &Column, files: bool) -> String {
    if files {
        return "files, shown on the page".to_owned();
    }
    let mut said = match column.kind {
        "checkbox" => "a checkbox".to_owned(),
        "number" => match column.unit {
            Some("percent") => "a number in percent".to_owned(),
            Some(unit) => format!("a number in {}", unit.to_uppercase()),
            None => "a number".to_owned(),
        },
        "date" => match &column.end {
            Some(end) => format!("a date, with the end of a range in `{end}`"),
            None => "a date".to_owned(),
        },
        "url" if column.mail => "e-mail addresses, as links".to_owned(),
        "url" => "a link".to_owned(),
        "relation" => "links to pages".to_owned(),
        "select" => format!("a choice of {}", column.options.len()),
        "multi_select" => format!("several choices of {}", column.options.len()),
        _ => match column.why {
            Some(why) => format!("text, {why}"),
            None => "text".to_owned(),
        },
    };
    if column.key != prop_key(&column.name) {
        said.push_str(&format!(" (`{}`)", column.key));
    }
    said
}

/// What is told of a database that comes in as a new tag.
pub(crate) fn database(db: &Database, tag: &str, files: &HashSet<usize>, shown: &Shown) -> String {
    let columns: Vec<String> = db
        .columns
        .iter()
        .enumerate()
        .map(|(i, c)| format!("{}: {}", c.name, kind(c, files.contains(&i))))
        .collect();
    let mut out = format!(
        "The database “{}” is the tag `{tag}` now, with {}.",
        db.title,
        plural(db.rows.len(), "page", "pages")
    );
    if !columns.is_empty() {
        out.push_str(&format!(
            " The export does not say what kind a column is, so each was read from its values. {}.",
            columns.join("; ")
        ));
    }
    let mut views = vec!["a table".to_owned()];
    let properties: Vec<Column> = db
        .columns
        .iter()
        .enumerate()
        .filter(|(i, _)| !files.contains(i))
        .map(|(_, c)| c.clone())
        .collect();
    if let Some(by) = board(&properties) {
        views.push(format!("a board by {}", by.name));
    }
    if let Some(by) = calendar(&properties) {
        views.push(format!("a calendar by {}", by.name));
    }
    let made = match views.as_slice() {
        [one] => format!("{one} was"),
        _ => format!("{} were", in_words(&views)),
    };
    out.push_str(&format!(" It holds no views either: {made} made for it."));
    if properties.iter().any(|c| !c.options.is_empty()) {
        out.push_str(" Nor does it have the colours of choices, which get the app's own.");
    }
    if shown.columns.is_some() {
        out.push_str(" The first table has the columns the exported view showed.");
    }
    let listed = db.view.as_ref().map(|v| v.len().saturating_sub(1));
    if let Some(n) = listed.filter(|n| *n < db.rows.len()) {
        out.push_str(&format!(
            " That view listed {n} of the {} pages; its filter is not in the export, so all are shown.",
            db.rows.len()
        ));
    }
    out
}
