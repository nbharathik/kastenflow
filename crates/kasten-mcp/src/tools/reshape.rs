//! Tools over many pages: merge them, split one, find the ones that say the
//! same thing twice.

use std::collections::HashMap;

use kasten_core::agent::AgentOp;
use kasten_core::pages::BlockRef;
use kasten_core::{Error, Kasten, NoteMeta, Result};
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
pub(crate) fn folder(k: &Kasten, reference: &str) -> Result<String> {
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
