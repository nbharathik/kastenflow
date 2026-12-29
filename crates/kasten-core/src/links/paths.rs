//! Links by path, `[Rome](../Trips/rome.md)`: after a rename or a move each
//! goes on leading where it led. Only the address changes, in the way it was
//! written (`%20`, `<…>`, from the vault's folder, by name alone); the words,
//! the `#heading`, code and links of the web stay as they are.

use std::collections::HashMap;
use std::ops::Range;

use crate::assets::refs::has_scheme;
use crate::import::{code_spans, lines, link_path, percent_decode};
use crate::note_name::{is_note, note_stem};

/// How an address stands in the text, which says what must be escaped in it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Written {
    /// `](address)` and `]: address`.
    Bare,
    /// `](<address>)`: spaces stand as they are.
    Angle,
    /// `href="address"` and `src="address"`.
    Html,
}

/// The addresses in `body` outside code, each with how it is written.
pub(crate) fn addresses(body: &str) -> Vec<(Range<usize>, Written)> {
    let mut out = Vec::new();
    let mut offset = 0;
    let mut indented = Indented::default();
    for (line, code) in lines(body) {
        let start = offset;
        offset += line.len();
        if indented.is_code(line) || code || !line.contains(['(', ':', '=']) {
            continue;
        }
        let spans = code_spans(line);
        let mut found = in_line(line);
        found.retain(|(range, _)| {
            !range.is_empty() && !spans.iter().any(|&(a, b)| range.start < b && a < range.end)
        });
        found.sort_by_key(|(range, _)| range.start);
        out.extend(
            found
                .into_iter()
                .map(|(range, how)| (start + range.start..start + range.end, how)),
        );
    }
    out
}

/// Code by its indent alone: four spaces after an empty line, outside a list.
#[derive(Default)]
struct Indented {
    in_text: bool,
    in_list: bool,
}

impl Indented {
    fn is_code(&mut self, line: &str) -> bool {
        let text = line.trim();
        if text.is_empty() {
            self.in_text = false;
            return false;
        }
        let deep = line.starts_with('\t') || line.starts_with("    ");
        if deep && !self.in_text && !self.in_list {
            return true;
        }
        let digits = text.bytes().take_while(u8::is_ascii_digit).count();
        let rest = &text[digits..];
        let listed = if digits == 0 {
            rest.starts_with(['-', '*', '+'])
        } else {
            rest.starts_with(['.', ')'])
        };
        if listed {
            self.in_list = true;
        } else if !line.starts_with([' ', '\t']) && !self.in_text {
            self.in_list = false;
        }
        self.in_text = true;
        false
    }
}

fn in_line(line: &str) -> Vec<(Range<usize>, Written)> {
    let mut out = Vec::new();
    for (at, _) in line.match_indices("](") {
        if !escaped(line, at)
            && let Some((range, how, rest)) = address(line, at + 2)
            && rest.starts_with([')', '"', '\'', '('])
        {
            out.push((range, how));
        }
    }
    // `[name]: address "title"`; `[^1]:` is a footnote, whose text is words.
    let from = line.len() - line.trim_start_matches(['>', ' ']).len();
    if line[from..].starts_with('[')
        && !line[from..].starts_with("[^")
        && let Some(close) = line[from..].find(']').map(|at| from + at)
        && line[close..].starts_with("]:")
        && let Some((range, how, rest)) = address(line, close + 2)
        && (rest.is_empty() || rest.starts_with(['"', '\'', '(']))
    {
        out.push((range, how));
    }
    for name in ["href=", "src="] {
        for (at, _) in line.match_indices(name) {
            let tag = line[..at].rfind('<');
            if !line[..at].ends_with([' ', '\t']) || tag.is_none_or(|t| line[t..at].contains('>')) {
                continue;
            }
            let start = at + name.len();
            if let Some(quote) = line[start..].chars().next().filter(|c| "\"'".contains(*c))
                && let Some(len) = line[start + 1..].find(quote)
            {
                out.push((start + 1..start + 1 + len, Written::Html));
            }
        }
    }
    out
}

/// Whether a backslash takes the character at `at` as it is.
fn escaped(line: &str, at: usize) -> bool {
    let before = &line[..at];
    (before.len() - before.trim_end_matches('\\').len()) % 2 == 1
}

