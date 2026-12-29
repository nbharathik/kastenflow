//! What Logseq and Roam write alike in a bullet, as KastenFlow writes it:
//! links to blocks, `{{commands}}`, tags of several words, days by their
//! long names, to-dos with their days, and `key:: value` lines.

use std::collections::HashMap;

use serde_json::map::Entry;
use serde_json::{Map, Number, Value};

use super::days::parse_day;
use super::highlight::highlights;
use super::markdown::{Link, rewrite_links, wiki_link};
use super::outline::{Block, Reshaped, render};
use super::plan::Note;
use super::prose::map_prose;
use super::warnings::{Warn, Warnings};

/// Where a block is, for links to it.
#[derive(Debug, Clone, Default)]
pub(crate) struct Ref {
    /// Its page's place.
    pub place: String,
    /// Its words, as a link shows them.
    pub words: String,
    /// Set when it is a heading of the page, which an embed can show whole.
    pub heading: Option<String>,
}

/// Rewrites the text of one page's bullets.
pub(crate) struct Inline<'a> {
    /// The page's key, for what there is to tell.
    pub source: &'a str,
    /// The ways the app writes a day, as moment.js formats.
    pub days: &'a [String],
    pub refs: &'a HashMap<String, Ref>,
    pub warnings: &'a mut Warnings,
    /// Tags of several words, found on the way.
    pub tags: Vec<String>,
}

/// Commands that only show what an address leads to.
const SHOWS: [&str; 10] = [
    "video", "youtube", "vimeo", "bilibili", "tweet", "twitter", "pdf", "iframe", "img", "audio",
];

impl Inline<'_> {
    pub fn text(&mut self, text: &str) -> String {
        let text = map_prose(text, |part| {
            let part = self.commands(part);
            let part = labelled(&part, "](((", ")))", |id, label| {
                self.block(id, Some(label))
            });
            let part = labelled(&part, "]([[", "]])", |page, label| {
                Some(wiki_link(false, page, None, Some(label), false))
            });
            let part = self.blocks(&part);
            let part = self.wide_tags(&part);
            self.sizes(&part)
        });
        let (text, plain) = highlights(&text, "==");
        let (text, caret) = highlights(&text, "^^");
        self.warnings
            .add_many(Warn::Highlights, self.source, plain + caret);
        self.day_links(&text)
    }

    /// A link to the block `id`; None when the export does not have it.
    fn block(&mut self, id: &str, label: Option<&str>) -> Option<String> {
        if !is_id(id) {
            return None;
        }
        let Some(found) = self.refs.get(id) else {
            self.warnings.add(Warn::LostBlocks, self.source);
            return None;
        };
        self.warnings.add(Warn::BlockLinks, self.source);
        let words = label.unwrap_or(&found.words);
        Some(wiki_link(false, &found.place, None, Some(words), false))
    }

    /// `((id))` anywhere.
    fn blocks(&mut self, text: &str) -> String {
        let mut out = String::new();
        let mut rest = text;
        while let Some(at) = rest.find("((") {
            let after = &rest[at + 2..];
            let link = after
                .find("))")
                .and_then(|end| Some((end, self.block(&after[..end], None)?)));
            match link {
                Some((end, link)) => {
                    out.push_str(&rest[..at]);
                    out.push_str(&link);
                    rest = &after[end + 2..];
                }
                None => {
                    out.push_str(&rest[..at + 1]);
                    rest = &rest[at + 1..];
                }
            }
        }
        out + rest
    }

    /// `{{embed …}}`, `{{query …}}` and the other commands.
    fn commands(&mut self, text: &str) -> String {
        let mut out = String::new();
        let mut rest = text;
        while let Some(at) = rest.find("{{") {
            let Some(len) = command_len(&rest[at..]) else {
                break;
            };
            let whole = &rest[at..at + len];
            out.push_str(&rest[..at]);
            out.push_str(&self.command(whole));
            rest = &rest[at + len..];
        }
        out + rest
    }

    fn command(&mut self, whole: &str) -> String {
        let inner = whole[2..whole.len() - 2].trim();
        let (name, rest) = match inner.strip_prefix("[[").and_then(|r| r.split_once("]]")) {
            Some(found) => found,
            None => inner
                .find([':', ' '])
                .map_or((inner, ""), |at| inner.split_at(at)),
        };
        let given = rest.trim_start_matches(':').trim();
        let name = name.to_lowercase();
        if name.starts_with("embed") {
            if let Some(id) = given.strip_prefix("((").and_then(|r| r.strip_suffix("))")) {
                let heading = self
                    .refs
                    .get(id)
                    .and_then(|r| Some((r, r.heading.clone()?)));
                if let Some((found, heading)) = heading {
                    return wiki_link(true, &found.place, Some(&heading), None, false);
                }
                return self.block(id, None).unwrap_or_else(|| whole.to_owned());
            }
            if given.starts_with("[[") && given.ends_with("]]") {
                return format!("!{given}");
            }
        }
        if name == "query" || name == "q" {
            self.warnings.add(Warn::Queries, self.source);
            return format!("`{whole}`");
        }
        let address = given.starts_with("https://") || given.starts_with("http://");
        if SHOWS.contains(&name.as_str()) && address && !given.contains(char::is_whitespace) {
            return given.to_owned();
        }
        self.warnings.add(Warn::Macros, self.source);
        whole.to_owned()
    }

    /// `#[[two words]]` as a link to that page, and the tag `two-words`.
    fn wide_tags(&mut self, text: &str) -> String {
        let mut out = String::new();
        let mut rest = text;
        while let Some(at) = rest.find("#[[") {
            let after = &rest[at + 3..];
            let Some(end) = after.find("]]") else {
                break;
            };
            let page = after[..end].trim();
            out.push_str(&rest[..at]);
            if page.contains(char::is_whitespace) {
                self.tags.push(tag_of(page));
                out.push_str(&format!("[[{page}]]"));
            } else {
                out.push_str(&format!("#{page}"));
            }
            rest = &after[end + 2..];
        }
        out + rest
    }

    /// `![…](…){:height 300, :width 400}` without its size.
    fn sizes(&mut self, text: &str) -> String {
        let mut out = String::new();
        let mut rest = text;
        while let Some(at) = rest.find("){:") {
            let Some(end) = rest[at..].find('}') else {
                break;
            };
            self.warnings.add(Warn::PictureSizes, self.source);
            out.push_str(&rest[..=at]);
            rest = &rest[at + end + 1..];
        }
        out + rest
    }

    /// `[[Oct 2nd, 2026]]` as `[[2026-10-02]]`.
    fn day_links(&self, text: &str) -> String {
        rewrite_links(text, |link| match link {
            Link::Wiki {
                embed,
                target,
                heading,
                alias,
                escaped_pipe,
            } => {
                let day = self.day(target)?;
                Some(wiki_link(
                    *embed,
                    &day,
                    heading.as_deref(),
                    alias.as_deref(),
                    *escaped_pipe,
                ))
            }
            Link::Markdown { .. } => None,
        })
    }

    fn day(&self, name: &str) -> Option<String> {
        self.days.iter().find_map(|format| parse_day(format, name))
    }
}

