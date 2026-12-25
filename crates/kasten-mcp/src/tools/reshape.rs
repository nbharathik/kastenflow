//! Tools over many pages: merge them, split one, find the ones that say the
//! same thing twice, and a whole project in one look.

use std::collections::{HashMap, HashSet};

use kasten_core::agent::AgentOp;
use kasten_core::extract::extract;
use kasten_core::frontmatter::split;
use kasten_core::pages::BlockRef;
use kasten_core::structure::arranged;
use kasten_core::{Error, Kasten, NoteMeta, Result, today};
use serde_json::{Value, json};

use super::as_json;
use super::lookup::Lookup;
use super::structure::project_page;
use crate::params_reshape::*;

pub(crate) fn merge_notes(k: &dyn Lookup, a: MergeNotesArgs) -> Result<AgentOp> {
    Ok(AgentOp::MergeNotes {
        into: k.resolve(&a.into)?,
        from: a
            .from
            .iter()
            .map(|note| k.resolve(note))
            .collect::<Result<_>>()?,
    })
}

pub(crate) fn split_page(k: &dyn Lookup, a: SplitPageArgs) -> Result<AgentOp> {
    let blocks = a
        .blocks
        .into_iter()
        .map(|block| {
            serde_json::from_value::<BlockRef>(block).map_err(|err| {
                Error::Invalid(format!(
                    "A block is {{\"block\": \"b3\", \"hash\": \"…\"}} as read_page_blocks gave it: {err}. Nothing was written"
                ))
            })
        })
        .collect::<Result<Vec<_>>>()?;
    Ok(AgentOp::SplitPage {
        path: k.resolve(&a.note)?,
        headings: a.headings,
        level: a.level,
        blocks,
        title: a.title,
        into: a.into.map(|page| k.resolve(&page)).transpose()?,
    })
}

/// A project's folder from its title, folder name or page.
fn folder(k: &Kasten, reference: &str) -> Result<String> {
    let page = project_page(k, reference)?;
    page.strip_prefix("projects/")
        .and_then(|rest| rest.split_once('/'))
        .map(|(folder, _)| folder.to_owned())
        .ok_or_else(|| Error::Invalid(format!("“{reference}” is not a project")))
}

pub(crate) fn find_duplicates(k: &Kasten, a: FindDuplicatesArgs) -> Result<Value> {
    let project = a.project.map(|p| folder(k, &p)).transpose()?;
    let of = a.note.map(|n| k.resolve(&n)).transpose()?;
    let found = k.duplicates(project.as_deref(), of.as_deref())?;
    let notes: HashMap<String, NoteMeta> =
        k.list()?.into_iter().map(|n| (n.path.clone(), n)).collect();
    let told = |path: &str| match notes.get(path) {
        Some(n) => {
            json!({ "path": n.path, "title": n.title, "words": n.words, "updated": n.updated })
        }
        None => json!({ "path": path }),
    };
    let pairs: Vec<Value> = found
        .iter()
        .take(a.limit.unwrap_or(20).clamp(1, 200))
        .map(|f| {
            Ok(json!({
                "why": as_json(f.why)?,
                "shared_percent": f.shared,
                "notes": [told(&f.a), told(&f.b)],
            }))
        })
        .collect::<Result<_>>()?;
    Ok(json!({ "total": found.len(), "pairs": pairs }))
}

/// An outline with its headings stops being short somewhere: beyond this many bytes the headings are left out.
const LONGEST_OUTLINE: usize = 24_000;

/// A page's line in the outline, with its headings under it.
fn lines(k: &Kasten, note: &NoteMeta, depth: usize, headings: bool, out: &mut String) {
    let pad = "  ".repeat(depth);
    let short = note
        .path
        .splitn(3, '/')
        .nth(2)
        .unwrap_or(note.path.as_str());
    let tags: String = note.tags.iter().map(|t| format!(" #{t}")).collect();
    let locked = if note.locked { ", locked" } else { "" };
    out.push_str(&format!(
        "{pad}- {} ({short}, {} words{locked}){tags}\n",
        note.title, note.words
    ));
    if !headings {
        return;
    }
    let Ok(file) = k.vault().read(&note.path) else {
        return;
    };
    for heading in extract(split(&file.text).body).headings {
        let marks = "#".repeat(usize::from(heading.level));
        out.push_str(&format!("{pad}    {marks} {}\n", heading.text));
    }
}

