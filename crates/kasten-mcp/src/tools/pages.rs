//! The page-block tools: `read_page_blocks` lists a page as blocks with ids
//! and hashes, and `edit_page` changes it with steps that name them. The core
//! cuts the bytes (kasten_core::pages); nothing here touches a file.

use kasten_core::agent::AgentOp;
use kasten_core::pages::{PageStep, whole_texts};
use kasten_core::{Error, Kasten, Result};
use serde_json::Value;

use super::as_json;
use super::lookup::Lookup;
use crate::params_pages::*;

/// The blocks a read lists when it is not asked for more or fewer.
const DEFAULT_BLOCKS: usize = 300;
const MOST_BLOCKS: usize = 1000;

pub(crate) fn read_page_blocks(k: &Kasten, a: ReadPageBlocksArgs) -> Result<Value> {
    let path = k.resolve(&a.note)?;
    listed(&a, &path, k)
}

/// The blocks as an agent reads them: under one heading when it names one, with their whole text when it asks.
/// The headings above a block are said once, by the first block under them.
pub(super) fn listed(a: &ReadPageBlocksArgs, path: &str, l: &dyn Lookup) -> Result<Value> {
    if !kasten_core::note_name::is_note(path) {
        return Err(Error::Invalid(format!(
            "{path} is not a page or card: read_page_blocks reads Markdown notes"
        )));
    }
    let limit = a.limit.unwrap_or(DEFAULT_BLOCKS).clamp(1, MOST_BLOCKS);
    let from = a.from.unwrap_or(1).max(1);
    let mut page = match a.heading.as_deref().map(str::trim) {
        Some(heading) if !heading.is_empty() => {
            let mut page = l.blocks(path, 1, usize::MAX)?;
            let wanted = heading.trim_start_matches('#').trim().to_lowercase();
            page.blocks
                .retain(|b| b.heading_path.iter().any(|h| h.to_lowercase() == wanted));
            if page.blocks.is_empty() {
                return Err(Error::Invalid(format!(
                    "No heading “{heading}” in this page"
                )));
            }
            page.truncated = page.blocks.len() > from - 1 + limit;
            page.blocks = page.blocks.into_iter().skip(from - 1).take(limit).collect();
            page
        }
        _ => l.blocks(path, from, limit)?,
    };
    if a.whole {
        let whole = whole_texts(&l.text_of(path)?);
        for block in &mut page.blocks {
            let at = block
                .id
                .trim_start_matches('b')
                .parse::<usize>()
                .unwrap_or(0);
            if let Some(text) = at.checked_sub(1).and_then(|at| whole.get(at)) {
                block.text.clone_from(text);
            }
        }
    }
    let mut out = as_json(&page)?;
    let mut above = Value::Null;
    for block in out["blocks"].as_array_mut().into_iter().flatten() {
        if let Some(map) = block.as_object_mut() {
            if map.get("heading_path") == Some(&above) {
                map.remove("heading_path");
            } else if let Some(path) = map.get("heading_path") {
                above = path.clone();
            }
        }
    }
    Ok(out)
}

pub(crate) fn edit_page(k: &dyn Lookup, a: EditPageArgs) -> Result<AgentOp> {
    let path = k.resolve(&a.note)?;
    let mut steps = Vec::with_capacity(a.steps.len());
    for (n, step) in a.steps.into_iter().enumerate() {
        let op = step
            .get("op")
            .and_then(Value::as_str)
            .unwrap_or("(none)")
            .to_owned();
        steps.push(serde_json::from_value::<PageStep>(step).map_err(|err| {
            Error::Invalid(format!(
                "Step {} ({op}) is not a step edit_page knows: {err}. Nothing was written",
                n + 1
            ))
        })?);
    }
    Ok(AgentOp::EditPage {
        path,
        steps,
        reason: a.reason,
    })
}
