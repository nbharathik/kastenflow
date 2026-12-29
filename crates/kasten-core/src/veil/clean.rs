//! What an AI is given, without the names of what is hidden from it. The
//! files and the index have left hidden pages out already (`scope`); this is
//! for the links, paths, ids and titles that visible pages, history and lists
//! hold of them, and a second fence for a tool that found another way in.

use serde_json::{Map, Value, json};

use super::{TOLD, Veil, is_day};

/// Keys that say which page or file an object is about. An object about
/// something hidden is left out of its list.
const ABOUT: [&str; 7] = [
    "path", "original", "trashed", "deck", "board", "page", "document",
];

/// Keys whose text was taken from a page and lost its link brackets, or was
/// written by the engine around a title.
const LOOSE: [&str; 12] = [
    "excerpt",
    "snippet",
    "context",
    "summary",
    "message",
    "text",
    "title",
    "label",
    "description",
    "diff",
    "reason",
    "glimpse",
];

/// The first word of a text, in lower case.
pub(super) fn first_word(text: &str) -> Option<String> {
    let start = text.find(char::is_alphanumeric)?;
    let word: String = text[start..]
        .chars()
        .take_while(|c| c.is_alphanumeric())
        .collect();
    Some(word.to_lowercase())
}

/// Where a path or an address in running text ends.
fn ends_token(c: char) -> bool {
    c.is_whitespace()
        || matches!(
            c,
            '"' | '\''
                | '<'
                | '>'
                | '('
                | ')'
                | '['
                | ']'
                | '{'
                | '}'
                | '|'
                | ','
                | ';'
                | '`'
                | '“'
                | '”'
                | '='
        )
}

