//! The step that changes settings inside a widget block: the bytes of the
//! values that change, and nothing else of the block.

use serde_json::{Map, Value};

use super::blocks::{Kind, Page};
use super::edits::Edit;
use super::steps::BlockRef;
use crate::error::{Error, Result};
use crate::widget::{Widget, brought, change, inside, patches};

/// A value as it stands in a line. Yes and no are the words widgets use.
fn line(key: &str, value: &Value) -> Result<String> {
    match value {
        Value::String(text) => Ok(text.clone()),
        Value::Number(n) => Ok(n.to_string()),
        Value::Bool(yes) => Ok(if *yes { "yes" } else { "no" }.to_owned()),
        _ => Err(Error::Invalid(format!(
            "“{key}” takes words, a number, yes or no, a list of those, or null to take it out"
        ))),
    }
}

fn changes(set: &Map<String, Value>) -> Result<Vec<(String, Option<Vec<String>>)>> {
    let lines = |key: &str, value: &Value| match value {
        Value::Null => Ok(None),
        Value::Array(all) => all
            .iter()
            .map(|one| line(key, one))
            .collect::<Result<_>>()
            .map(Some),
        one => line(key, one).map(|one| Some(vec![one])),
    };
    set.iter()
        .map(|(key, value)| Ok((key.clone(), lines(key, value)?)))
        .collect()
}

pub(super) fn widget_edits(
    page: &Page,
    block: &BlockRef,
    path: &[usize],
    set: &Map<String, Value>,
) -> Result<Vec<Edit>> {
    let block = page.find(block)?;
    let text = page.source(block);
    let Some(range) = inside(text).filter(|_| block.kind == Kind::Code) else {
        return Err(Error::Invalid(format!("{} is not a widget", block.id)));
    };
    if set.is_empty() {
        return Err(Error::Invalid(
            "set names no setting to change, such as {\"value\": 4}".to_owned(),
        ));
    }
    let source = &text[range.clone()];
    let changes = changes(set)?;
    let after = change(source, path, &changes)?;
    // What a person wrote may be odd; what the step brings may not.
    let wrong = brought(source, &after);
    if !wrong.is_empty() {
        let why: Vec<&str> = wrong.iter().take(5).map(|p| p.text.as_str()).collect();
        return Err(Error::Invalid(why.join(". ")));
    }
    let start = block.at.start + range.start;
    Ok(patches(&Widget::parse(source), path, &changes)?
        .into_iter()
        .map(|p| Edit::exact(start + p.start, start + p.end, p.text))
        .collect())
}
