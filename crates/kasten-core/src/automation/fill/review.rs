//! The weekly review: the page the app's own review saves (its
//! `review-note.ts`), with the same title, tag, properties and sections, so
//! either finds what the other made.

use serde_json::{Map, Value};

use super::text::{counted, day_prop, due_items, has_tag, is_done, link, short_day, text_prop};
use super::{Filled, Into};
use crate::Kasten;
use crate::agent::AgentOp;
use crate::days::{add_days, day_of, moment};
use crate::error::Result;
use crate::links::Directory;
use crate::note::NoteMeta;
use crate::time::Instant;

/// Captures listed before "and N more".
const CAPTURES_SHOWN: usize = 5;
/// Highlights offered, and how long one must have been left alone.
const HIGHLIGHTS_SHOWN: usize = 3;
const REVISIT_AFTER_DAYS: i64 = 14;

pub(super) fn weekly(kasten: &Kasten, into: Into, now: Instant) -> Result<Filled> {
    let today = now.day();
    let notes = kasten.list()?;
    if let Some(there) = notes.iter().find(|note| is_review_of(note, &today)) {
        return Ok(Filled::nothing(format!(
            "The weekly review of today is there already: “{}”",
            there.title
        )));
    }
    let body = markdown(kasten, &notes, &today)?;
    if into == Into::Journal {
        // Its sections go under the review's own heading there.
        return super::in_journal(
            kasten,
            "Weekly review",
            &body.replace("\n## ", "\n### "),
            now,
        );
    }
    let title = free_title(&notes, &today);
    let props = Map::from_iter([
        ("review".to_owned(), Value::from("weekly")),
        ("date".to_owned(), Value::from(today)),
    ]);
    Ok(Filled {
        words: format!("Make the page “{title}”"),
        ops: vec![AgentOp::CreateNote {
            note_type: "page".to_owned(),
            title,
            body,
            project: None,
            tags: vec!["review".to_owned()],
            props,
            parent: None,
            template: None,
        }],
    })
}

/// Whether `note` is the weekly review of `day`, whoever made it.
fn is_review_of(note: &NoteMeta, day: &str) -> bool {
    has_tag(note, "review")
        && text_prop(note, "review").is_some_and(|kind| kind.eq_ignore_ascii_case("weekly"))
        && text_prop(note, "date").and_then(day_of).as_deref() == Some(day)
}

/// The last day and the kind, with a number when another note has the name.
fn free_title(notes: &[NoteMeta], day: &str) -> String {
    let base = format!("{day} Weekly review");
    let taken = |title: &str| {
        notes
            .iter()
            .any(|note| note.title.eq_ignore_ascii_case(title))
    };
    let mut title = base.clone();
    let mut n = 2;
    while taken(&title) {
        title = format!("{base} ({n})");
        n += 1;
    }
    title
}

/// The day of a file's time.
fn day_at(millis: u64) -> String {
    Instant { millis }.day()
}

/// The day a note was last made or edited, by its own stamps first.
fn touched(note: &NoteMeta) -> String {
    note.updated
        .as_deref()
        .and_then(day_of)
        .or_else(|| note.created.as_deref().and_then(day_of))
        .unwrap_or_else(|| day_at(note.modified))
}

