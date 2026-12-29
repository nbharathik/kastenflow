//! The day's summary: what was made, changed and finished today, and what
//! is still due.

use super::review::{completed, waiting};
use super::text::{due_items, has_tag, link, one_of, section, written};
use super::{Filled, Into, put};
use crate::Kasten;
use crate::days::day_of;
use crate::error::Result;
use crate::links::Directory;
use crate::note::NoteMeta;
use crate::time::Instant;

pub(super) fn day(kasten: &Kasten, into: Into, now: Instant) -> Result<Filled> {
    let today = now.day();
    let notes = kasten.list()?;
    let directory = Directory::new(&notes);
    let on = |stamp: &Option<String>| {
        stamp.as_deref().and_then(day_of).as_deref() == Some(today.as_str())
    };
    // What the app put together itself is no work of the day.
    let own = |n: &&NoteMeta| written(n) && !has_tag(n, "review");
    let made: Vec<&NoteMeta> = notes
        .iter()
        .filter(own)
        .filter(|n| on(&n.created))
        .collect();
    let changed: Vec<&NoteMeta> = notes
        .iter()
        .filter(own)
        .filter(|n| on(&n.updated) && !on(&n.created))
        .collect();
    let finished = completed(&notes, &|day| day == today);
    let due: Vec<String> = due_items(&notes, &kasten.tasks()?, &directory)
        .iter()
        .filter(|item| item.day <= today)
        .map(|item| item.line())
        .collect();
    let links = |list: &[&NoteMeta]| -> Vec<String> {
        list.iter()
            .map(|note| format!("- {}", link(&directory, note)))
            .collect()
    };
    let parts: Vec<String> = [
        ("Made", links(&made)),
        ("Changed", links(&changed)),
        ("Finished", links(&finished)),
        ("Still due", due),
    ]
    .into_iter()
    .filter(|(_, lines)| !lines.is_empty())
    .map(|(name, lines)| format!("**{name} ({})**\n\n{}", lines.len(), section(&lines)))
    .collect();
    if parts.is_empty() {
        return Ok(Filled::nothing("Nothing happened today to sum up"));
    }
    let mut body = parts.join("\n\n");
    let captures = waiting(&notes, &today).len();
    if captures > 0 {
        body.push_str(&format!(
            "\n\n{} in the Inbox.",
            one_of(captures, "capture")
        ));
    }
    body.push('\n');
    put(kasten, into, "Summary of the day", body, now)
}
