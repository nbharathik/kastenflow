//! The answers to what a drawn smart page asked for: what the app would tell
//! it, all of it open to the agent's own tools. Nothing here changes the vault.

use std::collections::BTreeMap;

use kasten_core::agent::Session;
use kasten_core::index::{NoteFilter, TaskFilter};
use kasten_core::smart::{BridgeCall, MAX_ANSWER_BYTES};
use kasten_core::{Instant, Kasten, NoteFile, NoteMeta};
use serde_json::{Value, json};

use crate::tools;

const LIST: usize = 1_000;
const TASKS: usize = 2_000;
/// The most all the answers of one picture may hold together.
const TOGETHER: usize = 6 * 1024 * 1024;

fn row(note: &NoteMeta) -> Value {
    json!({
        "id": note.id,
        "path": note.path,
        "title": note.title,
        "type": note.kind,
        "project": note.project,
        "tags": note.tags,
        "props": note.props,
        "created": note.created,
        "updated": note.updated,
        "excerpt": note.excerpt,
    })
}

fn plain(tag: Option<&str>) -> Option<&str> {
    tag.map(|t| t.trim().trim_start_matches('#'))
}

fn words(err: kasten_core::Error) -> String {
    err.to_string()
}

fn project(k: &Kasten, page: &NoteFile) -> Result<Value, String> {
    let Some(slug) = page.meta.project.as_deref() else {
        return Ok(Value::Null);
    };
    let homes = k
        .notes_like(&NoteFilter {
            project: Some(slug),
            kind: Some("project"),
            ..NoteFilter::default()
        })
        .map_err(words)?;
    let title = homes.first().map_or(slug, |n| n.title.as_str());
    Ok(json!({
        "slug": slug,
        "title": title,
        "folder": format!("projects/{slug}"),
        "mode": k.agent_mode(Some(slug), Instant::now()),
    }))
}

fn tasks(k: &Kasten, filter: &TaskFilter) -> Result<Value, String> {
    let rows = k.tasks_like(filter).map_err(words)?;
    Ok(rows
        .into_iter()
        .take(TASKS)
        .map(|(id, r)| {
            json!({
                "id": id, "path": r.path, "title": r.title, "line": r.line,
                "done": r.done, "text": r.text, "due": r.due, "at": r.at,
            })
        })
        .collect())
}

/// The value one call gives; none for a call that is not a read.
fn value(k: &Kasten, page: &NoteFile, call: &BridgeCall) -> Option<Result<Value, String>> {
    // The tool itself, as the agent would call it: what it does not say, the page does not hear.
    let tool = |name: &str, args: Value| {
        tools::call(k, &Session::start("picture", Instant::now()), name, args)
    };
    Some(match call {
        BridgeCall::Query(spec) => tools::query_rows(k, spec)
            .map(|(_, found)| {
                let most = spec.limit.map_or(LIST, |n| n as usize);
                found.iter().take(most).map(row).collect()
            })
            .map_err(words),
        BridgeCall::List {
            project,
            tag,
            note_type,
        } => k
            .notes_like(&NoteFilter {
                tag: plain(tag.as_deref()),
                project: project.as_deref(),
                kind: note_type.as_deref(),
                newest: Some(LIST),
            })
            .map(|found| found.iter().map(row).collect())
            .map_err(words),
        BridgeCall::Tasks { project, tag, done } => tasks(
            k,
            &TaskFilter {
                tag: plain(tag.as_deref()),
                project: project.as_deref(),
                done: *done,
            },
        ),
        BridgeCall::Project => project(k, page),
        BridgeCall::Read { id } => k.smart_note(id).map_err(words),
        BridgeCall::Search { q, limit } => {
            k.smart_search(q, limit.map(|n| n as usize)).map_err(words)
        }
        BridgeCall::Journal { date } => k.smart_journal(date).map_err(words),
        BridgeCall::Board { path } => tool("read_board", json!({ "board": path })),
        _ => return None,
    })
}

fn refusal(code: &str, message: &str) -> Value {
    json!({ "error": { "code": code, "message": message } })
}

/// The call a page made, from `[kind, arguments]`.
fn call_of(ask: &str) -> Option<BridgeCall> {
    let (kind, args): (String, Value) = serde_json::from_str(ask).ok()?;
    let wire = if args.is_null() {
        json!({ "kind": kind })
    } else {
        json!({ "kind": kind, "args": args })
    };
    serde_json::from_value(wire).ok()
}

/// Adds the answer to each of `asks` to `known`.
pub(super) fn answer(
    k: &Kasten,
    page: &NoteFile,
    asks: &[String],
    known: &mut BTreeMap<String, Value>,
) {
    // The page draws its answers into a picture, where no name can be taken out any more: they go in without what is
    // hidden from AI.
    let veil = k.veil();
    let mut held: usize = known.values().map(|v| v.to_string().len()).sum();
    for ask in asks {
        let mut said = match call_of(ask).and_then(|call| value(k, page, &call)) {
            None => refusal("bad_request", "That call is not one the app knows."),
            Some(Err(message)) => refusal("refused", &message),
            Some(Ok(value)) => json!({ "value": veil.clean(value) }),
        };
        let size = said.to_string().len();
        if size > MAX_ANSWER_BYTES || held + size > TOGETHER {
            said = refusal("too_large", "That answer is too large. Ask for less.");
        } else {
            held += size;
        }
        known.insert(ask.clone(), said);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_reads_are_answered_whatever_a_page_writes_for_a_call() {
        assert_eq!(call_of(r#"["project",null]"#), Some(BridgeCall::Project));
        assert!(matches!(
            call_of(r#"["query",{"tag":"paper"}]"#),
            Some(BridgeCall::Query(spec)) if spec.tag == "paper"
        ));
        for wrong in ["", "[]", r#"["query",{}]"#, r#"["nothing",null]"#, "{}"] {
            assert_eq!(call_of(wrong), None, "{wrong}");
        }
    }
}
