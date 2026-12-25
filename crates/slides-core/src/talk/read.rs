//! A page read into its sections and their blocks, each as the page writes it, with whether it is shown or said.

use super::choices::{Choice, choice_of};
use crate::arrange::{figure, quotation};
use crate::markdown::{fence_closes, fence_open};
use crate::model::Paragraph;
use crate::page::{self, Block};

/// The longest a line is, in words and in characters, that still goes on a slide by itself.
const LINE_WORDS: usize = 14;
const LINE_CHARS: usize = 90;
/// A line that ends like a sentence is said when it has more words than this.
const SENTENCE_WORDS: usize = 8;

/// Whether a paragraph is what the speaker says, by its words alone: longer sentences are said, short lines shown.
pub fn is_spoken(text: &str) -> bool {
    let text = text.trim();
    let words = text.split_whitespace().count();
    if words == 0 {
        return false;
    }
    // A quotation, or a line that begins with a figure, is made to be seen.
    let quoted = text.starts_with(['"', '\u{201c}', '\u{ab}', '\u{201e}']);
    if quoted && text.chars().count() <= 260 {
        return false;
    }
    let sentences = text
        .split_whitespace()
        .rev()
        .skip(1)
        .filter(|w| w.chars().count() > 2 && w.ends_with(['.', '!', '?']))
        .count();
    if sentences > 0 {
        return words > SENTENCE_WORDS / 2;
    }
    if figure(text).is_some() {
        return false;
    }
    let ended = text.ends_with(['.', '!', '?', ':', ';']);
    words > LINE_WORDS || text.chars().count() > LINE_CHARS || (ended && words > SENTENCE_WORDS)
}

/// A block of a section: a paragraph, a whole list, a table, a picture, code. Columns are one block with a part for
/// each column.
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Piece {
    /// Which block of the section it is, comments not counted.
    pub at: usize,
    pub markdown: String,
    /// What it says.
    pub blocks: Vec<Block>,
    pub said: bool,
    /// It begins a column of its own.
    pub column: bool,
}

/// A stretch of the page that makes a slide, or more when it is too much for one.
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Part {
    /// 0 for the words before the first heading, else which heading of the first two levels it is.
    pub section: usize,
    /// The level of its heading; 0 for the words before the first one.
    pub level: u8,
    /// The heading as the page writes it.
    pub heading: String,
    pub looks: Vec<String>,
    pub pieces: Vec<Piece>,
}

/// The level and the words of a heading of the first two levels.
fn heading(line: &str) -> Option<(u8, String)> {
    let trimmed = line.trim_end();
    let indent = trimmed.len() - trimmed.trim_start_matches(' ').len();
    let rest = &trimmed[indent..];
    let level = rest.bytes().take_while(|b| *b == b'#').count();
    let words = &rest[level..];
    if indent > 3
        || !(1..=2).contains(&level)
        || !(words.is_empty() || words.starts_with([' ', '\t']))
    {
        return None;
    }
    let words = words.trim();
    let open = words.trim_end_matches('#');
    let closed = open.len() < words.len() && (open.is_empty() || open.ends_with([' ', '\t']));
    let words = if closed { open.trim_end() } else { words };
    Some((level as u8, words.to_owned()))
}

/// What a line is of a list: whether it starts an item, and whether the list counts.
fn item(line: &str) -> Option<bool> {
    let rest = line.trim_start_matches([' ', '\t']);
    let after = |at: usize| rest[at..].is_empty() || rest[at..].starts_with([' ', '\t']);
    if rest.starts_with(['-', '*', '+']) && after(1) {
        return Some(false);
    }
    let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
    let counts = (1..=9).contains(&digits)
        && matches!(rest.as_bytes().get(digits), Some(b'.' | b')'))
        && after(digits + 1);
    counts.then_some(true)
}

fn is_indented(line: &str) -> bool {
    line.starts_with([' ', '\t'])
}

fn is_rule(line: &str) -> bool {
    matches!(page::blocks(line).as_slice(), [Block::Rule])
}

