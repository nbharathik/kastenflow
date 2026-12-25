//! A whole project in one look: its state, its pages as a tree with their
//! headings, and what else is in it. A long one comes in parts, as a long note
//! does, so one look never costs more than a long read.

use std::collections::{HashMap, HashSet};

use kasten_core::extract::extract;
use kasten_core::frontmatter::split;
use kasten_core::structure::arranged;
use kasten_core::{Error, Kasten, NoteMeta, Result, today};
use serde_json::{Value, json};

use super::as_json;
use super::reshape::folder;
use crate::params_reshape::ProjectOutlineArgs;

/// The most the tree of pages comes to in one answer, in bytes: beyond it the headings are left out, and then the pages
/// that follow are for another call.
const LONGEST: usize = 24_000;
/// The most names of cards, boards, decks or diagrams in one answer.
const MOST_NAMES: usize = 50;

/// A page and how deep it stands.
type Row = (usize, NoteMeta);

/// The pages as the project shows them, each followed by the ones below it.
fn in_order(notes: Vec<NoteMeta>) -> Vec<Row> {
    let ids: HashSet<String> = notes.iter().filter_map(|n| n.id.clone()).collect();
    let mut under: HashMap<String, Vec<NoteMeta>> = HashMap::new();
    let mut roots = Vec::new();
    for note in notes {
        match note.parent.clone().filter(|p| ids.contains(p)) {
            Some(parent) => under.entry(parent).or_default().push(note),
            None => roots.push(note),
        }
    }
    // The project's own page is not one of the pages: only the order it keeps is looked at.
    let mut waiting: Vec<Row> = arranged(&[], roots)
        .into_iter()
        .rev()
        .map(|n| (0, n))
        .collect();
    let mut out = Vec::new();
    while let Some((depth, note)) = waiting.pop() {
        let children = note.id.as_deref().and_then(|id| under.remove(id));
        let children = arranged(&note.children_order, children.unwrap_or_default());
        waiting.extend(children.into_iter().rev().map(|n| (depth + 1, n)));
        out.push((depth, note));
    }
    // Pages that name each other as the one above stand under nothing: they are not kept quiet about.
    let mut lost: Vec<NoteMeta> = under.into_values().flatten().collect();
    lost.sort_by(|a, b| a.path.cmp(&b.path));
    out.extend(lost.into_iter().map(|n| (0, n)));
    out
}

/// Only `path` and the pages below it.
fn branch(rows: Vec<Row>, path: &str) -> Result<Vec<Row>> {
    let mut rows = rows.into_iter().skip_while(|(_, n)| n.path != path);
    let Some(top) = rows.next() else {
        return Err(Error::Invalid(format!(
            "{path} is not one of this project's pages"
        )));
    };
    let depth = top.0;
    let below = rows.take_while(|row| row.0 > depth);
    Ok(std::iter::once(top.clone())
        .chain(below)
        .map(|(at, note)| (at - depth, note))
        .collect())
}

/// A page's line in the outline, with its headings under it.
fn lines(k: &Kasten, (depth, note): &Row, headings: bool) -> String {
    let pad = "  ".repeat(*depth);
    let short = note
        .path
        .splitn(3, '/')
        .nth(2)
        .unwrap_or(note.path.as_str());
    let tags: String = note.tags.iter().map(|t| format!(" #{t}")).collect();
    let locked = if note.locked { ", locked" } else { "" };
    let mut out = format!(
        "{pad}- {} ({short}, {} words{locked}){tags}\n",
        note.title, note.words
    );
    if headings && let Ok(file) = k.vault().read(&note.path) {
        for heading in extract(split(&file.text).body).headings {
            let marks = "#".repeat(usize::from(heading.level));
            out.push_str(&format!("{pad}    {marks} {}\n", heading.text));
        }
    }
    out
}

/// The lines of as many of `rows` as fit, and how many those are; the first is always there.
fn fitting(k: &Kasten, rows: &[Row], headings: bool) -> (String, usize) {
    let mut out = String::new();
    for (count, row) in rows.iter().enumerate() {
        let next = lines(k, row, headings);
        if count > 0 && out.len() + next.len() > LONGEST {
            return (out, count);
        }
        out.push_str(&next);
    }
    (out, rows.len())
}

