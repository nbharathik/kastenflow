//! Find and replace in the Markdown of a page, as the text is written. The
//! search is on that text: a phrase broken by formatting, such as `foo
//! **bar**`, is not found as `foo bar`. A match never reaches into what
//! must stay as it is (the target of a `[[link]]` with its alias, a link's
//! `(address)`, `<autolinks>`, HTML tags, web addresses, citation keys, the
//! marks of lists, tables and bold words); text between tags, such as
//! `<summary>…</summary>`, and callout titles are matched. A replacement is
//! escaped for Markdown in prose and for HTML between tags, and written as
//! it is inside code and formulas.

mod escape;
mod marks;
mod scan;

use std::ops::Range;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use scan::{Ctx, Scanner};

/// The longest search text, in characters.
pub const MAX_QUERY_CHARS: usize = 200;
/// The longest replacement, in characters.
pub const MAX_WITH_CHARS: usize = 1_000;
/// Characters kept on each side of a match in a sample.
const AROUND: usize = 40;

/// What to look for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindSpec {
    pub query: String,
    /// Capitals must agree (otherwise `ärger` finds `Ärger`).
    #[serde(default)]
    pub match_case: bool,
    /// No letter, digit or underscore may stand beside the match.
    #[serde(default)]
    pub whole_word: bool,
}

impl FindSpec {
    /// A search for `query`, ignoring case, anywhere in a word.
    pub fn new(query: &str) -> FindSpec {
        FindSpec {
            query: query.to_owned(),
            match_case: false,
            whole_word: false,
        }
    }

    /// The search text is 1 to 200 characters of one line.
    pub fn check(&self) -> Result<()> {
        let chars = self.query.chars().count();
        if chars == 0 || chars > MAX_QUERY_CHARS {
            return Err(Error::Invalid(format!(
                "The text to find is 1 to {MAX_QUERY_CHARS} characters"
            )));
        }
        if self.query.chars().any(char::is_control) {
            return Err(Error::Invalid(
                "The text to find is one line, without tabs, line breaks or control characters"
                    .to_owned(),
            ));
        }
        Ok(())
    }
}

/// The replacement is at most 1,000 characters of one line.
pub fn check_with(with: &str) -> Result<()> {
    if with.chars().count() > MAX_WITH_CHARS {
        return Err(Error::Invalid(format!(
            "The replacement is at most {MAX_WITH_CHARS} characters"
        )));
    }
    if with.chars().any(char::is_control) {
        return Err(Error::Invalid(
            "The replacement is one line, without tabs, line breaks or control characters"
                .to_owned(),
        ));
    }
    Ok(())
}

/// A match with some of the line around it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchSample {
    /// Line of the page's body, from 0.
    pub line: usize,
    /// Up to 40 characters before the match on its line.
    pub before: String,
    /// The matched text, as written.
    pub text: String,
    /// Up to 40 characters after it.
    pub after: String,
}

/// A match: where it lies in the body, and how the text there is written.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Found {
    pub start: usize,
    pub end: usize,
    /// Line of the body, from 0, and where that line starts.
    pub line: usize,
    pub line_start: usize,
    pub ctx: Ctx,
    /// In a row of a table.
    pub row: bool,
}

/// An accent, or a joiner, that belongs to the character before it.
fn is_joined(c: char) -> bool {
    matches!(c,
        '\u{300}'..='\u{36f}'
        | '\u{1ab0}'..='\u{1aff}'
        | '\u{1dc0}'..='\u{1dff}'
        | '\u{20d0}'..='\u{20ff}'
        | '\u{fe20}'..='\u{fe2f}'
        | '\u{200d}')
}

/// A letter, digit or underscore, or a mark that belongs to the letter before.
fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_' || is_joined(c)
}

/// A character in its lower case, when that is one character.
fn fold(c: char) -> char {
    let mut lower = c.to_lowercase();
    match (lower.next(), lower.next()) {
        (Some(one), None) => one,
        _ => c,
    }
}

struct Needle {
    chars: Vec<char>,
    match_case: bool,
    whole_word: bool,
}

impl Needle {
    fn new(spec: &FindSpec) -> Needle {
        let chars = if spec.match_case {
            spec.query.chars().collect()
        } else {
            spec.query.chars().map(fold).collect()
        };
        Needle {
            chars,
            match_case: spec.match_case,
            whole_word: spec.whole_word,
        }
    }

