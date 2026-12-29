//! Links and tags in imported Markdown, found outside code: `[[wiki]]` and
//! `![[embed]]` links, `[text](target)` and `![alt](target)` links, and
//! Obsidian's inline `#tags`. Rewriting changes only the links it is asked
//! to; every other byte stays as it was.

use std::cell::Cell;
use std::collections::HashSet;

use super::prose::{code_spans, lines};

/// A link as written.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Link {
    /// `[[target#heading|alias]]`; `![[…]]` when `embed`. Inside a table
    /// the alias follows `\|` (`escaped_pipe`).
    Wiki {
        embed: bool,
        target: String,
        heading: Option<String>,
        alias: Option<String>,
        escaped_pipe: bool,
    },
    /// `[text](destination "title")`; `![…](…)` when `image`. The title is
    /// kept with its quotes.
    Markdown {
        image: bool,
        text: String,
        destination: String,
        title: Option<String>,
    },
}

/// Replaces links outside code with what `change` returns for them.
pub(crate) fn rewrite_links(body: &str, mut change: impl FnMut(&Link) -> Option<String>) -> String {
    let mut out = String::with_capacity(body.len());
    for (line, code) in lines(body) {
        if code {
            out.push_str(line);
        } else {
            out.push_str(&rewrite_line(line, &mut change));
        }
    }
    out
}

fn rewrite_line(line: &str, change: &mut impl FnMut(&Link) -> Option<String>) -> String {
    let signs = Signs::new(line);
    let bytes = line.as_bytes();
    let mut out = String::new();
    let (mut i, mut copied) = (0, 0);
    while i < bytes.len() {
        if let Ok(at) = signs.code.binary_search_by_key(&i, |&(start, _)| start) {
            i = signs.code[at].1;
            continue;
        }
        let starts = bytes[i] == b'[' || (bytes[i] == b'!' && bytes.get(i + 1) == Some(&b'['));
        let found = if starts && (i == 0 || bytes[i - 1] != b'\\') {
            parse_link(line, i, &signs)
        } else {
            None
        };
        let Some((end, link)) = found else {
            i += 1;
            continue;
        };
        match change(&link) {
            Some(new) => {
                out.push_str(&line[copied..i]);
                out.push_str(&new);
                copied = end;
                i = end;
            }
            // Links inside the text are looked at too.
            None if matches!(link, Link::Markdown { .. }) => {
                i += if bytes[i] == b'!' { 2 } else { 1 };
            }
            None => i = end,
        }
    }
    out.push_str(&line[copied..]);
    out
}

/// Whether `at` is in one of the spans, which stand in order.
fn in_code(code: &[(usize, usize)], at: usize) -> bool {
    let before = code.partition_point(|&(start, _)| start <= at);
    before > 0 && at < code[before - 1].1
}

/// Where the signs of links stand in a line, found once: a line may be
/// megabytes long, and every `[` in it may begin a link.
struct Signs {
    code: Vec<(usize, usize)>,
    /// Each `[` with the `]` that closes it, in order.
    pairs: Vec<(usize, usize)>,
    /// Where `[[` and `]]` stand, those that overlap as well.
    opens: Vec<usize>,
    closes: Vec<usize>,
    /// How far may still be looked for targets that turn out to be none, so a
    /// line made of them is given up on in time.
    left: Cell<usize>,
}

impl Signs {
    fn new(line: &str) -> Signs {
        let bytes = line.as_bytes();
        let (mut pairs, mut waiting) = (Vec::new(), Vec::new());
        let mut i = 0;
        while i < bytes.len() {
            match bytes[i] {
                b'\\' => i += 1,
                b'[' => waiting.push(i),
                b']' => pairs.extend(waiting.pop().map(|open| (open, i))),
                _ => {}
            }
            i += 1;
        }
        pairs.sort_unstable();
        let doubled = |sign: &[u8; 2]| {
            let two = bytes.windows(2).enumerate();
            two.filter(|(_, w)| w == sign).map(|(at, _)| at).collect()
        };
        Signs {
            code: code_spans(line),
            pairs,
            opens: doubled(b"[["),
            closes: doubled(b"]]"),
            left: Cell::new(16 * line.len() + 16 * REACH),
        }
    }

