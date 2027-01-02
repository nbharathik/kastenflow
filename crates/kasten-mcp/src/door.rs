//! The door between the tools and an AI, for what is hidden from AI. Every
//! tool, resource and answer passes here: a call runs with the eyes of an AI
//! (`Kasten::for_ai`, which leaves hidden things out of the files, the index
//! and the history), and what it answers is cleaned of the links and names
//! that visible pages hold of hidden ones. A new tool needs to do nothing for
//! it; `tests/hidden_from_ai.rs` walks through them all. Arguments that say
//! nothing are left out here too (`blanks`).

use std::collections::HashSet;
use std::sync::OnceLock;

use kasten_core::Kasten;
use rmcp::model::{CallToolResponse, CallToolResult, ContentBlock, ErrorData};
use serde_json::{Map, Value};

use crate::server::KastenServer;

/// Whether a tool only looks.
fn only_looks(name: &str) -> bool {
    static LOOKS: OnceLock<HashSet<String>> = OnceLock::new();
    LOOKS
        .get_or_init(|| {
            KastenServer::router()
                .list_all()
                .into_iter()
                .filter(|tool| {
                    let notes = tool.annotations.as_ref();
                    notes.and_then(|a| a.read_only_hint) == Some(true)
                })
                .map(|tool| tool.name.into_owned())
                .collect()
        })
        .contains(name)
}

/// What an AI asks for, as the vault holds it: “hidden page 3”, which it read
/// in the place of a link, is that link again, so a page it writes back loses
/// nothing. A tool that only looks gets the words as they are, so no answer
/// tells one name from another.
pub(crate) fn asked(kasten: &Kasten, name: &str, args: Value) -> Result<Value, String> {
    let args = match args {
        Value::Object(args) => Value::Object(crate::blanks::left_out(name, args)),
        other => other,
    };
    // `use_tool` is as the tool it uses.
    let used = (name == "use_tool")
        .then(|| args["tool"].as_str().map(str::trim))
        .flatten();
    if only_looks(used.unwrap_or(name)) {
        return Ok(args);
    }
    kasten.veil().restore_in(args).map_err(|e| e.to_string())
}

/// `asked` for the arguments of an MCP call.
pub(crate) fn asked_map(
    kasten: &Kasten,
    name: &str,
    args: Option<Map<String, Value>>,
) -> Result<Option<Map<String, Value>>, String> {
    let Some(args) = args else { return Ok(None) };
    match asked(kasten, name, Value::Object(args))? {
        Value::Object(args) => Ok(Some(args)),
        _ => Ok(None),
    }
}

/// A text a tool answers: JSON as JSON, anything else as text.
pub(crate) fn told(kasten: &Kasten, text: String) -> String {
    let veil = kasten.veil();
    if veil.is_empty() {
        return text;
    }
    if text.trim_start().starts_with(['{', '['])
        && let Ok(value) = serde_json::from_str::<Value>(&text)
        && let Ok(clean) = serde_json::to_string_pretty(&veil.clean(value))
    {
        return clean;
    }
    veil.clean_text(&text, true)
}

/// A tool's result without what is hidden, its error too.
pub(crate) fn answered(kasten: &Kasten, mut result: CallToolResult) -> CallToolResult {
    if kasten.veil().is_empty() {
        return result;
    }
    for block in &mut result.content {
        if let ContentBlock::Text(text) = block {
            text.text = told(kasten, std::mem::take(&mut text.text));
        }
    }
    result.structured_content = result
        .structured_content
        .map(|value| kasten.veil().clean(value));
    result
}

/// `answered` for whatever the router gives back.
pub(crate) fn responded(
    kasten: &Kasten,
    response: Result<CallToolResponse, ErrorData>,
) -> Result<CallToolResponse, ErrorData> {
    match response {
        Ok(CallToolResponse::Complete(result)) => Ok(answered(kasten, result).into()),
        Ok(other) => Ok(other),
        Err(mut error) => {
            error.message = told(kasten, error.message.into_owned()).into();
            Err(error)
        }
    }
}