/// The names of one kind of thing in the project, not more than are quickly read, and how many there are if that is more.
fn put_names(out: &mut Value, key: &str, mut names: Vec<String>) {
    let all = names.len();
    if all == 0 {
        return;
    }
    names.truncate(MOST_NAMES);
    out[key] = json!(names);
    if all > MOST_NAMES {
        out[format!("{key}_total")] = json!(all);
    }
}

/// What the project is and what it holds besides pages.
fn about(k: &Kasten, folder: &str, notes: &[NoteMeta], out: &mut Value) -> Result<()> {
    let summary = k
        .project_summaries(&today())?
        .into_iter()
        .find(|p| p.folder == folder);
    if let Some(p) = summary {
        out["title"] = json!(p.title);
        out["status"] = json!(p.status);
        for (key, value) in [
            ("summary", json!(p.summary)),
            ("health", json!(p.health)),
            ("standing", as_json(&p.standing)?),
            ("next_action", as_json(&p.next_action)?),
            ("review_after", json!(p.review_after)),
            ("paused_until", json!(p.paused_until)),
            ("paused_for", json!(p.paused_for)),
        ] {
            if !value.is_null() {
                out[key] = value;
            }
        }
        out["todos"] = as_json(p.checklist)?;
    }
    let within = |project: &Option<String>| project.as_deref() == Some(folder);
    let of_kind = |kind: &'static str| notes.iter().filter(move |n| n.kind == kind);
    put_names(
        out,
        "cards",
        of_kind("card").map(|n| n.title.clone()).collect(),
    );
    let boards = k.boards()?.into_iter().filter(|b| within(&b.project));
    put_names(out, "boards", boards.map(|b| b.title).collect());
    let decks = k.decks()?.into_iter().filter(|d| within(&d.project));
    put_names(out, "decks", decks.map(|d| d.title).collect());
    let diagrams = k.diagrams()?.into_iter().filter(|d| within(&d.project));
    put_names(out, "diagrams", diagrams.map(|d| d.title).collect());
    let days = of_kind("journal").count();
    if days > 0 {
        out["journal_days"] = json!(days);
    }
    Ok(())
}

pub(crate) fn project_outline(k: &Kasten, a: ProjectOutlineArgs) -> Result<Value> {
    let folder = folder(k, &a.project)?;
    let below = a.page.map(|page| k.resolve(&page)).transpose()?;
    let notes: Vec<NoteMeta> = k
        .list()?
        .into_iter()
        .filter(|n| n.project.as_deref() == Some(folder.as_str()))
        .collect();
    let pages = notes
        .iter()
        .filter(|n| !matches!(n.kind.as_str(), "project" | "card" | "journal" | "chat"))
        .cloned()
        .collect();
    let mut rows = in_order(pages);
    if let Some(path) = &below {
        rows = branch(rows, path)?;
    }
    let from = a.from.unwrap_or(1).max(1);
    if from > rows.len().max(1) {
        return Err(Error::Invalid(format!(
            "There are {} pages, so none at {from}",
            rows.len()
        )));
    }
    let asked = &rows[from - 1..];
    let (mut text, mut shown) = fitting(k, asked, !a.pages_only);
    let headless = !a.pages_only && shown < asked.len();
    if headless {
        (text, shown) = fitting(k, asked, false);
    }

    let mut out = json!({ "folder": folder });
    // The next part, and one page with what is below it, are asked for the pages alone.
    if from == 1 && below.is_none() {
        about(k, &folder, &notes, &mut out)?;
    }
    out["pages"] = json!(text);
    let mut notes = Vec::new();
    if headless {
        notes.push("The headings are left out: this is long. With `page` you get one page and those below it with their headings, and read_note with a heading reads one part of a page".to_owned());
    }
    let last = from - 1 + shown;
    if last < rows.len() {
        out["pages_total"] = json!(rows.len());
        out["next"] = json!({ "from": last + 1 });
        notes.push(format!(
            "These are pages {from} to {last} of {}. Call again with `from`: {} for the next ones",
            rows.len(),
            last + 1
        ));
    }
    if !notes.is_empty() {
        out["note"] = json!(notes.join(". "));
    }
    Ok(out)
}