    /// The `]` that closes the `[` at `open`.
    fn close_of(&self, open: usize) -> Option<usize> {
        let at = self.pairs.binary_search_by_key(&open, |&(start, _)| start);
        at.ok().map(|at| self.pairs[at].1)
    }
}

/// The first of `places`, which stand in order, at `from` or after it.
fn next_of(places: &[usize], from: usize) -> Option<usize> {
    places.get(places.partition_point(|&at| at < from)).copied()
}

/// How far a link's text, its target and its title reach, in bytes. What is
/// longer is left as it is written.
const REACH: usize = 4096;

/// Where `line` ends for what begins at `from`.
fn reach(line: &str, from: usize) -> usize {
    line.floor_char_boundary(from.saturating_add(REACH))
}

/// The link starting at `i` (`[` or `!`), and where it ends.
fn parse_link(line: &str, i: usize, signs: &Signs) -> Option<(usize, Link)> {
    let bytes = line.as_bytes();
    let bang = bytes[i] == b'!';
    let open = i + usize::from(bang);
    if line[open..].starts_with("[[") {
        let inner_start = open + 2;
        let close = next_of(&signs.closes, inner_start)?;
        let another = next_of(&signs.opens, inner_start).is_some_and(|at| at + 2 <= close);
        let inner = &line[inner_start..close];
        if inner.is_empty() || another || in_code(&signs.code, close) {
            return None;
        }
        let (target, alias, escaped_pipe) = match inner.find('|') {
            Some(p) if p > 0 && inner.as_bytes()[p - 1] == b'\\' => {
                (&inner[..p - 1], Some(&inner[p + 1..]), true)
            }
            Some(p) => (&inner[..p], Some(&inner[p + 1..]), false),
            None => (inner, None, false),
        };
        let (target, heading) = match target.find('#') {
            Some(h) => (&target[..h], Some(&target[h + 1..])),
            None => (target, None),
        };
        let link = Link::Wiki {
            embed: bang,
            target: target.to_owned(),
            heading: heading.map(str::to_owned),
            alias: alias.map(str::to_owned),
            escaped_pipe,
        };
        return Some((close + 2, link));
    }
    // `[text]`, brackets inside balanced.
    let close = signs.close_of(open)?;
    if bytes.get(close + 1) != Some(&b'(') || close - open > REACH || signs.left.get() == 0 {
        return None;
    }
    let mut k = close + 2;
    let Some((destination, title)) = target(line, &mut k) else {
        let looked = signs.left.get().saturating_sub(k - close);
        signs.left.set(looked);
        return None;
    };
    let link = Link::Markdown {
        image: bang,
        text: line[open + 1..close].to_owned(),
        destination,
        title,
    };
    Some((k + 1, link))
}

/// Where a link leads and its title, read from `at`, just after the `(`. `at` is then at the `)`, or where it was
/// clear that this is no link.
fn target(line: &str, at: &mut usize) -> Option<(String, Option<String>)> {
    let bytes = line.as_bytes();
    let mut k = *at;
    while matches!(bytes.get(k), Some(b' ' | b'\t')) {
        k += 1;
    }
    let destination;
    let bytes = &bytes[..reach(line, k)];
    if bytes.get(k) == Some(&b'<') {
        let end = line[k + 1..bytes.len()].find('>');
        let Some(end) = end else {
            *at = bytes.len();
            return None;
        };
        let end = k + 1 + end;
        destination = &line[k + 1..end];
        k = end + 1;
    } else {
        let start = k;
        let mut parens = 0usize;
        while let Some(&b) = bytes.get(k) {
            match b {
                b' ' | b'\t' | b'\n' | b'\r' => break,
                b'(' => parens += 1,
                b')' if parens == 0 => break,
                b')' => parens -= 1,
                b'\\' => k += 1,
                _ => {}
            }
            k += 1;
        }
        *at = k.min(line.len());
        if k >= bytes.len() && bytes.len() < line.len() {
            return None;
        }
        destination = &line[start..k.min(line.len())];
    }
    while matches!(bytes.get(k), Some(b' ' | b'\t')) {
        k += 1;
    }
    let mut title = None;
    let bytes = &line.as_bytes()[..reach(line, k)];
    if let Some(&q @ (b'"' | b'\'' | b'(')) = bytes.get(k) {
        let end_quote = if q == b'(' { b')' } else { q };
        let Some(end) = bytes[k + 1..].iter().position(|&b| b == end_quote) else {
            *at = bytes.len();
            return None;
        };
        let end = k + 1 + end;
        title = Some(line[k..=end].to_owned());
        k = end + 1;
        while matches!(bytes.get(k), Some(b' ' | b'\t')) {
            k += 1;
        }
    }
    if bytes.get(k) != Some(&b')') {
        return None;
    }
    *at = k;
    Some((destination.to_owned(), title))
}