fn outline(k: &Kasten, notes: &[NoteMeta], headings: bool) -> String {
    let ids: HashSet<&str> = notes.iter().filter_map(|n| n.id.as_deref()).collect();
    let mut under: HashMap<&str, Vec<NoteMeta>> = HashMap::new();
    let mut roots = Vec::new();
    for note in notes {
        match note.parent.as_deref().filter(|p| ids.contains(p)) {
            Some(parent) => under.entry(parent).or_default().push(note.clone()),
            None => roots.push(note.clone()),
        }
    }
    // The project's own page is not one of the pages: only the order it keeps is looked at.
    let mut out = String::new();
    let mut seen = HashSet::new();
    let mut waiting: Vec<(usize, NoteMeta)> = arranged(&[], roots)
        .into_iter()
        .rev()
        .map(|n| (0, n))
        .collect();
    while let Some((depth, note)) = waiting.pop() {
        if !seen.insert(note.path.clone()) {
            continue;
        }
        lines(k, &note, depth, headings, &mut out);
        let children = note
            .id
            .as_deref()
            .and_then(|id| under.remove(id))
            .unwrap_or_default();
        let children = arranged(&note.children_order, children);
        waiting.extend(children.into_iter().rev().map(|n| (depth + 1, n)));
    }
    out
}

pub(crate) fn project_outline(k: &Kasten, a: ProjectOutlineArgs) -> Result<Value> {
    let folder = folder(k, &a.project)?;
    let within = |project: &Option<String>| project.as_deref() == Some(folder.as_str());
    let notes: Vec<NoteMeta> = k
        .list()?
        .into_iter()
        .filter(|n| within(&n.project))
        .collect();
    let of_kind = |kind: &str| -> Vec<NoteMeta> {
        notes.iter().filter(|n| n.kind == kind).cloned().collect()
    };
    let pages: Vec<NoteMeta> = notes
        .iter()
        .filter(|n| !matches!(n.kind.as_str(), "project" | "card" | "journal" | "chat"))
        .cloned()
        .collect();
    let mut text = outline(k, &pages, !a.pages_only);
    let shortened = !a.pages_only && text.len() > LONGEST_OUTLINE;
    if shortened {
        text = outline(k, &pages, false);
    }
    let summary = k
        .project_summaries(&today())?
        .into_iter()
        .find(|p| p.folder == folder);
    let mut out = json!({ "folder": folder });
    if let Some(p) = summary {
        out["title"] = json!(p.title);
        out["status"] = json!(p.status);
        for (key, value) in [
            ("summary", json!(p.summary)),
            ("health", json!(p.health)),
            ("next_action", as_json(&p.next_action)?),
            ("review_after", json!(p.review_after)),
        ] {
            if !value.is_null() {
                out[key] = value;
            }
        }
        out["todos"] = as_json(p.checklist)?;
    }
    out["pages"] = json!(text);
    let cards: Vec<String> = of_kind("card").into_iter().map(|n| n.title).collect();
    let boards: Vec<String> = k
        .boards()?
        .into_iter()
        .filter(|b| within(&b.project))
        .map(|b| b.title)
        .collect();
    let decks: Vec<String> = k
        .decks()?
        .into_iter()
        .filter(|d| within(&d.project))
        .map(|d| d.title)
        .collect();
    let diagrams: Vec<String> = k
        .diagrams()?
        .into_iter()
        .filter(|d| within(&d.project))
        .map(|d| d.title)
        .collect();
    let days = of_kind("journal").len();
    for (key, list) in [
        ("cards", cards),
        ("boards", boards),
        ("decks", decks),
        ("diagrams", diagrams),
    ] {
        if !list.is_empty() {
            out[key] = json!(list);
        }
    }
    if days > 0 {
        out["journal_days"] = json!(days);
    }
    if shortened {
        out["note"] = json!(
            "The headings are left out: this project is long. read_note with a heading reads one part of a page"
        );
    }
    Ok(out)
}
