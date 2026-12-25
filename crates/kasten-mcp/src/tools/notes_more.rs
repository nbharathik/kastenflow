//! More tools for notes: a copy, a note back from the trash, a page's
//! header, a template, a journal day, projects at a glance, and to-dos.

use std::collections::HashMap;

use kasten_core::agent::AgentOp;
use kasten_core::days::{DAY_WORDS, WEEK_START, span};
use kasten_core::{Error, Kasten, Result};
use serde_json::{Value, json};

use super::lookup::Lookup;
use super::{as_json, today};
use crate::params_parity::*;

pub(crate) fn duplicate_note(k: &dyn Lookup, a: DuplicateNoteArgs) -> Result<AgentOp> {
    Ok(AgentOp::DuplicateNote {
        path: k.resolve(&a.note)?,
    })
}

pub(crate) fn restore_note(k: &dyn Lookup, a: RestoreNoteArgs) -> Result<AgentOp> {
    Ok(AgentOp::RestoreNote {
        path: k.resolve_trashed(&a.note)?,
    })
}

pub(crate) fn set_note_meta(k: &dyn Lookup, a: SetNoteMetaArgs) -> Result<AgentOp> {
    Ok(AgentOp::SetNoteMeta {
        path: k.resolve(&a.note)?,
        key: a.key.trim().to_lowercase(),
        value: a.value.filter(|v| !v.trim().is_empty()),
    })
}

pub(crate) fn apply_template(k: &dyn Lookup, a: ApplyTemplateArgs) -> Result<AgentOp> {
    Ok(AgentOp::ApplyTemplate {
        path: k.resolve(&a.note)?,
        template: a.template,
        date: a.date,
    })
}

pub(crate) fn journal_day(_: &dyn Lookup, a: JournalDayArgs) -> Result<AgentOp> {
    Ok(AgentOp::JournalDay {
        date: a.date.unwrap_or_else(today),
        project: a.project.filter(|p| !p.trim().is_empty()),
    })
}

pub(crate) fn set_task(k: &dyn Lookup, a: SetTaskArgs) -> Result<AgentOp> {
    Ok(AgentOp::SetTask {
        path: k.resolve(&a.note)?,
        line: a.line,
        done: a.done,
        base: a.hash,
    })
}

pub(crate) fn list_trash(k: &Kasten) -> Result<Value> {
    let notes: Vec<_> = k
        .list_trash()?
        .into_iter()
        .filter(|t| kasten_core::note_name::is_note(&t.original))
        .collect();
    Ok(json!({ "total": notes.len(), "trash": as_json(notes)? }))
}

pub(crate) fn list_projects(k: &Kasten, a: ListProjectsArgs) -> Result<Value> {
    let day = a.today.unwrap_or_else(today);
    let projects = k.project_summaries(&day)?;
    Ok(json!({ "today": day, "total": projects.len(), "projects": as_json(projects)? }))
}

/// Where a to-do lives, as the Tasks view names places.
fn place_of(path: &str) -> String {
    if let Some(folder) = path
        .strip_prefix("projects/")
        .and_then(|rest| rest.split_once('/'))
    {
        return format!("project:{}", folder.0);
    }
    if path.starts_with("journal/") {
        "journal".to_owned()
    } else {
        "other".to_owned()
    }
}

/// The place asked for. One there is not is refused: an empty list would say
/// that nothing is left to do there.
fn asked_place(k: &Kasten, given: Option<&str>) -> Result<String> {
    let place = given.map_or("all", str::trim);
    if let Some(name) = place.strip_prefix("project:") {
        return Ok(format!("project:{}", k.project_folder(name)?));
    }
    match place {
        "" => Ok("all".to_owned()),
        "all" | "journal" | "other" => Ok(place.to_owned()),
        _ => Err(Error::Invalid(
            "where is one of: all, journal, other, project:<folder name>".to_owned(),
        )),
    }
}

