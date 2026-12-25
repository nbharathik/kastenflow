//! Footnotes (`[^1]`) and link definitions (`[x]: address`): a mark in the
//! text and, somewhere else on the page, what it stands for. When text moves
//! to another page the two must stay together, and may not meet a mark of the
//! same name there: a claim would end up with another page's source. This file
//! finds them; `moved` keeps them right.

mod moved;
#[cfg(test)]
mod tests;

pub(crate) use moved::{along, kept_apart};

use std::ops::Range;

use super::blocks::Page;
use super::lines::{split_lines, trim_indent};
use super::scan::RawKind;
use super::scan_list::list_marker;
use super::scan_rules::{is_footnote_definition, is_link_definition};
use crate::extract::fence_after;

/// What a label names. The two never meet: `[^1]` is not `[1]`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
enum Sort {
    Link,
    Foot,
}

/// A label as Markdown compares it: whatever its case and its blanks.
type Label = (Sort, String);

fn label(sort: Sort, words: &str) -> Label {
    let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
    (sort, words.to_lowercase())
}

/// Where a mark's label is written, and how another one is put there.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Spot {
    /// These bytes are the label: `[^1]`, `[text][x]`.
    Here(Range<usize>),
    /// The text is the label (`[x]`, `[x][]`): another one goes between brackets of its own, in these bytes.
    After(Range<usize>),
}

#[derive(Debug, Clone)]
struct Mark {
    label: Label,
    at: usize,
    spot: Spot,
}

/// What a label stands for, as it is written on the page.
#[derive(Debug, Clone)]
struct Definition {
    label: Label,
    /// The label between its brackets.
    words: Range<usize>,
    /// All its lines, with their line ends.
    whole: Range<usize>,
}

impl Definition {
    /// What it says, whatever its blanks.
    fn says(&self, body: &str) -> String {
        let text = body[self.words.end..self.whole.end].trim_start_matches("]:");
        text.split_whitespace().collect::<Vec<_>>().join(" ")
    }
}

/// The marks and definitions of a body, in its order.
#[derive(Debug, Default)]
struct Labels {
    marks: Vec<Mark>,
    definitions: Vec<Definition>,
}

/// The label of the definition line `text`, which starts at `from`.
fn words_at(text: &str, from: usize, sort: Sort) -> Range<usize> {
    let open = text.len() - trim_indent(text).len() + if sort == Sort::Foot { 2 } else { 1 };
    let end = text[open..].find(']').map_or(text.len(), |at| open + at);
    from + open..from + end
}

/// Where the line at `end` (without its line end) really ends.
fn past_line_end(body: &str, end: usize) -> usize {
    let rest = &body[end..];
    end + ["\r\n", "\n"]
        .iter()
        .find(|eol| rest.starts_with(**eol))
        .map_or(0, |eol| eol.len())
}

/// The end of the code span that starts at `at`, or of its backticks when nothing closes it.
fn code_end(b: &[u8], at: usize) -> usize {
    let run = |from: usize| b[from..].iter().take_while(|c| **c == b'`').count();
    let ticks = run(at);
    let mut i = at + ticks;
    while i < b.len() {
        if b[i] != b'`' {
            i += 1;
            continue;
        }
        let closing = run(i);
        i += closing;
        if closing == ticks {
            return i;
        }
    }
    at + ticks
}

