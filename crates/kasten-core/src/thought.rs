//! What somebody means by a line they type to keep: "Call Ana tomorrow 14:00
//! #work" is a to-do with a day, a time and a tag. Read by everything that
//! takes a thought, and written as plain Markdown.
//!
//! Nothing is guessed. A mark says what is meant (`[]`, `@friday`, `#tag`,
//! `>project`); without one, only a day at the very end counts, in words that
//! can mean nothing else, and never in a longer text. Whatever is not
//! understood stays the words it was.
//!
//! The app reads the same (`app/src/lib/read-thought.ts`);
//! `fixtures/days/thoughts.json` holds the cases both are held to.

mod day_words;
mod line;
mod marks;
mod when;

use std::collections::BTreeSet;

use serde::Serialize;

pub(crate) use line::is_space;
pub(crate) use marks::{closed, tag_of, whole_box};

use crate::tags::formula::Day;
use crate::time::Instant;
use line::{Line, read_line};
use when::Now;

/// A project `>name` can mean.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Project {
    /// Its folder under `projects/`.
    pub slug: String,
    pub title: String,
}

/// What a thought is read with.
#[derive(Debug, Clone, Default)]
pub struct Reading {
    /// The person's day, `YYYY-MM-DD`; days in words are read only with one.
    pub today: String,
    /// The person's time, `HH:MM`.
    pub clock: String,
    /// The day weeks start on: 1 Monday, 0 Sunday, 6 Saturday.
    pub week_start: i64,
    pub projects: Vec<Project>,
    /// The field takes to-dos only, so every line is one.
    pub todo: bool,
    /// The keys of the parts to leave as words.
    pub off: BTreeSet<String>,
}

impl Reading {
    /// Read at `now` on the person's clock, with no projects.
    pub fn at(now: Instant) -> Reading {
        Reading {
            today: now.day(),
            clock: now
                .clock()
                .unwrap_or_else(|| now.rfc3339()[11..16].to_owned()),
            week_start: crate::days::WEEK_START,
            ..Reading::default()
        }
    }
}

/// Something that was understood.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Part {
    /// Names it while the text changes round it: to leave it as words.
    pub key: String,
    /// The words it was read from.
    pub said: String,
    #[serde(flatten)]
    pub meaning: Meaning,
}

/// What a part says. In the order parts are listed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Meaning {
    Todo,
    When { day: String, time: Option<String> },
    Repeat { rule: String },
    Project { slug: String, title: String },
    Tag { tag: String },
    Link,
}

impl Meaning {
    fn place(&self) -> u8 {
        match self {
            Meaning::Todo => 0,
            Meaning::When { .. } => 1,
            Meaning::Repeat { .. } => 2,
            Meaning::Project { .. } => 3,
            Meaning::Tag { .. } => 4,
            Meaning::Link => 5,
        }
    }
}

/// A text as it was understood.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Thought {
    /// Whether its first line is a to-do.
    pub todo: bool,
    /// The first line as Markdown, a to-do's without its box.
    pub line: String,
    /// All of it as Markdown, a to-do with its box.
    pub markdown: String,
    /// The tags it names, each once, without `#`.
    pub tags: Vec<String>,
    /// The project it names.
    pub project: Option<Project>,
    pub parts: Vec<Part>,
}

impl Thought {
    /// The tags to keep it with: `given` ones, then those it names.
    pub fn tags_with(&self, given: &[String]) -> Vec<String> {
        let mut all = given.to_vec();
        for tag in &self.tags {
            if !has_tag(given, tag) {
                all.push(tag.clone());
            }
        }
        all
    }
}

/// Whether `tag` is among `tags`, with or without `#` and in any case.
pub(crate) fn has_tag(tags: &[String], tag: &str) -> bool {
    let bare = |tag: &str| tag.trim().trim_start_matches('#').to_lowercase();
    tags.iter().any(|t| bare(t) == bare(tag))
}

/// What `text` means. Its first line is read whole; of the others only those
/// that are marked as to-dos, and the rest stay as they were typed.
pub fn read(text: &str, reading: &Reading) -> Thought {
    let typed = text.trim_matches(is_space);
    if !reading.todo && marks::is_address(typed) {
        return Thought {
            todo: false,
            line: typed.to_owned(),
            markdown: typed.to_owned(),
            tags: Vec::new(),
            project: None,
            parts: vec![Part {
                key: "link".to_owned(),
                said: typed.to_owned(),
                meaning: Meaning::Link,
            }],
        };
    }
    let now = Day::parse(&reading.today).map(|today| Now {
        today,
        clock: &reading.clock,
        week_start: reading.week_start,
    });
    let lines: Vec<&str> = typed
        .split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .collect();
    let first = read_line(lines[0], reading, now, &reading.projects, lines.len() == 1);
    let mut out = vec![written(&first, "")];
    let (mut tags, mut parts) = (first.tags, first.parts);
    let mut fence = marks::is_fence(lines[0]);
    for line in &lines[1..] {
        if marks::is_fence(line) {
            fence = !fence;
        }
        if fence || marks::todo_box(line).is_none() {
            // Prose right under a to-do would run on in it.
            let runs_on = !line.trim_matches(is_space).is_empty() && !marks::is_block(line);
            if out.len() == 1 && first.todo && runs_on {
                out.push(String::new());
            }
            out.push((*line).to_owned());
            continue;
        }
        let more = read_line(line, reading, now, &[], false);
        let indent = &line[..line.len() - line.trim_start_matches(is_space).len()];
        out.push(if more.todo {
            written(&more, indent)
        } else {
            (*line).to_owned()
        });
        for part in more.parts {
            match &part.meaning {
                Meaning::Todo => continue,
                Meaning::Tag { tag } if has_tag(&tags, tag) => continue,
                Meaning::Tag { tag } => tags.push(tag.clone()),
                _ => {}
            }
            parts.push(part);
        }
    }
    parts.sort_by_key(|part| part.meaning.place());
    Thought {
        todo: first.todo,
        line: first.text,
        markdown: out.join("\n"),
        tags,
        project: first.project,
        parts,
    }
}

/// A line as Markdown, a to-do behind the box it was typed with or a new one.
fn written(line: &Line, indent: &str) -> String {
    match &line.typed_box {
        _ if !line.todo || line.text.is_empty() => line.text.clone(),
        Some(typed) => format!("{typed}{}", line.text),
        None => format!("{indent}- [ ] {}", line.text),
    }
}

#[cfg(test)]
#[path = "thought_tests.rs"]
mod tests;
