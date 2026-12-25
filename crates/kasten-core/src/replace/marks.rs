//! The marks of Markdown in a line: what makes it a list item, a heading, a
//! quote or a row of a table, what makes words bold, and the dollars of a
//! formula. The window shows none of them as text, so a find passes over
//! them: replacing every `-` must not take the lists of a page apart.

use std::ops::Range;

/// Where the text of a line starts: after its indent, quote marks, list
/// marker with its box, heading signs or callout type.
pub(super) fn text_start(line: &str) -> usize {
    let b = line.as_bytes();
    let blank = |mut i: usize| {
        while matches!(b.get(i), Some(b' ' | b'\t')) {
            i += 1;
        }
        i
    };
    let mut at = blank(0);
    let mut quoted = false;
    loop {
        let rest = &line[at..];
        if rest.starts_with('>') {
            quoted = true;
            at = blank(at + 1);
        } else if let Some(len) = list_marker(rest) {
            at = blank(at + len);
            let boxed = b.get(at) == Some(&b'[')
                && matches!(b.get(at + 1), Some(b' ' | b'x' | b'X'))
                && b.get(at + 2) == Some(&b']')
                && matches!(b.get(at + 3), None | Some(b' ' | b'\t'));
            if boxed {
                return blank(at + 3);
            }
        } else {
            break;
        }
    }
    let rest = &line[at..];
    if quoted && rest.starts_with("[!") {
        if let Some(end) = rest.find(']') {
            let folds = matches!(b.get(at + end + 1), Some(b'+' | b'-'));
            return blank(at + end + 1 + usize::from(folds));
        }
    }
    heading_marker(rest).map_or(at, |len| blank(at + len))
}

/// Nothing or a blank after a marker.
fn ends_marker(rest: &str) -> bool {
    rest.is_empty() || rest.starts_with([' ', '\t'])
}

/// How long the `#` signs are, when `text` starts as a heading.
fn heading_marker(text: &str) -> Option<usize> {
    let signs = text.bytes().take_while(|c| *c == b'#').count();
    ((1..=6).contains(&signs) && ends_marker(&text[signs..])).then_some(signs)
}

/// How long the `-` or `12.` is, when `text` starts as a list item.
fn list_marker(text: &str) -> Option<usize> {
    let digits = text.bytes().take_while(u8::is_ascii_digit).count();
    let len = match text.as_bytes().get(digits)? {
        b'-' | b'+' | b'*' if digits == 0 => 1,
        b'.' | b')' if (1..=9).contains(&digits) => digits + 1,
        _ => return None,
    };
    ends_marker(&text[len..]).then_some(len)
}

/// A rule, the line under a heading, or the row of dashes of a table.
pub(super) fn is_ruled(text: &str) -> bool {
    let text = text.trim();
    let only = |set: &[char]| text.chars().all(|c| c.is_whitespace() || set.contains(&c));
    let count = |c: char| text.chars().filter(|x| *x == c).count();
    !text.is_empty()
        && ((text.contains('-') && only(&['-', '|', ':']))
            || (only(&['=']) && !text.contains(' '))
            || ['*', '_'].iter().any(|&c| only(&[c]) && count(c) >= 3))
}

/// Whether the text of a line is a row of a table with its outer pipes.
pub(super) fn is_row(text: &str) -> bool {
    text.starts_with('|')
}

/// Where in `text` a backslash keeps it from starting a list, a heading, a
/// rule, a quote or a code block; None when it starts none.
pub(super) fn block_at(text: &str) -> Option<usize> {
    let start = text.len() - text.trim_start().len();
    let text = &text[start..];
    let fenced = text.starts_with("```") || text.starts_with("~~~");
    if let Some(len) = list_marker(text) {
        return Some(start + len - 1);
    }
    let blocks = fenced
        || text.starts_with('>')
        || heading_marker(text).is_some()
        || (is_ruled(text) && !is_row(text) && !text.starts_with(':'));
    blocks.then_some(start)
}

/// A run of one mark, as bytes of the line, and what it may do.
struct Run {
    mark: u8,
    range: Range<usize>,
    opens: bool,
    closes: bool,
}

