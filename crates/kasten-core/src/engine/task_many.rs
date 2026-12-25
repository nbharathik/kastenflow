//! Many to-dos changed as one: what ticking, dating or setting a status on
//! everything picked in the Tasks view does. Each to-do is named by its page,
//! the page's hash and its line; a `#task` page takes its properties. Every
//! page is read and worked out before any is written; if one cannot be changed
//! none is, and one commit holds the lot, so Undo takes it all back.
//!
//! It is the person's own: agents tick through `set_task` and their batch.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};

use super::edit::{props_text, relation_keys};
use super::parity::tick_in_body;
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::extract::extract;
use crate::frontmatter::split;
use crate::history::Actor;
use crate::note::NoteFile;
use crate::repeat::{bare, text_at, with_day, without_day};
use crate::rollback::Rollback;
use crate::save::saved_text;
use crate::tags::check_props;
use crate::time::Instant;

/// The most to-dos and pages one request names.
pub const MAX_TASK_CHANGES: usize = 500;

/// What becomes of a to-do's day. In JSON a field left out, a day or null.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum DayChange {
    #[default]
    Leave,
    Set(String),
    TakeOff,
}

/// Only called for a field that is there; one left out is the default.
fn day_change<'de, D: Deserializer<'de>>(from: D) -> std::result::Result<DayChange, D::Error> {
    Ok(Option::<String>::deserialize(from)?.map_or(DayChange::TakeOff, DayChange::Set))
}

/// One to-do of a page, and what becomes of it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoChange {
    pub path: String,
    /// The page's hash when its to-dos were read.
    pub base: String,
    /// Its line in the body as read then, from 0.
    pub line: u32,
    /// Ticked or unticked; none leaves the box.
    #[serde(default)]
    pub done: Option<bool>,
    #[serde(default, deserialize_with = "day_change")]
    pub day: DayChange,
}

/// The properties a `#task` page gets; null takes one away.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageChange {
    pub path: String,
    pub props: Map<String, Value>,
}

/// The next one of a to-do that repeats, as ticking wrote it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NextWritten {
    pub path: String,
    pub due: String,
}

/// What changing many to-dos did.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TasksChanged {
    /// The pages it changed, as they are now.
    pub notes: Vec<NoteFile>,
    pub next: Vec<NextWritten>,
    /// The one commit, for Undo; none when nothing changed or the vault has no history.
    pub commit: Option<String>,
}

/// A page as it was read, and its text with the changes so far.
struct Plan {
    note: NoteFile,
    text: String,
}

/// `body` with the day of the to-do on `line` set or taken away. Only the
/// words of the day change.
fn body_with_day(body: &str, line: u32, day: Option<&str>) -> Result<String> {
    let no_todo = || Error::Invalid(format!("Line {line} is not a to-do"));
    let at = line as usize;
    let lines: Vec<&str> = body.split_inclusive('\n').collect();
    if !extract(body).tasks.iter().any(|t| t.line == at) {
        return Err(no_todo());
    }
    let whole = bare(lines[at]);
    let (_, after) = whole.split_at(text_at(whole).ok_or_else(no_todo)?);
    let words = after.trim();
    let new = match day {
        Some(day) => with_day(words, day)
            .ok_or_else(|| Error::Invalid(format!("“{day}” is not a day (YYYY-MM-DD)")))?,
        None => without_day(words),
    };
    let from = whole.len() - after.trim_start().len();
    let mut out = lines[..at].concat();
    out.push_str(&whole[..from]);
    out.push_str(&new);
    out.push_str(&lines[at][from + words.len()..]);
    out.push_str(&lines[at + 1..].concat());
    Ok(out)
}