/// `text` with `%20` and its like read, for a link's address.
fn plain(text: &str) -> String {
    if !text.contains('%') {
        return text.to_owned();
    }
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let read = (bytes[at] == b'%')
            .then(|| std::str::from_utf8(bytes.get(at + 1..at + 3)?).ok())
            .flatten()
            .and_then(|hex| u8::from_str_radix(hex, 16).ok());
        match read {
            Some(byte) => {
                out.push(byte);
                at += 3;
            }
            None => {
                out.push(bytes[at]);
                at += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

impl Veil {
    pub(super) fn stand_in(&self, text: &str) -> String {
        self.names
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .stand_in(text)
    }

    /// Whether the whole of `text` names something hidden: its path, its id or its file name.
    pub fn names_hidden(&self, text: &str) -> bool {
        let text = text.trim();
        if text.is_empty() || text.len() > 1024 || text.contains('\n') {
            return false;
        }
        self.hides_id(text)
            || self.files.contains(&text.to_lowercase())
            || (text.contains('/') || crate::note_name::is_note(text)) && self.hides(text)
    }

    /// Whether a link's target goes to something hidden.
    fn target_hidden(&self, target: &str) -> bool {
        let target = target.trim();
        self.names_hidden(target)
            || self.hides_title(target)
            || self
                .files
                .contains(&format!("{}.md", target.to_lowercase()))
    }

    /// A path in running text: as it stands, relative to a page, or with folders before it.
    fn token_hidden(&self, token: &str) -> bool {
        let token = plain(token);
        let token = token.split(['#', '?']).next().unwrap_or_default();
        if self.hides_id(token) {
            return true;
        }
        if !token.contains(['/', '.']) {
            return false;
        }
        let mut rest = token.trim_start_matches("../").trim_start_matches("./");
        loop {
            if !rest.is_empty() && (self.names_hidden(rest) || self.ids.contains(rest)) {
                return true;
            }
            match rest.split_once('/') {
                Some((_, after)) => rest = after,
                None => return false,
            }
        }
    }

    /// `text` without the names of what is hidden: links, paths and ids, and
    /// titles of more than one word. With `loose`, titles of one word too.
    pub fn clean_text(&self, text: &str, loose: bool) -> String {
        if self.is_empty() || text.is_empty() {
            return text.to_owned();
        }
        let out = self.clean_cuts(text, false);
        let out = self.clean_links(&out);
        let out = self.clean_tokens(&out);
        self.clean_titles(&out, loose)
    }

    fn clean_links(&self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(at) = rest.find("[[") {
            let (before, inner) = (&rest[..at + 2], &rest[at + 2..]);
            out.push_str(before);
            let end = inner.find(['\n', '[']).unwrap_or(inner.len());
            match inner[..end].find("]]") {
                Some(close) => {
                    let link = &inner[..close];
                    let target = link.split(['|', '#']).next().unwrap_or(link);
                    let target = target.trim_end_matches('\\');
                    if self.target_hidden(target) {
                        out.push_str(&self.stand_in(link));
                    } else {
                        out.push_str(link);
                    }
                    rest = &inner[close..];
                }
                None => rest = inner,
            }
        }
        out.push_str(rest);
        out
    }

    fn clean_tokens(&self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while !rest.is_empty() {
            let start = rest.find(|c| !ends_token(c)).unwrap_or(rest.len());
            out.push_str(&rest[..start]);
            rest = &rest[start..];
            let end = rest.find(ends_token).unwrap_or(rest.len());
            let word = &rest[..end];
            let token = word.trim_end_matches(['.', ':', '!', '?']);
            if token.len() > 2 && self.token_hidden(token) {
                out.push_str(&self.stand_in(token));
                out.push_str(&word[token.len()..]);
            } else {
                out.push_str(word);
            }
            rest = &rest[end..];
        }
        out
    }

    fn clean_titles(&self, text: &str, loose: bool) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        let mut before = None;
        while !rest.is_empty() {
            let start = rest.find(char::is_alphanumeric).unwrap_or(rest.len());
            out.push_str(&rest[..start]);
            before = rest[..start].chars().next_back().or(before);
            rest = &rest[start..];
            let end = rest
                .find(|c: char| !c.is_alphanumeric())
                .unwrap_or(rest.len());
            if let Some(length) = self.title_at(rest, end, before, loose) {
                out.push_str(&self.stand_in(&rest[..length]));
                rest = &rest[length..];
            } else {
                out.push_str(&rest[..end]);
                rest = &rest[end..];
            }
        }
        out
    }

    /// How much of `text`, whose first word is `word` bytes long, is a hidden title.
    fn title_at(
        &self,
        text: &str,
        word: usize,
        before: Option<char>,
        loose: bool,
    ) -> Option<usize> {
        let titles = self.titles.get(&text[..word].to_lowercase())?;
        titles.iter().find_map(|title| {
            // What comes before the title's first letter (an emoji, a bracket) stays in the text.
            let title = &title[title.find(char::is_alphanumeric)?..];
            let length = same_start(text, title)?;
            let after = text[length..].chars().next();
            if after.is_some_and(char::is_alphanumeric) && title.ends_with(char::is_alphanumeric) {
                return None;
            }
            let quoted =
                matches!(before, Some('“' | '"' | '‘')) && matches!(after, Some('”' | '"' | '’'));
            let many = title.trim().contains([' ', '-']);
            (loose || many || quoted).then_some(length)
        })
    }

    /// A tool's answer without what is hidden.
    pub fn clean(&self, value: Value) -> Value {
        if self.is_empty() {
            return value;
        }
        self.cleaned("", value)
            .unwrap_or_else(|| json!({ "hidden": true, "note": TOLD }))
    }

    /// `value`, held under `key`; `None` when all of it is about something hidden.
    fn cleaned(&self, key: &str, value: Value) -> Option<Value> {
        match value {
            Value::Object(map) => {
                let about = |k: &str| {
                    map.get(k)
                        .and_then(Value::as_str)
                        .is_some_and(|text| self.names_hidden(text))
                };
                if ABOUT.iter().any(|k| about(k)) {
                    return None;
                }
                let mut out = Map::new();
                for (k, v) in map {
                    if self.names_hidden(&k) {
                        continue;
                    }
                    // What is about a hidden page leaves its place, not the object it stood in.
                    let v = self
                        .cleaned(&k, v)
                        .unwrap_or_else(|| json!({ "hidden": true }));
                    out.insert(k, v);
                }
                Some(Value::Object(out))
            }
            Value::Array(items) => Some(Value::Array(
                items
                    .into_iter()
                    .filter(|item| !item.as_str().is_some_and(|text| self.names_hidden(text)))
                    .filter_map(|item| self.cleaned(key, item))
                    .collect(),
            )),
            Value::String(text) => {
                if self.names_hidden(&text)
                    || key == "title" && !is_day(&text) && self.hides_title(&text)
                    || key == "project" && self.hides_project(&text)
                {
                    return Some(Value::String(self.stand_in(&text)));
                }
                // These end where they had to, with no sign of it.
                let text = match key {
                    "excerpt" | "snippet" | "context" => self.clean_cuts(&text, true),
                    _ => text,
                };
                Some(Value::String(self.clean_text(&text, LOOSE.contains(&key))))
            }
            other => Some(other),
        }
    }

    /// `restore` in every text of `value`. Code an agent runs keeps its
    /// stand-ins: it could spell out what they stand for.
    pub fn restore_in(&self, value: Value) -> crate::error::Result<Value> {
        if self.is_empty() {
            return Ok(value);
        }
        Ok(match value {
            Value::String(text) => Value::String(self.restore(&text)?),
            Value::Array(items) => Value::Array(
                items
                    .into_iter()
                    .map(|item| self.restore_in(item))
                    .collect::<crate::error::Result<_>>()?,
            ),
            Value::Object(map) => Value::Object(
                map.into_iter()
                    .map(|(key, value)| {
                        let value = match key.as_str() {
                            "script" | "code" => value,
                            _ => self.restore_in(value)?,
                        };
                        Ok((key, value))
                    })
                    .collect::<crate::error::Result<_>>()?,
            ),
            other => other,
        })
    }

    /// `text` as a person wrote it: the stand-ins turned back into the names.
    pub fn restore(&self, text: &str) -> crate::error::Result<String> {
        self.names
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .restore(text)
    }
}

/// The length in `text` of `lower` (in lower case), when `text` starts with it in any case.
fn same_start(text: &str, lower: &str) -> Option<usize> {
    let mut wanted = lower.chars();
    let mut length = 0;
    let mut next = wanted.next();
    for c in text.chars() {
        if next.is_none() {
            break;
        }
        for small in c.to_lowercase() {
            if next != Some(small) {
                return None;
            }
            next = wanted.next();
        }
        length += c.len_utf8();
    }
    next.is_none().then_some(length)
}