    /// Matches inside `line[region]`, left to right, none overlapping. A word
    /// boundary looks at the whole line, not only the region.
    fn find_all(&self, line: &str, region: Range<usize>) -> Vec<Range<usize>> {
        let size = self.chars.len();
        let hay: Vec<(usize, char)> = line[region.clone()]
            .char_indices()
            .map(|(at, c)| (region.start + at, c))
            .collect();
        let mut out = Vec::new();
        let mut i = 0;
        while i + size <= hay.len() {
            let same = self.chars.iter().enumerate().all(|(k, &want)| {
                let c = hay[i + k].1;
                if self.match_case {
                    c == want
                } else {
                    fold(c) == want
                }
            });
            if same {
                let start = hay[i].0;
                let end = hay.get(i + size).map_or(region.end, |next| next.0);
                let next = line[end..].chars().next();
                // The `_` of `_word_` is a mark, not a part of the word.
                let mark = |c: char, edge: bool| c == '_' && edge;
                let word_before = line[..start]
                    .chars()
                    .next_back()
                    .is_some_and(|c| is_word(c) && !mark(c, start == region.start));
                let word_after = next.is_some_and(|c| is_word(c) && !mark(c, end == region.end));
                // `cafe` is not in `café`, also when its accent is a
                // character of its own: the accent would be left behind.
                let apart = !next.is_some_and(is_joined)
                    && !(self.whole_word && (word_before || word_after));
                if apart {
                    out.push(start..end);
                    i += size;
                    continue;
                }
            }
            i += 1;
        }
        out
    }
}

/// Every match in a page's body (the text under its frontmatter), in order.
pub(crate) fn find_in_body(body: &str, spec: &FindSpec) -> Vec<Found> {
    let needle = Needle::new(spec);
    if needle.chars.is_empty() {
        return Vec::new();
    }
    let mut scanner = Scanner::default();
    let mut out = Vec::new();
    let mut offset = 0;
    for (line, raw) in body.split_inclusive('\n').enumerate() {
        let content = raw
            .strip_suffix('\n')
            .map_or(raw, |text| text.strip_suffix('\r').unwrap_or(text));
        for region in scanner.regions(content) {
            for found in needle.find_all(content, region.range) {
                out.push(Found {
                    start: offset + found.start,
                    end: offset + found.end,
                    line,
                    line_start: offset,
                    ctx: region.ctx,
                    row: region.row,
                });
            }
        }
        offset += raw.len();
    }
    out
}

/// Whether `title` holds the search text.
pub fn title_matches(title: &str, spec: &FindSpec) -> bool {
    let needle = Needle::new(spec);
    !needle.chars.is_empty() && !needle.find_all(title, 0..title.len()).is_empty()
}

/// The last `n` characters of `text`.
fn tail(text: &str, n: usize) -> String {
    let skip = text.chars().count().saturating_sub(n);
    text.chars().skip(skip).collect()
}

/// The first `n` characters of `text`.
fn head(text: &str, n: usize) -> String {
    text.chars().take(n).collect()
}

/// The first `limit` matches, each with its line around it.
pub(crate) fn samples_of(body: &str, found: &[Found], limit: usize) -> Vec<MatchSample> {
    found
        .iter()
        .take(limit)
        .map(|m| {
            let line_end = body[m.end..]
                .find(['\n', '\r'])
                .map_or(body.len(), |at| m.end + at);
            MatchSample {
                line: m.line,
                before: tail(&body[m.line_start..m.start], AROUND),
                text: body[m.start..m.end].to_owned(),
                after: head(&body[m.end..line_end], AROUND),
            }
        })
        .collect()
}

fn refused(why: &str) -> Error {
    Error::Invalid(format!("{why}, so nothing was replaced"))
}

/// `with` as it is written in the place of `m`, or why it cannot be.
fn piece_for(m: &Found, before: &str, with: &str) -> Result<String> {
    let raw = || {
        if m.row {
            escape::in_row(with)
        } else {
            with.to_owned()
        }
    };
    match m.ctx {
        Ctx::Prose => Ok(escape::prose(with)),
        Ctx::Html => Ok(escape::html(with)),
        Ctx::Inline if with.contains('`') => Err(refused(
            "A replacement with a backtick would end a code span early",
        )),
        Ctx::Math if with.contains('$') => Err(refused(
            "A replacement with a dollar sign would end a formula early",
        )),
        Ctx::MathBlock if with.contains("$$") || with.starts_with('$') || with.ends_with('$') => {
            Err(refused(
                "A replacement with dollar signs would end a formula early",
            ))
        }
        Ctx::Block
            if before.trim().is_empty()
                && (with.trim_start().starts_with("```")
                    || with.trim_start().starts_with("~~~")) =>
        {
            Err(refused(
                "A replacement that starts with a code fence would end a code block",
            ))
        }
        Ctx::Inline | Ctx::Math | Ctx::Block | Ctx::MathBlock => Ok(raw()),
    }
}