fn is_id(id: &str) -> bool {
    id.len() >= 6
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_".contains(c))
}

/// How long the `{{…}}` at the start of `text` is, with the braces inside it.
fn command_len(text: &str) -> Option<usize> {
    let mut depth = 0usize;
    for (at, c) in text.char_indices() {
        match c {
            '{' => depth += 1,
            '}' => depth -= 1,
            _ => {}
        }
        if depth == 0 {
            if text[..at].ends_with('}') {
                return Some(at + 1);
            }
            break;
        }
    }
    // The braces inside do not pair up: to the first end there is.
    text.find("}}").map(|at| at + 2)
}

/// Replaces `[label]` with `open`…`close` after it by what `change` gives for
/// what stands between those and the label.
fn labelled(
    text: &str,
    open: &str,
    close: &str,
    mut change: impl FnMut(&str, &str) -> Option<String>,
) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(at) = rest.find(open) {
        let after = &rest[at + open.len()..];
        let found = rest[..at].rfind('[').and_then(|start| {
            let end = after.find(close)?;
            Some((start, end, change(&after[..end], &rest[start + 1..at])?))
        });
        match found {
            Some((start, end, link)) => {
                out.push_str(&rest[..start]);
                out.push_str(&link);
                rest = &after[end + close.len()..];
            }
            None => {
                out.push_str(&rest[..at + 1]);
                rest = &rest[at + 1..];
            }
        }
    }
    out + rest
}

/// A page's name as a tag: `[[two words]]` → `two-words`.
pub(crate) fn tag_of(name: &str) -> String {
    let name = name.trim().trim_start_matches('#');
    let name = name.trim_start_matches("[[").trim_end_matches("]]");
    name.split_whitespace().collect::<Vec<_>>().join("-")
}

/// `key:: value` on a line of its own.
pub(crate) fn property(line: &str) -> Option<(&str, &str)> {
    let (key, value) = line.trim().split_once("::")?;
    let name = |c: char| c.is_alphanumeric() || "-_./?".contains(c);
    let fits = !key.is_empty() && key.chars().all(name);
    let apart = value.is_empty() || value.starts_with(char::is_whitespace);
    (fits && apart).then(|| (key, value.trim()))
}