pub(super) fn choice<'a>(
    given: &'a Option<String>,
    ok: &[&str],
    default: &'a str,
    what: &str,
) -> Result<&'a str> {
    let value = given.as_deref().map_or(default, str::trim);
    if ok.contains(&value) {
        Ok(value)
    } else {
        Err(Error::Invalid(format!(
            "{what} is one of: {}",
            ok.join(", ")
        )))
    }
}

/// The to-dos of the vault as the Tasks view lists them: open ones first,
/// overdue before dated before undated.
pub(crate) fn list_tasks(k: &Kasten, a: ListTasksArgs) -> Result<Value> {
    let status = choice(&a.status, &["open", "done", "all"], "open", "status")?;
    let kinds: Vec<&str> = ["any", "week", "none"]
        .into_iter()
        .chain(DAY_WORDS)
        .collect();
    let due = choice(&a.due, &kinds, "any", "due")?;
    let place = asked_place(k, a.place.as_deref())?;
    let day = a.today.clone().unwrap_or_else(today);
    // `week` is the next seven days, by its older name.
    let word = if due == "week" { "next-7-days" } else { due };
    let days = match span(word, &day, WEEK_START) {
        Some(days) => Some(days),
        None if span("today", &day, WEEK_START).is_some() => None,
        None => {
            return Err(Error::Invalid(format!(
                "Today is a day written YYYY-MM-DD, not “{day}”"
            )));
        }
    };
    let words: Vec<String> = a
        .text
        .as_deref()
        .unwrap_or("")
        .split_whitespace()
        .map(str::to_lowercase)
        .collect();
    let mut rows: Vec<_> = k
        .tasks()?
        .into_iter()
        .filter(|r| match status {
            "open" => !r.done,
            "done" => r.done,
            _ => true,
        })
        .filter(|r| place == "all" || place_of(&r.path) == place)
        .filter(|r| match due {
            "any" => true,
            "none" => r.due.is_none(),
            "overdue" if r.done => false,
            _ => match (&days, &r.due) {
                (Some(days), Some(due)) => days.holds(due),
                _ => false,
            },
        })
        .filter(|r| {
            let hay = format!("{} {}", r.text, r.title).to_lowercase();
            words.iter().all(|w| hay.contains(w))
        })
        .collect();
    rows.sort_by(|x, y| {
        x.done
            .cmp(&y.done)
            .then_with(|| match (&x.due, &y.due) {
                (None, None) => std::cmp::Ordering::Equal,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (Some(_), None) => std::cmp::Ordering::Less,
                (Some(p), Some(q)) => p.cmp(q),
            })
            .then_with(|| x.path.cmp(&y.path))
            .then_with(|| x.line.cmp(&y.line))
    });
    let total = rows.len();
    let limit = a.limit.unwrap_or(100).clamp(1, 500);
    // Each page's hash, which set_task needs, read once.
    // A page that cannot be read (moved or deleted since the index looked) is
    // left out, not a failure of the whole list.
    let mut hashes: HashMap<String, Option<String>> = HashMap::new();
    let mut tasks = Vec::new();
    let mut left_out = 0usize;
    for row in rows.into_iter().take(limit) {
        let hash = hashes
            .entry(row.path.clone())
            .or_insert_with(|| k.read(&row.path).ok().map(|note| note.hash))
            .clone();
        let Some(hash) = hash else {
            left_out += 1;
            continue;
        };
        let mut one = as_json(&row)?;
        one["hash"] = json!(hash);
        one["where"] = json!(place_of(&row.path));
        tasks.push(one);
    }
    let mut answer = json!({ "today": day, "total": total, "tasks": tasks });
    if left_out > 0 {
        answer["left_out"] = json!(left_out);
        answer["note"] = json!(format!(
            "{left_out} to-dos are left out because their page could not be read (it may have been moved or deleted a moment ago); ask again"
        ));
    }
    Ok(answer)
}