/// The address that begins at `from`, and what follows it on the line.
fn address(line: &str, from: usize) -> Option<(Range<usize>, Written, &str)> {
    let start = line.len() - line[from..].trim_start().len();
    if line[start..].starts_with('<') {
        let end = start + 1 + line[start + 1..].find('>')?;
        return Some((start + 1..end, Written::Angle, line[end + 1..].trim()));
    }
    let mut depth = 0usize;
    let mut taken = false;
    let len = line[start..]
        .char_indices()
        .find_map(|(i, c)| {
            if std::mem::take(&mut taken) {
                return None;
            }
            match c {
                '\\' => taken = true,
                '(' => depth += 1,
                ')' if depth == 0 => return Some(i),
                ')' => depth -= 1,
                c if c.is_whitespace() => return Some(i),
                _ => {}
            }
            None
        })
        .unwrap_or(line.len() - start);
    Some((
        start..start + len,
        Written::Bare,
        line[start + len..].trim(),
    ))
}

/// A part of an address as the name it stands for.
fn plain(part: &str) -> String {
    let mut out = String::with_capacity(part.len());
    let mut chars = part.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' && chars.peek().is_some_and(char::is_ascii_punctuation) {
            continue;
        }
        out.push(c);
    }
    percent_decode(&out)
}

/// The path that `path` leads to from the page at `from`; None outside the vault.
fn lead(from: &str, path: &str) -> Option<String> {
    let mut parts: Vec<String> = match path.starts_with('/') {
        true => Vec::new(),
        false => from.split('/').map(str::to_owned).collect(),
    };
    parts.pop();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            name => parts.push(plain(name)),
        }
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

/// Which way an address names its file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Way {
    /// From the page's own folder.
    Near,
    /// From the vault's folder, with a `/` before it.
    Root,
    /// From the vault's folder without one, as Obsidian can write it.
    Whole,
    /// The file's name alone, as Obsidian can write it where one file has it.
    Name,
}

/// The files there are on one side of an op.
pub(crate) struct Files<'a> {
    /// The vault's notes by path in lowercase.
    notes: HashMap<String, &'a str>,
    /// Those with a file name, in lowercase.
    named: HashMap<String, Vec<&'a str>>,
    /// Whether another file or folder is at a path.
    other: &'a dyn Fn(&str) -> bool,
}

impl<'a> Files<'a> {
    pub(crate) fn new(
        notes: impl IntoIterator<Item = &'a str>,
        other: &'a dyn Fn(&str) -> bool,
    ) -> Files<'a> {
        let mut files = Files {
            notes: HashMap::new(),
            named: HashMap::new(),
            other,
        };
        for path in notes {
            files.notes.insert(path.to_lowercase(), path);
            files
                .named
                .entry(name_of(path).to_lowercase())
                .or_default()
                .push(path);
        }
        files
    }

    /// The note at `path`, whose ending a link may leave out.
    fn note(&self, path: &str) -> Option<&'a str> {
        let key = path.to_lowercase();
        let found = self.notes.get(&key);
        found
            .or_else(|| self.notes.get(&format!("{key}.md")))
            .copied()
    }

    /// What `path`, in a link on the page at `from`, leads to.
    fn find(&self, from: &str, path: &str) -> Option<(String, Way)> {
        let near = lead(from, path)?;
        let way = if path.starts_with('/') {
            Way::Root
        } else {
            Way::Near
        };
        if let Some(note) = self.note(&near) {
            return Some((note.to_owned(), way));
        }
        if (self.other)(&near) {
            return Some((near, way));
        }
        if path.starts_with(['/', '.']) {
            return None;
        }
        let whole = lead("", path)?;
        if let Some(note) = self.note(&whole) {
            return Some((note.to_owned(), Way::Whole));
        }
        match self.named.get(&whole.to_lowercase()).map(Vec::as_slice) {
            Some([only]) => Some(((*only).to_owned(), Way::Name)),
            _ => None,
        }
    }
}

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// `to` seen from the folder of the page at `from`.
fn relative(from: &str, to: &str) -> String {
    let mut folder: Vec<&str> = from.split('/').collect();
    folder.pop();
    let parts: Vec<&str> = to.split('/').collect();
    let most = parts.len() - 1;
    let same = folder
        .iter()
        .zip(&parts[..most])
        .take_while(|(a, b)| a == b)
        .count();
    let mut out = "../".repeat(folder.len() - same);
    out.push_str(&parts[same..].join("/"));
    out
}

/// `address` in its path and the `?…` or `#…` after it; None for one of the
/// web and for a place on the page itself.
fn split_address(address: &str) -> Option<(&str, &str)> {
    let cut = address.find(['?', '#']).unwrap_or(address.len());
    let (path, rest) = address.split_at(cut);
    (!path.trim().is_empty() && !has_scheme(path) && !path.starts_with("//"))
        .then_some((path, rest))
}

