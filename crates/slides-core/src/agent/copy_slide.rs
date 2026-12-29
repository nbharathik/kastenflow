//! `duplicate_slide` with `from`: a slide of another deck, copied to the end of this one. The slide is read by the tool and
//! not written by the assistant, so what an import kept of a PowerPoint file comes along as it was.

use serde_json::{Value, json};

use super::read::slide_id;
use super::session::Agent;
use super::store::{DeckText, Store};
use super::{ToolError, ToolResult};
use crate::canonical;

/// Marks that say something of a slide where it stood: the name it was kept under, and the script beside its deck that made it.
const LEFT_BEHIND: &[&str] = &["x-kept", "x-script"];

pub(super) fn copy(
    agent: &mut Agent,
    store: &mut dyn Store,
    args: &Value,
    name: &str,
    source: &DeckText,
    count: u64,
) -> ToolResult {
    let from =
        canonical::parse(&source.text).map_err(|e| super::newer::unreadable(&source.name, &e))?;
    let id = slide_id(&from, args.get("slide").unwrap_or(&Value::Null))?;
    let mut slide = from
        .slide(&id)
        .cloned()
        .ok_or_else(|| ToolError::new(format!("`{}` has no slide `{id}`.", source.name)))?;
    for key in LEFT_BEHIND {
        slide.extra.remove(*key);
    }
    slide.backup = false;
    let layout = slide.layout.clone();
    let mut input = json!({
        "slides": vec![to_json(&slide)?; usize::try_from(count).unwrap_or(1)],
        "fromSize": to_json(&from.size)?,
    });
    let theme = to_json(&from.theme)?;
    let edited = agent.edit(store, name, None, |engine| {
        // It takes this deck's look, unless this deck has no layout of that name: then it brings its own.
        let known = engine.deck().theme.layout(&layout).is_some();
        if !known {
            input["ownLook"] = theme;
        }
        let applied = engine.apply("add_slides", input)?;
        Ok(json!({ "slides": applied.output["slides"], "from": source.name, "look": if known { "this deck's" } else { "its own" } }))
    })?;
    agent.answer(store, &edited, json!({}))
}

fn to_json<T: serde::Serialize>(value: &T) -> Result<Value, ToolError> {
    serde_json::to_value(value)
        .map_err(|e| ToolError::new(format!("The slide could not be read: {e}")))
}
