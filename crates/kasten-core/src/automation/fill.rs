//! What the app puts together from the vault without a model: the weekly
//! review, projects that sleep, link suggestions and the day's summary, each
//! on a page of its own or in today's journal. Only reads happen here; the
//! ops say what would be written.

use super::{Into, Report};
use crate::Kasten;
use crate::agent::AgentOp;
use crate::error::Result;
use crate::links::Directory;
use crate::time::Instant;

mod review;
mod summary;
pub(super) mod text;

use text::{link, one_of, section};

/// Projects sleep when nothing in them changed for this many days.
const ASLEEP_DAYS: u64 = 30;
/// Suggestions made at once: more would not be read.
const MOST_LINKS: usize = 50;
/// Notes whose titles are looked for, the ones changed last first: each is a
/// search of the whole vault.
const MOST_TITLES: usize = 2_000;
/// Shorter titles are words of their own and named everywhere.
const SHORTEST_TITLE: usize = 4;

/// A report as ops, and in words what it comes to.
pub(super) struct Filled {
    pub(super) ops: Vec<AgentOp>,
    pub(super) words: String,
}

impl Filled {
    fn nothing(words: impl std::convert::Into<String>) -> Filled {
        Filled {
            ops: Vec::new(),
            words: words.into(),
        }
    }
}

/// The ops that put `what` together; none when there is nothing to say, or
/// when it is there already.
pub fn fill(kasten: &Kasten, what: Report, into: Into, now: Instant) -> Result<Vec<AgentOp>> {
    Ok(filled(kasten, what, into, now)?.ops)
}

pub(super) fn filled(kasten: &Kasten, what: Report, into: Into, now: Instant) -> Result<Filled> {
    match what {
        Report::WeeklyReview => review::weekly(kasten, into, now),
        Report::SleepingProjects => sleeping(kasten, into, now),
        Report::LinkSuggestions => links(kasten, into, now),
        Report::DaySummary => summary::day(kasten, into, now),
    }
}

/// Whether today's journal is there and closed to agents.
pub(super) fn closed_day(kasten: &Kasten, day: &str) -> bool {
    crate::journal_path(None, day)
        .is_ok_and(|path| kasten.vault().exists(&path) && kasten.closed_to_agents(&path))
}

/// `body` under `heading` at the end of today's journal, once a day.
fn in_journal(kasten: &Kasten, heading: &str, body: &str, now: Instant) -> Result<Filled> {
    let day = now.day();
    let path = crate::journal_path(None, &day)?;
    if closed_day(kasten, &day) {
        return Ok(Filled::nothing(
            "Leave the journal alone: today's page is locked",
        ));
    }
    let line = format!("## {heading}");
    if kasten.vault().exists(&path)
        && kasten
            .vault()
            .read(&path)?
            .text
            .lines()
            .any(|l| l.trim_end() == line)
    {
        return Ok(Filled::nothing(format!(
            "“{heading}” is in today's journal already"
        )));
    }
    Ok(Filled {
        ops: vec![AgentOp::JournalAppend {
            date: day,
            markdown: format!("{line}\n\n{}", body.trim_end()),
            heading: None,
            project: None,
        }],
        words: format!("Add “{heading}” to the journal"),
    })
}

/// `body` as a page of the day, once a day.
fn on_page(kasten: &Kasten, name: &str, body: String, now: Instant) -> Result<Filled> {
    let title = format!("{name} {}", now.day());
    if kasten
        .list()?
        .iter()
        .any(|note| note.title.eq_ignore_ascii_case(&title))
    {
        return Ok(Filled::nothing(format!("“{title}” is there already")));
    }
    Ok(Filled {
        words: format!("Make the page “{title}”"),
        ops: vec![AgentOp::CreateNote {
            note_type: "page".to_owned(),
            title,
            body,
            project: None,
            tags: Vec::new(),
            props: serde_json::Map::new(),
            parent: None,
            template: None,
        }],
    })
}

fn put(kasten: &Kasten, into: Into, name: &str, body: String, now: Instant) -> Result<Filled> {
    match into {
        Into::Page => on_page(kasten, name, body, now),
        Into::Journal => in_journal(kasten, name, &body, now),
    }
}

/// Active projects nothing has changed in for a while, the longest first.
fn sleeping(kasten: &Kasten, into: Into, now: Instant) -> Result<Filled> {
    let notes = kasten.list()?;
    let directory = Directory::new(&notes);
    let since = now.millis.saturating_sub(ASLEEP_DAYS * 86_400_000);
    let mut asleep: Vec<(u64, String)> = Vec::new();
    for project in kasten.project_summaries(&now.day())? {
        let Some(latest) = &project.latest else {
            continue;
        };
        if project.archived || project.status != "Active" || latest.modified >= since {
            continue;
        }
        let Some(page) = directory.note(&project.path) else {
            continue;
        };
        let days = (now.millis - latest.modified) / 86_400_000;
        asleep.push((
            latest.modified,
            format!(
                "- {}, nothing changed for {days} days",
                link(&directory, page)
            ),
        ));
    }
    if asleep.is_empty() {
        return Ok(Filled::nothing("No active project sleeps"));
    }
    asleep.sort();
    let lines: Vec<String> = asleep.into_iter().map(|(_, line)| line).collect();
    let body = format!(
        "{} without a change for {ASLEEP_DAYS} days or more.\n\n{}\n",
        one_of(lines.len(), "active project"),
        section(&lines)
    );
    put(kasten, into, "Projects that sleep", body, now)
}

/// Notes that name another note's title without linking to it.
fn links(kasten: &Kasten, into: Into, now: Instant) -> Result<Filled> {
    let notes = kasten.list()?;
    let directory = Directory::new(&notes);
    let mut named: Vec<_> = notes
        .iter()
        .filter(|note| text::written(note) && worth_linking(&note.title))
        // A title several notes share says of none which is meant.
        .filter(|note| directory.titled(&note.title).len() == 1)
        .collect();
    named.sort_by(|a, b| b.modified.cmp(&a.modified).then(a.path.cmp(&b.path)));
    let mut lines = Vec::new();
    'titles: for note in named.into_iter().take(MOST_TITLES) {
        let found = kasten.mentions(&note.title, &note.path)?;
        if found.is_empty() {
            continue;
        }
        // A link by its path is a link too.
        let linked: Vec<String> = kasten
            .backlinks(&note.path)?
            .into_iter()
            .map(|b| b.path)
            .collect();
        for mention in found {
            let Some(from) = directory.note(&mention.path) else {
                continue;
            };
            if linked.contains(&mention.path) || !text::written(from) {
                continue;
            }
            lines.push(format!(
                "- {} names {}",
                link(&directory, from),
                link(&directory, note)
            ));
            if lines.len() == MOST_LINKS {
                break 'titles;
            }
        }
    }
    if lines.is_empty() {
        return Ok(Filled::nothing("No note names another without a link"));
    }
    let body = format!(
        "Notes that name another note without linking to it.\n\n{}\n",
        lines.join("\n")
    );
    put(kasten, into, "Link suggestions", body, now)
}

/// A title that says something: not a day, a number or a word of two letters.
fn worth_linking(title: &str) -> bool {
    let letters = title.chars().filter(|c| c.is_alphabetic()).count();
    letters >= SHORTEST_TITLE && !title.to_lowercase().starts_with("untitled")
}