fn markdown(kasten: &Kasten, notes: &[NoteMeta], today: &str) -> Result<String> {
    let directory = Directory::new(notes);
    let from = add_days(today, -7);
    let ahead = add_days(today, 7);
    let within = |day: &str| day >= from.as_str() && day <= today;
    let links = |list: &[&NoteMeta]| -> Vec<String> {
        list.iter()
            .map(|note| format!("- {}", link(&directory, note)))
            .collect()
    };

    let queue = waiting(notes, today);
    let shown = queue.len().min(CAPTURES_SHOWN);
    let mut captures = links(&queue[..shown]);
    if queue.len() > shown {
        captures.push(format!(
            "- and {} more (the first {CAPTURES_SHOWN} are listed)",
            queue.len() - shown
        ));
    }

    let items = due_items(notes, &kasten.tasks()?, &directory);
    let overdue: Vec<String> = items
        .iter()
        .filter(|item| item.day.as_str() < today)
        .map(|item| item.line())
        .collect();
    let due: Vec<String> = items
        .iter()
        .filter(|item| item.day.as_str() >= today && item.day <= ahead)
        .map(|item| item.line())
        .collect();

    let projects: Vec<String> = kasten
        .project_summaries(today)?
        .iter()
        .filter(|project| project.review_due && !project.archived)
        .map(|project| {
            let name = directory
                .note(&project.path)
                .map_or_else(|| project.title.clone(), |page| link(&directory, page));
            let since = project
                .review_after
                .as_deref()
                .map_or(String::new(), |day| {
                    format!(", review was due {}", short_day(day))
                });
            format!("- {name}{since}")
        })
        .collect();

    let mut decisions: Vec<&NoteMeta> = notes
        .iter()
        .filter(|n| n.kind != "template" && has_tag(n, "decision") && within(&touched(n)))
        .collect();
    decisions.sort_by(|a, b| touched(b).cmp(&touched(a)).then(a.path.cmp(&b.path)));

    let completed = links(&completed(notes, &within));
    let highlights = links(&highlights(notes, today));

    let sections = [
        counted("Captures to triage", queue.len(), &captures),
        counted("Overdue", overdue.len(), &overdue),
        counted("Due", due.len(), &due),
        counted("Projects due for review", projects.len(), &projects),
        counted("Decisions", decisions.len(), &links(&decisions)),
        counted("Completed", completed.len(), &completed),
        counted("Highlights to revisit", highlights.len(), &highlights),
    ];
    let mut parts = vec![format!(
        "Weekly review for {} to {}.",
        short_day(&from),
        short_day(today)
    )];
    parts.extend(sections.into_iter().flatten());
    if parts.len() == 1 {
        parts.push("Nothing needed attention.".to_owned());
    }
    Ok(format!("{}\n", parts.join("\n\n")))
}

/// Task notes marked done whose file changed in the days `within`, the
/// newest first.
pub(super) fn completed<'a>(
    notes: &'a [NoteMeta],
    within: &dyn Fn(&str) -> bool,
) -> Vec<&'a NoteMeta> {
    let mut done: Vec<&NoteMeta> = notes
        .iter()
        .filter(|n| n.kind != "template" && has_tag(n, "task") && is_done(n))
        .filter(|n| within(&day_at(n.modified)))
        .collect();
    done.sort_by_key(|note| std::cmp::Reverse(note.modified));
    done
}

/// What triage goes through today: the cards in the Inbox and the captures
/// in no project, less those filed or put off, the newest first.
pub(super) fn waiting<'a>(notes: &'a [NoteMeta], today: &str) -> Vec<&'a NoteMeta> {
    let capture = |n: &NoteMeta| n.kind == "card" && has_tag(n, "capture");
    let caught = |n: &NoteMeta| match moment(n.created.as_deref()) {
        0 => n.modified,
        at => at,
    };
    let mut queue: Vec<&NoteMeta> = notes
        .iter()
        .filter(|n| n.kind != "template")
        .filter(|n| n.path.starts_with("inbox/") || (capture(n) && n.project.is_none()))
        .filter(|n| {
            !(capture(n) && text_prop(n, "status").is_some_and(|s| s.eq_ignore_ascii_case("filed")))
        })
        .filter(|n| day_prop(n, "review_after").is_none_or(|until| until <= today))
        .collect();
    queue.sort_by(|a, b| caught(b).cmp(&caught(a)).then(a.path.cmp(&b.path)));
    queue
}

/// Up to three highlights left alone for two weeks, picked by the day: the
/// same ones the app shows that day.
fn highlights<'a>(notes: &'a [NoteMeta], today: &str) -> Vec<&'a NoteMeta> {
    let cutoff = add_days(today, -REVISIT_AFTER_DAYS);
    let mut old: Vec<&NoteMeta> = notes
        .iter()
        .filter(|n| n.kind == "highlight" && day_at(n.modified) <= cutoff)
        .collect();
    old.sort_by(|a, b| a.path.cmp(&b.path));
    if old.len() <= HIGHLIGHTS_SHOWN {
        return old;
    }
    let seed = today.bytes().fold(7u32, |hash, byte| {
        hash.wrapping_mul(31).wrapping_add(u32::from(byte))
    });
    (0..HIGHLIGHTS_SHOWN)
        .map(|i| old[(seed as usize + i) % old.len()])
        .collect()
}
