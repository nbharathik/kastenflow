//! How a project stands, in one sentence: a plain line under the heading
//! "Updates" of the project's page, newest first, so it can be read in any
//! editor. Adding a line only adds text; every byte that was there stays.

use serde::{Deserialize, Serialize};

use crate::clip::shown_title;
use crate::dates::is_real_day;
use crate::error::{Error, Result};
use crate::extract::fence_after;

/// What a line says first. Stuck is the health `Blocked`.
pub const STATES: [&str; 3] = ["On track", "At risk", "Stuck"];
/// The longest sentence, in characters.
pub const MAX_SENTENCE: usize = 300;

/// What a person (or an agent, proposing) says of a project.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StandingInput {
    /// On track, At risk or Stuck.
    pub state: String,
    pub text: String,
}

/// The newest line under "Updates".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Standing {
    /// On track, At risk or Stuck; none for a line written by hand without one.
    pub state: Option<String>,
    pub text: String,
    /// `YYYY-MM-DD`; none when the line has no day.
    pub day: Option<String>,
}

/// One line of the section, as an update reads it.
struct Line<'a> {
    text: &'a str,
    /// Where it starts in the body.
    at: usize,
}

/// The section under "Updates": where its text starts, and the lines that are
/// updates, with whether each comes before any smaller heading.
#[derive(Default)]
struct Section<'a> {
    start: Option<usize>,
    lines: Vec<(Line<'a>, bool)>,
    /// A code block is still open where the page ends.
    open_fence: bool,
}

/// `input` with its state spelled as in `STATES` and its text on one line.
pub fn checked(input: &StandingInput) -> Result<StandingInput> {
    let state = STATES
        .iter()
        .find(|s| s.eq_ignore_ascii_case(input.state.trim()))
        .ok_or_else(|| {
            Error::Invalid(format!(
                "How a project stands is one of: {}, not “{}”",
                STATES.join(", "),
                input.state.trim()
            ))
        })?;
    // On one line, without characters nobody sees.
    let text = shown_title(&input.text);
    if text.is_empty() {
        return Err(Error::Invalid(
            "Say in one sentence how the project stands".to_owned(),
        ));
    }
    if text.chars().count() > MAX_SENTENCE {
        return Err(Error::Invalid(format!(
            "That is too long: one sentence of at most {MAX_SENTENCE} characters"
        )));
    }
    Ok(StandingInput {
        state: (*state).to_owned(),
        text,
    })
}

/// The health property a state is kept as.
pub fn health_of(state: &str) -> &str {
    if state == "Stuck" { "Blocked" } else { state }
}

/// A heading's level and words, without its marks.
fn heading(line: &str) -> Option<(usize, &str)> {
    let text = line.trim_start_matches(' ');
    if line.len() - text.len() > 3 {
        return None;
    }
    let level = text.bytes().take_while(|b| *b == b'#').count();
    let words = &text[level..];
    let marked = (1..=6).contains(&level) && (words.is_empty() || words.starts_with([' ', '\t']));
    marked.then(|| {
        let words = words.trim().trim_end_matches('#');
        (level, words.trim_matches([' ', '\t', '*', '_', ':']))
    })
}

/// The words of a list item that is not inside another one.
fn item(line: &str) -> Option<&str> {
    let text = line.strip_prefix(' ').unwrap_or(line);
    ["- ", "* ", "+ "]
        .iter()
        .find_map(|mark| text.strip_prefix(mark))
        .map(str::trim)
}

/// The day `text` starts with, and what follows it.
fn day_first(text: &str) -> Option<(&str, &str)> {
    let day = text.get(..10).filter(|day| is_real_day(day))?;
    let rest = &text[10..];
    (rest.is_empty() || rest.starts_with([' ', ':', '\t'])).then(|| {
        let rest = rest.trim_start();
        (day, rest.strip_prefix(':').unwrap_or(rest).trim())
    })
}

/// What a line says as an update: a list item that is no to-do, or a line
/// that starts with a day.
fn update(line: &str) -> Option<&str> {
    let to_do = |t: &str| ["[ ]", "[x]", "[X]"].iter().any(|b| t.starts_with(b));
    match item(line) {
        Some(text) => (!text.is_empty() && !to_do(text)).then_some(text),
        None => day_first(line).map(|_| line.trim()),
    }
}