/// `[[title#heading|alias]]` as Kasten writes links.
pub(crate) fn wiki_link(
    embed: bool,
    title: &str,
    heading: Option<&str>,
    alias: Option<&str>,
    escaped_pipe: bool,
) -> String {
    let mut out = String::from(if embed { "![[" } else { "[[" });
    out.push_str(title);
    if let Some(heading) = heading.filter(|h| !h.is_empty()) {
        out.push('#');
        out.push_str(heading);
    }
    if let Some(alias) = alias {
        out.push_str(if escaped_pipe { "\\|" } else { "|" });
        out.push_str(alias);
    }
    out.push_str("]]");
    out
}

fn is_tag_char(c: char) -> bool {
    c.is_alphanumeric() || matches!(c, '_' | '-' | '/')
}

/// Obsidian's inline tags outside code, each once (the first spelling):
/// `#tag` or `#nested/tag` after a space or at a line's start, not `#123`.
pub(crate) fn inline_tags(body: &str) -> Vec<String> {
    let mut tags: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    for (line, code) in lines(body) {
        if code {
            continue;
        }
        let spans = code_spans(line);
        let mut previous: Option<char> = None;
        for (at, c) in line.char_indices() {
            let after_space = previous.is_none_or(char::is_whitespace);
            previous = Some(c);
            if c != '#' || !after_space || in_code(&spans, at) {
                continue;
            }
            let tag: String = line[at + 1..]
                .chars()
                .take_while(|&c| is_tag_char(c))
                .collect();
            let tag = tag.trim_end_matches('/');
            if tag.is_empty() || tag.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            if seen.insert(tag.to_lowercase()) {
                tags.push(tag.to_owned());
            }
        }
    }
    tags
}

/// A vault path as a Markdown link's target: characters a link or a URL
/// reads specially (spaces, `#`, `%`, brackets…) percent-encoded, letters in
/// any script kept as they are.
pub(crate) fn link_path(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for c in path.chars() {
        if c.is_ascii_alphanumeric() || !c.is_ascii() || "/-._~!$&'*+,;=:@".contains(c) {
            out.push(c);
        } else {
            out.push_str(&format!("%{:02X}", c as u32));
        }
    }
    out
}

/// The vault path `to` as a link from the note at `from`.
pub(crate) fn relative(from: &str, to: &str) -> String {
    format!(
        "{}{}",
        "../".repeat(from.matches('/').count()),
        link_path(to)
    )
}

/// `%XX` escapes read as UTF-8; a `%` that starts no escape stays.
pub(crate) fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = |b: u8| (b as char).to_digit(16);
        if bytes[i] == b'%'
            && let (Some(h), Some(l)) = (
                bytes.get(i + 1).and_then(|&b| hex(b)),
                bytes.get(i + 2).and_then(|&b| hex(b)),
            )
        {
            out.push((h * 16 + l) as u8);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The body without a first `# heading` that only repeats the title, as
/// Notion and many Markdown notes begin; Kasten shows the title above.
pub(crate) fn without_title(body: &str, title: &str) -> String {
    let start = body.len() - body.trim_start_matches(['\n', '\r']).len();
    let rest = &body[start..];
    let (first, after) = rest.split_once('\n').unwrap_or((rest, ""));
    let Some(heading) = first.trim_end_matches('\r').strip_prefix("# ") else {
        return body.to_owned();
    };
    let heading = heading.trim().trim_end_matches('#').trim();
    if heading.to_lowercase() != title.trim().to_lowercase() {
        return body.to_owned();
    }
    after.trim_start_matches(['\n', '\r']).to_owned()
}

#[cfg(test)]
#[path = "markdown_tests.rs"]
mod tests;