/// The marks of bold, italic, struck and highlighted words in `line` from
/// `from` on, where a run that opens has one that closes after it.
pub(super) fn emphasis(line: &str, from: usize) -> Vec<Range<usize>> {
    let b = line.as_bytes();
    let mut runs: Vec<Run> = Vec::new();
    let mut i = from;
    while i < b.len() {
        let mark = b[i];
        if mark == b'\\' {
            i += 2;
            continue;
        }
        if !matches!(mark, b'*' | b'_' | b'~' | b'=') {
            i += 1;
            continue;
        }
        let len = b[i..].iter().take_while(|c| **c == mark).count();
        let range = i..i + len;
        i += len;
        let fits = match mark {
            b'~' => len <= 2,
            b'=' => len == 2,
            _ => true,
        };
        if !fits {
            continue;
        }
        let before = line[..range.start].chars().next_back();
        let after = line[range.end..].chars().next();
        let inside = |c: Option<char>| mark == b'_' && c.is_some_and(char::is_alphanumeric);
        runs.push(Run {
            mark,
            opens: after.is_some_and(|c| !c.is_whitespace()) && !inside(before),
            closes: before.is_some_and(|c| !c.is_whitespace()) && !inside(after),
            range,
        });
    }
    let mut paired = vec![false; runs.len()];
    // The runs still open, each with how many of its marks are left.
    let mut open: Vec<(usize, usize)> = Vec::new();
    for (at, run) in runs.iter().enumerate() {
        let mut left = run.range.len();
        while run.closes
            && left > 0
            && let Some(i) = open.iter().rposition(|(o, _)| runs[*o].mark == run.mark)
        {
            let used = left.min(open[i].1);
            paired[open[i].0] = true;
            paired[at] = true;
            left -= used;
            open[i].1 -= used;
            open.truncate(if open[i].1 == 0 { i } else { i + 1 });
        }
        if run.opens && left > 0 {
            open.push((at, left));
        }
    }
    runs.into_iter()
        .zip(paired)
        .filter_map(|(run, paired)| paired.then_some(run.range))
        .collect()
}

/// The formulas in a line, each whole and what is between its dollars, by the
/// window's rule: no blank inside the dollars, no digit after them.
pub(super) fn formulas(line: &str) -> Vec<(Range<usize>, Range<usize>)> {
    let b = line.as_bytes();
    let next_dollar = |mut i: usize| {
        while i < b.len() && b[i] != b'$' {
            i += if b[i] == b'\\' { 2 } else { 1 };
        }
        (i < b.len()).then_some(i)
    };
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(open) = next_dollar(from) {
        let fence = if b.get(open + 1) == Some(&b'$') { 2 } else { 1 };
        let start = open + fence;
        let close = if fence == 2 {
            line.get(start..)
                .and_then(|rest| rest.find("$$"))
                .map(|p| start + p)
        } else {
            next_dollar(start)
        };
        let Some(close) = close else {
            from = start;
            continue;
        };
        let inner = &line[start..close];
        let end = close + fence;
        let valid = !inner.trim().is_empty()
            && (fence == 2
                || (inner.trim().len() == inner.len()
                    && !b.get(end).is_some_and(u8::is_ascii_digit)));
        if valid {
            out.push((open..end, start..close));
            from = end;
        } else {
            from = start;
        }
    }
    out
}

/// Backslashes that make the mark after them plain, a backslash that breaks
/// the line, names of characters such as `&nbsp;`, and footnote marks.
pub(super) fn written_marks(line: &str) -> Vec<Range<usize>> {
    let b = line.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'\\' => {
                if b.get(i + 1).is_none_or(u8::is_ascii_punctuation) {
                    out.push(i..i + 1);
                }
                i += 2;
            }
            b'&' => {
                let name = b[i + 1..]
                    .iter()
                    .take_while(|c| c.is_ascii_alphanumeric() || **c == b'#')
                    .count();
                if name > 1 && b.get(i + 1 + name) == Some(&b';') {
                    out.push(i..i + name + 2);
                    i += name + 1;
                }
                i += 1;
            }
            b'[' if b.get(i + 1) == Some(&b'^') => {
                if let Some(end) = line[i..].find(']') {
                    out.push(i..i + end + 1);
                }
                i += 2;
            }
            _ => i += 1,
        }
    }
    out
}

/// The pipes between the cells of a row.
pub(super) fn pipes(line: &str) -> Vec<Range<usize>> {
    let b = line.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'\\' => i += 1,
            b'|' => out.push(i..i + 1),
            _ => {}
        }
        i += 1;
    }
    out
}