/// Backslashes right before `at` in `line`: an odd number means that the last
/// is not the second of a pair.
fn odd_backslashes(line: &str) -> bool {
    line.bytes().rev().take_while(|c| *c == b'\\').count() % 2 == 1
}

/// Marks with nothing left between them (`****`, `~~~~`, `$$`) would read as a
/// rule or open a block of code or a formula that swallows the page, so they
/// go with the last of their text: `from..to` of `line`, grown over them.
fn with_empty_marks(line: &str, mut from: usize, mut to: usize) -> Range<usize> {
    let b = line.as_bytes();
    while from > 0 && to < b.len() {
        let mark = b[from - 1];
        let before = b[..from].iter().rev().take_while(|c| **c == mark).count();
        let after = b[to..].iter().take_while(|c| **c == mark).count();
        let paired = match mark {
            b'*' | b'_' | b'`' => true,
            b'~' | b'$' => before <= 2,
            b'=' => before == 2,
            _ => false,
        };
        if !paired || before != after || odd_backslashes(&line[..from - before]) {
            break;
        }
        from -= before;
        to += after;
    }
    from..to
}

/// A line with its matches replaced.
fn replace_in_line(line: &str, found: &[Found], with: &str) -> Result<String> {
    let mut out = String::with_capacity(line.len() + with.len());
    let mut cursor = 0;
    // Where a replacement stands at the start of the line's text.
    let mut opens = None;
    let mut i = 0;
    while let Some(m) = found.get(i) {
        let at = |n: usize| n - m.line_start;
        let (mut start, mut end) = (at(m.start), at(m.end));
        let mut piece = piece_for(m, &line[..start], with)?;
        i += 1;
        let prose = m.ctx == Ctx::Prose;
        if with.trim().is_empty() {
            // Matches side by side leave nothing together.
            while let Some(next) = found.get(i).filter(|next| at(next.start) == end) {
                end = at(next.end);
                piece.push_str(with);
                i += 1;
            }
            if !matches!(m.ctx, Ctx::Html | Ctx::Block) {
                let grown = with_empty_marks(line, start, end);
                (start, end) = (grown.start.max(cursor), grown.end);
            }
        }
        let mut before = &line[cursor..start];
        let mut first = start <= marks::text_start(line);
        if prose && odd_backslashes(&line[..start]) {
            if line[start..].starts_with(|c: char| c.is_ascii_punctuation()) {
                // It kept the mark that goes from formatting.
                before = &before[..before.len().saturating_sub(1)];
                first = start <= marks::text_start(line) + 1;
            } else if piece
                .chars()
                .chain(line[end..].chars())
                .next()
                .is_none_or(|c| c.is_ascii_punctuation())
            {
                // It was plain before a letter, and would not be before this.
                piece.insert(0, '\\');
            }
        }
        out.push_str(before);
        if prose && opens.is_none() && first {
            opens = Some(out.len());
        }
        out.push_str(&piece);
        cursor = end;
    }
    out.push_str(&line[cursor..]);
    if let Some(from) = opens
        && let Some(at) = marks::block_at(&out[from..])
    {
        out.insert(from + at, '\\');
    }
    Ok(out)
}

/// `body` with every match replaced, and how many there were. Everything
/// else, line endings included, stays as it was.
pub(crate) fn replace_in_body(body: &str, spec: &FindSpec, with: &str) -> Result<(String, usize)> {
    spec.check()?;
    check_with(with)?;
    let found = find_in_body(body, spec);
    let mut out = String::with_capacity(body.len());
    let mut cursor = 0;
    for on_line in found.chunk_by(|a, b| a.line == b.line) {
        let start = on_line[0].line_start;
        let end = body[start..].find('\n').map_or(body.len(), |at| start + at);
        let end = start + body[start..end].trim_end_matches('\r').len();
        out.push_str(&body[cursor..start]);
        out.push_str(&replace_in_line(&body[start..end], on_line, with)?);
        cursor = end;
    }
    out.push_str(&body[cursor..]);
    Ok((out, found.len()))
}

#[cfg(test)]
mod tests;
