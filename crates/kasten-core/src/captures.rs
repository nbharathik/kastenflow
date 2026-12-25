//! Captures sent from the web viewer: files in `inbox/web/` with
//! `capture: web` (docs/vault-format.md). One without a day is a note of the
//! inbox like any other. One with `journal: <day>` is a line for that day's
//! page: what it adds there, and how the same block is found again. Taking
//! them in is `Kasten::take_in_captures` (engine/captures.rs).

use crate::dates::is_real_day;
use crate::frontmatter::{Front, join, read_map, split};
use crate::ops::eol_of;
use crate::sections::{append_at_end, list_item};

/// Where the viewer puts them, each a file of its own.
pub(crate) const FOLDER: &str = "inbox/web";

/// The commit trailer that names the captures a commit put into the journal,
/// by id, so that none is put in twice.
pub const TRAILER: &str = "Kasten-Captures";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Capture {
    pub id: String,
    pub path: String,
    /// The day of the journal it is meant for; none for a note.
    pub day: Option<String>,
    /// When it was written, as the file says it.
    pub created: String,
    /// What was written, with `\n` line ends and no blank lines around it.
    pub text: String,
}

/// An id that can stand in a trailer, where a space ends it.
fn plain_id(id: &str) -> bool {
    id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Whether `path` is a note directly in the folder of captures.
fn in_folder(path: &str) -> bool {
    path.strip_prefix(FOLDER)
        .and_then(|rest| rest.strip_prefix('/'))
        .is_some_and(|name| {
            !name.contains('/') && !name.starts_with('.') && crate::note_name::is_note(name)
        })
}

/// The capture that the file at `path` is, if it is one. In any other note
/// `capture` and `journal` are the person's own words.
pub(crate) fn read(path: &str, text: &str) -> Option<Capture> {
    if !in_folder(path) {
        return None;
    }
    let parts = split(text);
    let keys = read_map(parts.prefix).ok()?;
    let word = |key: &str| keys.get(key).and_then(|v| v.as_str()).map(str::trim);
    if word("capture") != Some("web") {
        return None;
    }
    let front = Front::read(parts.prefix);
    Some(Capture {
        id: Front::text(&front.id).filter(|id| plain_id(id))?,
        path: path.to_owned(),
        day: word("journal")
            .filter(|day| is_real_day(day))
            .map(str::to_owned),
        created: Front::text(&front.created).unwrap_or_default(),
        text: written(parts.body),
    })
}

/// `text` with `\n` line ends, without the blank lines around it. The spaces
/// a first line starts with stay: they can mean something.
fn written(text: &str) -> String {
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    let mut rest = text.trim_end();
    while let Some((first, after)) = rest.split_once('\n') {
        if !first.trim().is_empty() {
            break;
        }
        rest = after;
    }
    rest.to_owned()
}

/// The day's page with `text` at its end, spaced as every append is: after a
/// blank line, or as the next item of a list. It takes the page's line ends.
pub(crate) fn added(day_page_text: &str, text: &str) -> String {
    let text = written(text);
    if text.is_empty() {
        return day_page_text.to_owned();
    }
    let eol = eol_of(day_page_text);
    let page = split(day_page_text);
    let body = append_at_end(page.body, &text.replace('\n', eol), eol);
    join(page.prefix, &body, eol)
}

/// The day's page without the last block that `added` made of `text`; none
/// when no such block is there. Only whole lines that stand where an append
/// puts them count, so the same words inside a paragraph stay.
pub(crate) fn without(day_page_text: &str, text: &str) -> Option<String> {
    let text = written(text);
    if text.is_empty() {
        return None;
    }
    let block: Vec<&str> = text.split('\n').collect();
    let page = split(day_page_text);
    let lines: Vec<&str> = page.body.split_inclusive('\n').collect();
    let bare = |at: usize| lines[at].trim_end_matches(['\n', '\r']);
    let blank = |at: usize| bare(at).trim().is_empty();
    let from = (0..=lines.len().checked_sub(block.len())?)
        .rev()
        .find(|&at| {
            let end = at + block.len();
            (at..end).map(bare).eq(block.iter().copied())
                && (at == 0 || blank(at - 1) || (list_item(bare(at - 1)) && list_item(block[0])))
                && (end == lines.len()
                    || blank(end)
                    || (list_item(bare(end - 1)) && list_item(bare(end))))
        })?;
    let end = from + block.len();
    // The blank line the block came with goes along: the one before it, or
    // below a block that opens the page the one after it. Before the next
    // item of its own list it is that item's now.
    let ends_there = end == lines.len() || blank(end);
    let (before, after) = match from {
        0 if end < lines.len() && blank(end) => (0, end + 1),
        1.. if blank(from - 1) && ends_there => (from - 1, end),
        _ => (from, end),
    };
    Some(format!(
        "{}{}{}",
        page.prefix,
        lines[..before].concat(),
        lines[after..].concat()
    ))
}

#[cfg(test)]
#[path = "captures_tests.rs"]
mod tests;