/// Where the block that begins at `from` ends.
fn end_of(lines: &[&str], from: usize) -> usize {
    let line = lines[from];
    let trimmed = line.trim();
    let until = |closes: &dyn Fn(&str) -> bool| {
        lines[from + 1..]
            .iter()
            .position(|l| closes(l))
            .map_or(lines.len(), |n| from + n + 2)
    };
    if let Some((ch, n)) = fence_open(line) {
        return until(&|l| fence_closes(l, ch, n));
    }
    if let Some(rest) = trimmed.strip_prefix("$$") {
        if rest.len() >= 2 && rest.ends_with("$$") {
            return from + 1;
        }
        return until(&|l| l.trim_end().ends_with("$$"));
    }
    if trimmed.starts_with("<!--") {
        return if trimmed.contains("-->") {
            from + 1
        } else {
            until(&|l| l.contains("-->"))
        };
    }
    if trimmed.starts_with("<details") {
        return until(&|l| l.trim_start().starts_with("</details"));
    }
    if heading(line).is_some()
        || trimmed.starts_with('#')
            && line.len() - line.trim_start().len() < 4
            && page_heading(line)
    {
        return from + 1;
    }
    if is_rule(line) {
        return from + 1;
    }
    if let Some(counted) = item(line) {
        return list_end(lines, from, counted);
    }
    if trimmed.starts_with('>') {
        return lines[from..]
            .iter()
            .position(|l| !l.trim_start().starts_with('>'))
            .map_or(lines.len(), |n| from + n);
    }
    // A paragraph, a picture or a table: down to a blank line or something that begins another block.
    let mut at = from + 1;
    while at < lines.len() && !lines[at].trim().is_empty() && !begins(lines[at]) {
        at += 1;
    }
    at
}

fn page_heading(line: &str) -> bool {
    matches!(page::blocks(line).as_slice(), [Block::Heading { .. }])
}

/// Whether a line ends the paragraph above it.
fn begins(line: &str) -> bool {
    let trimmed = line.trim_start();
    fence_open(line).is_some()
        || trimmed.starts_with("$$")
        || trimmed.starts_with("<!--")
        || trimmed.starts_with("<details")
        || trimmed.starts_with('>')
        || page_heading(line)
        || item(line).is_some()
        || is_rule(line)
}

/// A list goes on over its items, what is indented under them, and the blank lines between.
fn list_end(lines: &[&str], from: usize, counted: bool) -> usize {
    let mut end = from + 1;
    let mut at = from + 1;
    let mut blank = false;
    let mut fence = None;
    while at < lines.len() {
        let line = lines[at];
        if let Some((ch, n)) = fence {
            if fence_closes(line, ch, n) {
                fence = None;
            }
            at += 1;
            end = at;
            continue;
        }
        if line.trim().is_empty() {
            blank = true;
            at += 1;
            continue;
        }
        let goes_on = match item(line) {
            Some(_) if is_indented(line) => true,
            Some(kind) => kind == counted && !is_rule(line),
            None => is_indented(line) || (!blank && !begins(line)),
        };
        if !goes_on {
            break;
        }
        if is_indented(line) {
            fence = fence_open(line.trim_start());
        }
        blank = false;
        at += 1;
        end = at;
    }
    end
}

fn marker(line: &str) -> Option<String> {
    let inner = line.trim().strip_prefix("<!--")?.strip_suffix("-->")?;
    Some(inner.trim().to_ascii_lowercase())
}

fn opens_columns(line: &str) -> bool {
    marker(line).is_some_and(|m| {
        m.strip_prefix("columns").is_some_and(|rest| {
            rest.chars()
                .all(|c| c.is_ascii_digit() || matches!(c, '/' | ' ' | '\t'))
        })
    })
}

/// Whether some blocks are what the speaker says: one paragraph that reads like it.
fn said_by_rule(blocks: &[Block]) -> bool {
    matches!(blocks, [Block::Paragraph { runs }] if is_spoken(&page::plain(runs)))
}