/// Reads the first section called "Updates". Code blocks hold no headings and
/// no updates.
fn section(body: &str) -> Section<'_> {
    let mut out = Section::default();
    let mut level = 0;
    let mut below = false;
    let mut ended = false;
    let mut fence = None;
    let mut at = 0;
    for raw in body.split_inclusive('\n') {
        let line = raw.trim_end_matches(['\n', '\r']);
        let was_open = fence.is_some();
        let (after, marker) = fence_after(fence, line);
        fence = after;
        let here = at;
        at += raw.len();
        if was_open || marker || ended {
            continue;
        }
        if let Some((depth, words)) = heading(line) {
            if out.start.is_none() {
                if words.eq_ignore_ascii_case("updates") {
                    out.start = Some(at);
                    level = depth;
                }
            } else if depth <= level {
                ended = true;
            } else {
                below = true;
            }
        } else if out.start.is_some()
            && let Some(text) = update(line)
        {
            out.lines.push((Line { text, at: here }, !below));
        }
    }
    out.open_fence = fence.is_some();
    out
}

/// A line taken apart: its day, its state and its sentence.
fn read(text: &str) -> Standing {
    let (day, rest) = match day_first(text) {
        Some((day, rest)) => (Some(day.to_owned()), rest),
        None => (None, text),
    };
    let stated = STATES.iter().find_map(|state| {
        let head = rest.get(..state.len())?;
        let tail = &rest[state.len()..];
        let ends = tail.trim().is_empty() || tail.trim_start().starts_with(':');
        (head.eq_ignore_ascii_case(state) && ends).then(|| {
            let tail = tail.trim();
            (*state, tail.strip_prefix(':').unwrap_or(tail).trim())
        })
    });
    Standing {
        state: stated.map(|(state, _)| state.to_owned()),
        text: stated.map_or(rest, |(_, text)| text).to_owned(),
        day,
    }
}

/// The newest update on a page: the latest day, the first line of that day;
/// a line with no day only when none has one.
pub fn newest(body: &str) -> Option<Standing> {
    let mut best: Option<Standing> = None;
    for (line, _) in section(body).lines {
        let found = read(line.text);
        if best.as_ref().is_none_or(|b| found.day > b.day) {
            best = Some(found);
        }
    }
    best
}

/// `body` with a line for `input` (as `checked` gives it) as the newest under
/// "Updates", the heading made at the end when there is none.
pub fn add(body: &str, input: &StandingInput, day: &str, eol: &str) -> Result<String> {
    let line = format!("- {day} {}: {}{eol}", input.state, input.text);
    let found = section(body);
    let Some(start) = found.start else {
        if found.open_fence {
            return Err(Error::Invalid(
                "A code block on this page is never closed, so nothing can be added after it. Close it first".to_owned(),
            ));
        }
        let gap = if body.trim().is_empty() || ends_blank(body) {
            ""
        } else {
            eol
        };
        let end = line_end(body, eol);
        return Ok(format!("{body}{end}{gap}## Updates{eol}{eol}{line}"));
    };
    // Before the newest line there is; else right under the heading.
    if let Some((first, _)) = found.lines.iter().find(|(_, above)| *above) {
        let (before, rest) = body.split_at(first.at);
        let gap = if item(rest).is_some() { "" } else { eol };
        return Ok(format!("{before}{line}{gap}{rest}"));
    }
    let blank = body[start..]
        .split_inclusive('\n')
        .next()
        .filter(|next| next.trim().is_empty())
        .map_or(0, str::len);
    let (before, rest) = body.split_at(start + blank);
    let end = line_end(before, eol);
    let above = if blank == 0 { eol } else { "" };
    let next = rest.split_inclusive('\n').next().unwrap_or_default();
    let below = if next.trim().is_empty() { "" } else { eol };
    Ok(format!("{before}{end}{above}{line}{below}{rest}"))
}

/// The line end `text` lacks at its end.
fn line_end<'a>(text: &str, eol: &'a str) -> &'a str {
    if text.is_empty() || text.ends_with('\n') {
        ""
    } else {
        eol
    }
}

fn ends_blank(text: &str) -> bool {
    text.ends_with('\n')
        && text
            .lines()
            .next_back()
            .is_some_and(|line| line.trim().is_empty())
}