impl Kasten {
    /// Ticks, unticks and dates the to-dos in `todos`, and sets the properties
    /// in `pages`, as one change of the person's. All lines count in the pages
    /// as they were read; a page that changed since refuses the whole.
    pub fn change_tasks(
        &self,
        todos: &[TodoChange],
        pages: &[PageChange],
        now: Instant,
    ) -> Result<TasksChanged> {
        if todos.is_empty() && pages.is_empty() {
            return Err(Error::Invalid(
                "Name at least one to-do to change".to_owned(),
            ));
        }
        if todos.len() + pages.len() > MAX_TASK_CHANGES {
            return Err(Error::Invalid(format!(
                "Change at most {MAX_TASK_CHANGES} to-dos at a time"
            )));
        }
        // From the bottom up: what a to-do that repeats writes or takes back
        // is under it, so the lines still to come stay where they were read.
        let mut order: Vec<&TodoChange> = todos.iter().collect();
        order.sort_by(|a, b| a.path.cmp(&b.path).then(b.line.cmp(&a.line)));
        if order
            .windows(2)
            .any(|two| two[0].path == two[1].path && two[0].line == two[1].line)
        {
            return Err(Error::Invalid(
                "The same to-do is named twice. Nothing was changed".to_owned(),
            ));
        }
        let schemas = self.tag_schemas()?;
        let ((notes, next), commit) = self.apply_committing(
            &Actor::Human,
            "change_tasks",
            false,
            now.millis,
            &[],
            |vault| {
                let mut plans: Vec<Plan> = Vec::new();
                let mut next: Vec<NextWritten> = Vec::new();
                let planned = |plans: &mut Vec<Plan>, path: &str| -> Result<usize> {
                    if let Some(at) = plans.iter().position(|p| p.note.meta.path == path) {
                        return Ok(at);
                    }
                    let note = vault.read(path)?;
                    let text = note.text.clone();
                    plans.push(Plan { note, text });
                    Ok(plans.len() - 1)
                };
                for of_page in order.chunk_by(|a, b| a.path == b.path) {
                    let path = &of_page[0].path;
                    let at = planned(&mut plans, path)?;
                    let plan = &mut plans[at];
                    let title = &plan.note.meta.title;
                    if of_page.iter().any(|todo| todo.base != plan.note.hash) {
                        return Err(Error::Invalid(format!(
                            "“{title}” changed since its to-dos were read, so nothing was changed. Try again"
                        )));
                    }
                    let refused = |err: Error| {
                        Error::Invalid(format!("Nothing was changed. In “{title}”: {err}"))
                    };
                    let mut body = split(&plan.text).body.to_owned();
                    let read = extract(&body).tasks;
                    let mut written = Vec::new();
                    for todo in of_page {
                        if !read.iter().any(|t| t.line == todo.line as usize) {
                            return Err(refused(Error::Invalid(format!(
                                "Line {} is not a to-do",
                                todo.line
                            ))));
                        }
                        // The day first: a to-do that repeats is counted on from it.
                        body = match &todo.day {
                            DayChange::Leave => body,
                            DayChange::Set(day) => {
                                body_with_day(&body, todo.line, Some(day)).map_err(refused)?
                            }
                            DayChange::TakeOff => {
                                body_with_day(&body, todo.line, None).map_err(refused)?
                            }
                        };
                        let Some(done) = todo.done else { continue };
                        if let Some(ticked) =
                            tick_in_body(&body, todo.line, done, &now.day()).map_err(refused)?
                        {
                            body = ticked.body;
                            written.extend(ticked.next.map(|n| NextWritten {
                                path: path.clone(),
                                due: n.due,
                            }));
                        }
                    }
                    // As they stand on the page, not in the order they were done.
                    next.extend(written.into_iter().rev());
                    if let Some(text) = saved_text(&plan.text, &body, now) {
                        plan.text = text;
                    }
                }
                for page in pages {
                    let at = planned(&mut plans, &page.path)?;
                    let plan = &mut plans[at];
                    let meta = &plan.note.meta;
                    let checked = check_props(&schemas, &meta.tags, &page.props)?;
                    // A relation gives the page it names an id: that is `update_props`' to do.
                    let relations = relation_keys(&schemas, &meta.tags);
                    if let Some(key) = checked.keys().find(|key| relations.contains(key)) {
                        return Err(Error::Invalid(format!(
                            "“{key}” names other pages and is set on one page at a time. Nothing was changed"
                        )));
                    }
                    let so_already = checked
                        .iter()
                        .all(|(key, value)| meta.props.get(key).unwrap_or(&Value::Null) == value);
                    if !so_already {
                        plan.text = props_text(&plan.text, &checked, now)?;
                    }
                }
                plans.retain(|plan| plan.text != plan.note.text);

                let mut undo = Rollback::default();
                let written = plans
                    .iter()
                    .map(|Plan { note, text }| {
                        let path = &note.meta.path;
                        undo.write(
                            &vault.path_of(path)?,
                            text.as_bytes(),
                            Some(note.text.clone().into_bytes()),
                        )?;
                        vault.read(path)
                    })
                    .collect::<Result<Vec<NoteFile>>>();
                let notes = match written {
                    Ok(notes) => notes,
                    Err(err) => {
                        undo.put_back();
                        return Err(err);
                    }
                };
                let message = match notes.as_slice() {
                    [] => String::new(),
                    [one] => format!("tasks: {}", one.meta.title),
                    many => format!("tasks: change to-dos in {} notes", many.len()),
                };
                Ok(Change {
                    message,
                    paths: notes.iter().map(|note| note.meta.path.clone()).collect(),
                    value: (notes, next),
                })
            },
        )?;
        Ok(TasksChanged {
            notes: notes
                .into_iter()
                .map(|note| self.remembered(note))
                .collect(),
            next,
            commit,
        })
    }
}