/// `to` in the way the address `was` was written: a folder both name keeps
/// its own escapes, so that a change of one name shows as that alone.
fn spelled(to: &str, was: &str, how: Written) -> String {
    let own: HashMap<String, &str> = was.split('/').map(|part| (plain(part), part)).collect();
    let part = |name: &str| match own.get(name) {
        Some(written) => (*written).to_owned(),
        None if how == Written::Angle && !was.contains("%20") => name
            .chars()
            .map(|c| match c {
                '<' | '>' | '%' | '#' | '?' | '\\' => format!("%{:02X}", c as u32),
                c => c.to_string(),
            })
            .collect(),
        None if how == Written::Html => link_path(name).replace('\'', "%27").replace('&', "%26"),
        None => link_path(name),
    };
    to.split('/').map(part).collect::<Vec<_>>().join("/")
}

/// Both sides of an op, and where the notes it moved went.
pub(crate) struct Follow<'a> {
    pub before: &'a Files<'a>,
    pub after: &'a Files<'a>,
    pub moved: &'a HashMap<String, String>,
}

impl Follow<'_> {
    /// `body`, of the page that was at `was` and is at `now`, with each
    /// address that led to a file and would lead elsewhere leading there
    /// again. One that led nowhere stays. None when nothing changed.
    pub(crate) fn body(&self, body: &str, was: &str, now: &str) -> Option<String> {
        let mut out = String::new();
        let mut last = 0;
        for (range, how) in addresses(body) {
            if range.start < last {
                continue;
            }
            if let Some(address) = self.address(&body[range.clone()], how, was, now) {
                out.push_str(&body[last..range.start]);
                out.push_str(&address);
                last = range.end;
            }
        }
        (last > 0).then(|| out + &body[last..])
    }

    fn address(&self, address: &str, how: Written, was: &str, now: &str) -> Option<String> {
        let (path, rest) = split_address(address)?;
        let (led, way) = self.before.find(was, path)?;
        let to = self.moved.get(&led).map_or(led.as_str(), String::as_str);
        // One written from its page's folder is not left to be found by its
        // name, which few programs do.
        let there = |path: &str| {
            self.after
                .find(now, path)
                .is_some_and(|(at, by)| at == to && (by == way || by == Way::Near))
        };
        if there(path) {
            return None;
        }
        // A link that left the ending out does so still.
        let named = is_note(to) && !is_note(&plain(path));
        let end = if named { note_stem(to)? } else { to };
        let near = || {
            let text = spelled(&relative(now, end), path, how);
            let dotted = path.starts_with("./") && !text.starts_with("../");
            // `a:b.md` would read as an address of the web.
            if dotted || has_scheme(&text) {
                format!("./{text}")
            } else {
                text
            }
        };
        let text = match way {
            Way::Near => near(),
            Way::Root => format!("/{}", spelled(end, path, how)),
            Way::Whole => spelled(end, path, how),
            Way::Name => spelled(name_of(end), path, how),
        };
        let mut text = if there(&text) { text } else { near() };
        if path.ends_with('/') {
            text.push('/');
        }
        text.push_str(rest);
        (text != address).then_some(text)
    }
}

/// Whether an address in `body`, on the page at `from`, may lead to one of
/// `paths`: said without knowing what other files there are.
pub(crate) fn may_lead(body: &str, from: &str, paths: &[&str]) -> bool {
    let is = |found: &str, path: &str| {
        let (found, path) = (found.to_lowercase(), path.to_lowercase());
        found == path || (!is_note(&found) && note_stem(&path) == Some(found.as_str()))
    };
    addresses(body).into_iter().any(|(range, _)| {
        let Some((path, _)) = split_address(&body[range]) else {
            return false;
        };
        let (near, whole) = (lead(from, path), lead("", path));
        paths.iter().any(|to| {
            near.as_deref().is_some_and(|near| is(near, to))
                || whole.as_deref().is_some_and(|whole| {
                    is(whole, to) || (!path.contains('/') && is(whole, name_of(to)))
                })
        })
    })
}

/// The longest run of plain letters and digits in a file's name: however a
/// link to it is escaped, that stands in it as it is.
pub(crate) fn mark_of(path: &str) -> String {
    let name = name_of(path);
    note_stem(name)
        .unwrap_or(name)
        .split(|c: char| !c.is_ascii_alphanumeric())
        .max_by_key(|run| run.len())
        .unwrap_or_default()
        .to_ascii_lowercase()
}