/// The bracket that closes the one before `from`: `close` is `]` or `)`.
fn closing(b: &[u8], from: usize, (open, close): (u8, u8)) -> Option<usize> {
    let mut depth = 1;
    let mut i = from;
    while i < b.len() {
        match b[i] {
            b'\\' => i += 1,
            b'`' => {
                i = code_end(b, i);
                continue;
            }
            c if c == open => depth += 1,
            c if c == close => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// The box of a to-do is no mark: `- [x] done`.
fn is_box(line: &str, open: usize, words: &str) -> bool {
    matches!(words.trim(), "" | "x" | "X")
        && list_marker(line.trim_start_matches([' ', '\t', '>'])).is_some()
        && line[..open].trim_end().ends_with(['-', '*', '+', '.', ')'])
}

/// The marks of a line that starts at `base` in the body.
fn marks_in(line: &str, base: usize, out: &mut Vec<Mark>) {
    let b = line.as_bytes();
    let mut i = 0;
    while i < b.len() {
        match (b[i], b.get(i + 1)) {
            (b'\\', _) => i += 2,
            (b'`', _) => i = code_end(b, i),
            // A wiki link holds no marks.
            (b'[', Some(b'[')) => match line[i + 2..].find("]]") {
                Some(len) => i += len + 4,
                None => i += 2,
            },
            (b'[', Some(b'^')) => {
                let words = line[i + 2..].split(']').next().unwrap_or_default();
                let end = i + 2 + words.len();
                if !words.is_empty() && end < b.len() && !words.contains([' ', '\t', '[']) {
                    out.push(Mark {
                        label: label(Sort::Foot, words),
                        at: base + i,
                        spot: Spot::Here(base + i + 2..base + end),
                    });
                    i = end + 1;
                } else {
                    i += 2;
                }
            }
            (b'[', _) => {
                if let Some(end) = closing(b, i + 1, (b'[', b']')) {
                    let words = &line[i + 1..end];
                    let rest = &line[end + 1..];
                    let own = |spot: Range<usize>| Mark {
                        label: label(Sort::Link, words),
                        at: base + i,
                        spot: Spot::After(base + spot.start..base + spot.end),
                    };
                    if rest.starts_with("[]") {
                        out.push(own(end + 1..end + 3));
                    } else if !rest.starts_with('(')
                        && (!rest.starts_with('[') || rest.starts_with("[^"))
                        && !is_box(line, i, words)
                        && !words.is_empty()
                    {
                        out.push(own(end + 1..end + 1));
                    }
                }
                // What is in it is looked at too: a picture in a link, a footnote.
                i += 1;
            }
            (b']', Some(b'(')) => match closing(b, i + 2, (b'(', b')')) {
                Some(end) => i = end + 1,
                None => i += 2,
            },
            (b']', Some(b'[')) if b.get(i + 2) != Some(&b'^') => match line[i + 2..].find(']') {
                Some(len) => {
                    let words = &line[i + 2..i + 2 + len];
                    if !words.trim().is_empty() {
                        out.push(Mark {
                            label: label(Sort::Link, words),
                            at: base + i,
                            spot: Spot::Here(base + i + 2..base + i + 2 + len),
                        });
                    }
                    i += len + 3;
                }
                None => i += 2,
            },
            _ => i += 1,
        }
    }
}

fn labels_of(body: &str) -> Labels {
    let mut found = Labels::default();
    let page = Page::parse(body);
    for raw in &page.raws {
        if matches!(
            raw.kind,
            RawKind::Code | RawKind::Math | RawKind::Html | RawKind::Embed | RawKind::Divider
        ) {
            continue;
        }
        let text = &body[raw.start..raw.end];
        let lines = split_lines(text);
        let foot = raw.kind == RawKind::Paragraph && is_footnote_definition(lines[0].text);
        if foot {
            let words = words_at(lines[0].text, raw.start, Sort::Foot);
            found.definitions.push(Definition {
                label: label(Sort::Foot, &body[words.clone()]),
                words,
                whole: raw.start..past_line_end(body, raw.end),
            });
        }
        // Link definitions stand in a row at the start of a paragraph; a title may be on a line of its own.
        let mut defining = raw.kind == RawKind::Paragraph && !foot;
        let mut fence = None;
        for (n, line) in lines.iter().enumerate() {
            let (from, to) = (raw.start + line.start, raw.start + line.end);
            if defining && is_link_definition(line.text) {
                let words = words_at(line.text, from, Sort::Link);
                found.definitions.push(Definition {
                    label: label(Sort::Link, &body[words.clone()]),
                    words,
                    whole: from..past_line_end(body, to),
                });
                continue;
            }
            if defining && n > 0 && trim_indent(line.text).starts_with(['"', '\'', '(']) {
                if let Some(last) = found.definitions.last_mut() {
                    last.whole.end = past_line_end(body, to);
                }
                continue;
            }
            defining = false;
            // Code in a list, a quote or a footnote, however deep it stands.
            let inner = line.text.trim_start_matches([' ', '\t', '>']);
            let (after, marker) = fence_after(fence, inner);
            fence = after;
            if marker || fence.is_some() {
                continue;
            }
            // The label a footnote's definition starts with is no mark.
            let skip = match (foot && n == 0, line.text.find(']')) {
                (true, Some(end)) => end + 1,
                _ => 0,
            };
            marks_in(&line.text[skip..], from + skip, &mut found.marks);
        }
    }
    found
}