/// Callouts are drawn as their words: a slide has no boxes of its own for them.
fn plain_callouts(blocks: Vec<Block>) -> Vec<Block> {
    let is_callout = blocks.iter().any(|b| {
        matches!(
            b,
            Block::Quote {
                callout: Some(_),
                ..
            }
        )
    });
    blocks
        .into_iter()
        .map(|block| match block {
            Block::Quote { runs, .. } if is_callout => Block::Paragraph { runs },
            other => other,
        })
        .collect()
}

/// The blocks between `from` and `to`; `at` counts them.
fn pieces(lines: &[&str], at: &mut usize, looks: &mut Vec<String>) -> Vec<Piece> {
    let mut out: Vec<Piece> = Vec::new();
    let mut side: Option<bool> = None;
    let mut i = 0;
    while i < lines.len() {
        if lines[i].trim().is_empty() {
            i += 1;
            continue;
        }
        match choice_of(lines[i]) {
            Some(Choice::Look(chosen)) => {
                if looks.is_empty() {
                    *looks = chosen;
                }
                i += 1;
                continue;
            }
            Some(choice) => {
                side = Some(choice == Choice::Say);
                i += 1;
                continue;
            }
            None => {}
        }
        if opens_columns(lines[i])
            && let Some(n) = lines[i + 1..]
                .iter()
                .position(|l| marker(l).as_deref() == Some("/columns"))
        {
            let inside = &lines[i + 1..i + 1 + n];
            for column in inside.split(|l| marker(l).as_deref() == Some("column")) {
                // Every block inside the columns is the one block they are.
                let mut nested = pieces(column, &mut 0, looks);
                for (k, piece) in nested.iter_mut().enumerate() {
                    piece.at = *at;
                    piece.column = k == 0;
                    piece.said = side.unwrap_or(piece.said);
                }
                out.append(&mut nested);
            }
            side = None;
            *at += 1;
            i += n + 2;
            continue;
        }
        let end = end_of(lines, i).max(i + 1);
        let markdown = lines[i..end].join("\n").trim_end().to_owned();
        let is_comment = lines[i].trim_start().starts_with("<!--");
        let blocks = plain_callouts(page::blocks(&markdown));
        i = end;
        // Comments the talk does not know, and lines between parts, are neither shown nor said.
        if is_comment {
            continue;
        }
        let here = *at;
        *at += 1;
        if blocks.is_empty() || matches!(blocks.as_slice(), [Block::Rule]) {
            side = None;
            continue;
        }
        let said = side.take().unwrap_or_else(|| said_by_rule(&blocks));
        out.push(Piece {
            at: here,
            markdown,
            blocks,
            said,
            column: false,
        });
    }
    out
}

/// The page cut at its headings of the first two levels. The words before the first one come first, always.
pub(super) fn read(markdown: &str) -> Vec<Part> {
    let body = page::strip_frontmatter(markdown);
    let lines: Vec<&str> = body.lines().collect();
    let mut cuts: Vec<(usize, u8, String)> = vec![(0, 0, String::new())];
    let mut i = 0;
    while i < lines.len() {
        if lines[i].trim().is_empty() {
            i += 1;
            continue;
        }
        if let Some((level, words)) = heading(lines[i]) {
            cuts.push((i, level, words));
            i += 1;
            continue;
        }
        i = end_of(&lines, i).max(i + 1);
    }
    cuts.iter()
        .enumerate()
        .map(|(n, (from, level, words))| {
            let to = cuts.get(n + 1).map_or(lines.len(), |next| next.0);
            let from = if n == 0 { *from } else { from + 1 };
            let mut looks = Vec::new();
            Part {
                section: n,
                level: *level,
                heading: words.clone(),
                pieces: pieces(&lines[from..to.max(from)], &mut 0, &mut looks),
                looks,
            }
        })
        .collect()
}

/// Whether paragraphs are a quotation, in quotation marks or set as one.
pub(super) fn is_quotation(paragraphs: &[Paragraph]) -> bool {
    quotation(paragraphs).is_some()
}