/// A property's value: a number, true or false, or the text as it was written.
pub(crate) fn typed(value: &str) -> Value {
    if let Ok(whole) = value.parse::<i64>()
        && whole.to_string() == value
    {
        return whole.into();
    }
    if let Some(number) = value
        .parse::<f64>()
        .ok()
        .and_then(Number::from_f64)
        .filter(|n| n.to_string() == value)
    {
        return Value::Number(number);
    }
    match value {
        "true" => true.into(),
        "false" => false.into(),
        text => text.into(),
    }
}

/// A day a to-do names, with its hour and how it repeats, in words.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Moment {
    pub day: String,
    pub time: Option<String>,
    pub repeat: Option<String>,
}

impl Moment {
    fn written(&self, day: &str) -> String {
        match &self.time {
            Some(time) => format!("{day} {time}"),
            None => day.to_owned(),
        }
    }
}

/// When a bullet is planned for and when it is due.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct When {
    pub scheduled: Option<Moment>,
    pub deadline: Option<Moment>,
}

/// The word an outliner puts before a to-do, as its box and what the box
/// cannot say.
pub(crate) fn state(word: &str) -> Option<(&'static str, &'static str)> {
    Some(match word {
        "TODO" | "LATER" => ("[ ] ", ""),
        "DOING" | "NOW" | "IN-PROGRESS" => ("[ ] ", "Doing: "),
        "WAITING" | "WAIT" => ("[ ] ", "Waiting: "),
        "DONE" => ("[x] ", ""),
        "CANCELED" | "CANCELLED" => ("[x] ", "Cancelled: "),
        _ => return None,
    })
}

/// A bullet's first line with its box, its days and its priority. The first
/// day a to-do names is the day it is due, so the deadline goes before any
/// day in its words.
pub(crate) fn todo_line(
    state: Option<(&str, &str)>,
    words: &str,
    priority: Option<char>,
    when: &When,
) -> String {
    let mut aside: Vec<String> = Vec::new();
    if let Some(priority) = priority {
        aside.push(format!("priority {priority}"));
    }
    let Some((mark, word)) = state else {
        for (name, moment) in [("scheduled", &when.scheduled), ("deadline", &when.deadline)] {
            if let Some(m) = moment {
                aside.push(format!("{name} {}", m.written(&format!("[[{}]]", m.day))));
                aside.extend(m.repeat.clone());
            }
        }
        return with_aside(words, &aside);
    };
    let due = when.deadline.as_ref().or(when.scheduled.as_ref());
    if let (Some(_), Some(s)) = (&when.deadline, &when.scheduled) {
        aside.push(format!("scheduled {}", s.written(&s.day)));
        aside.extend(s.repeat.clone());
    }
    if let Some(repeat) = due.and_then(|m| m.repeat.clone()) {
        aside.push(repeat);
    }
    let names_a_day = crate::dates::due_date(words).is_some();
    let words = match due {
        Some(m) if names_a_day => {
            format!("{} {words}", m.written(&format!("[[{}]]", m.day)))
        }
        Some(m) => format!("{words} {}", m.written(&format!("@{}", m.day))),
        None => words.to_owned(),
    };
    format!("{mark}{word}{}", with_aside(words.trim(), &aside))
}

fn with_aside(words: &str, aside: &[String]) -> String {
    if aside.is_empty() {
        words.to_owned()
    } else {
        format!("{words} ({})", aside.join(", ")).trim().to_owned()
    }
}

/// Bullets that say `key: value`, for the values of a bullet or a day.
pub(crate) fn value_bullets(props: &[(String, String)]) -> Vec<Block> {
    props
        .iter()
        .map(|(key, value)| Block {
            text: format!("{key}: {value}").trim().to_owned(),
            ..Block::default()
        })
        .collect()
}

/// A page's values as properties, its keys as frontmatter can hold them. A
/// key that is there more than once keeps every value, as a list.
pub(crate) fn as_props(props: &[(String, String)]) -> Map<String, Value> {
    let mut all: Map<String, Value> = Map::new();
    for (key, value) in props {
        let value = typed(value);
        match all.entry(key.replace([':', '#'], "-")) {
            Entry::Vacant(free) => {
                free.insert(value);
            }
            Entry::Occupied(mut there) => match there.get_mut() {
                Value::Array(values) => values.push(value),
                first => *first = Value::Array(vec![first.take(), value]),
            },
        }
    }
    all
}

/// `note` with its blocks as its text, after its frontmatter.
pub(crate) fn finished(mut note: Note, blocks: &[Block], warnings: &mut Warnings) -> Note {
    let mut reshaped = Reshaped::default();
    let body = render(blocks, &mut reshaped);
    if reshaped.paragraphs > 0 {
        warnings.add(Warn::Outline, &note.key);
    }
    warnings.add_many(Warn::BoldHeadings, &note.key, reshaped.bold);
    note.text.push_str(&body);
    note
}

#[cfg(test)]
#[path = "outline_text_tests.rs"]
mod tests;
