//! Writing new places into text that names files by path, and only where it
//! names them: in a page the target of a wiki link, an embed or a link, and a
//! value of its header; on a board, in a deck and in a page's comments a field
//! that holds a path, and the links in a field that holds text. A web address,
//! code and plain words only look like a path of the vault, and stay.

use std::collections::HashMap;
use std::ops::Range;

use crate::assets::refs::{destination, has_scheme};
use crate::cite::scan::code_spans;
use crate::extract::fence_after;
use crate::frontmatter::split;
use crate::import::link_path;
use crate::note_name::note_stem;

/// Where the files that a text may name are now.
#[derive(Default)]
pub(crate) struct Places {
    /// A folder's path before and now, each ending in `/`.
    folder: Option<(String, String)>,
    /// A file's path before and now.
    files: HashMap<String, String>,
    /// A file's bare name before and now, where `[[name]]` says which file is
    /// meant.
    names: HashMap<String, String>,
}

/// A stretch of a text and what to write there.
type Edit = (Range<usize>, String);

impl Places {
    pub(crate) fn new<'a>(
        project: Option<(&str, &str)>,
        files: impl Iterator<Item = &'a (String, String)>,
    ) -> Places {
        let folder =
            project.map(|(old, new)| (format!("projects/{old}/"), format!("projects/{new}/")));
        let mut out = Places {
            folder,
            files: HashMap::new(),
            names: HashMap::new(),
        };
        for (old, new) in files {
            out.files.insert(old.clone(), new.clone());
            // `[[path]]` names a note without its ending.
            if let (Some(old), Some(new)) = (note_stem(old), note_stem(new)) {
                out.files.insert(old.to_owned(), new.to_owned());
            }
        }
        out
    }

    /// The same, with `[[name]]` following too, where a bare file name can only
    /// mean one file: each name, and what to write for it. Of two files with
    /// one name the first counts.
    pub(crate) fn with_names<'a>(
        mut self,
        names: impl Iterator<Item = (&'a str, &'a str)>,
    ) -> Places {
        for (old, new) in names {
            self.names
                .entry(old.to_owned())
                .or_insert_with(|| new.to_owned());
        }
        self
    }

    pub(crate) fn is_empty(&self) -> bool {
        self.folder.is_none() && self.files.is_empty()
    }

    /// `path` where it is now, written plainly or with percent codes as it was.
    fn now(&self, path: &str) -> Option<String> {
        if let Some(new) = self.files.get(path) {
            return Some(new.clone());
        }
        if path.contains('%') {
            let plain = crate::import::percent_decode(path);
            if let Some(new) = self.files.get(&plain) {
                return Some(link_path(new));
            }
        }
        let (old, new) = self.folder.as_ref()?;
        path.strip_prefix(old.as_str())
            .map(|rest| format!("{new}{rest}"))
            .or_else(|| {
                let rest = path.strip_prefix(link_path(old).as_str())?;
                Some(format!("{}{rest}", link_path(new)))
            })
    }

    /// What a link writes when its target is a file of the vault: `../` before
    /// its path, a part of it after a `#` or a `?`, `kasten:board/` for a
    /// place in the app.
    fn target(&self, written: &str) -> Option<String> {
        let mut path = written;
        if let Some(place) = written.strip_prefix("kasten:") {
            path = place.split_once('/')?.1;
        } else if has_scheme(written) || written.starts_with("//") {
            return None;
        }
        while let Some(rest) = ["../", "./", "/"].iter().find_map(|p| path.strip_prefix(p)) {
            path = rest;
        }
        let lead = &written[..written.len() - path.len()];
        let part = path.find(['#', '?']).unwrap_or(path.len());
        let now = self
            .now(path)
            .or_else(|| Some(format!("{}{}", self.now(&path[..part])?, &path[part..])))?;
        Some(format!("{lead}{now}"))
    }

    /// The edit for a target written at `at` of `text`.
    fn at(&self, text: &str, at: Range<usize>) -> Option<Edit> {
        let new = self.target(&text[at.clone()])?;
        (new != text[at.clone()]).then_some((at, new))
    }

    /// The new text of the page `text`; None when it names nothing that moved.
    pub(crate) fn in_page(&self, text: &str) -> Option<String> {
        let parts = split(text);
        let mut edits = Vec::new();
        for (start, line) in lines(parts.prefix, 0) {
            self.in_header(line, start, &mut edits);
        }
        self.in_body(parts.body, text.len() - parts.body.len(), &mut edits);
        written(text, edits)
    }

    /// One line of a page's header: a value that is a path, a list of them, or
    /// a wiki link.
    fn in_header(&self, line: &str, start: usize, edits: &mut Vec<Edit>) {
        let mut at = line.len() - line.trim_start().len();
        while line[at..].starts_with("- ") {
            at += 2;
        }
        if let Some((key, _)) = line[at..].split_once(": ")
            && !key.contains(['"', '\'', '[', '/'])
        {
            at += key.len() + 2;
        }
        let value = line[at..].trim_end();
        let listed = value
            .strip_prefix('[')
            .filter(|rest| !rest.starts_with('['))
            .and_then(|rest| rest.strip_suffix(']'));
        for item in listed.map_or(vec![value], |list| list.split(',').collect()) {
            let item = item.trim();
            let bare = ['"', '\'']
                .iter()
                .find_map(|q| item.strip_prefix(*q)?.strip_suffix(*q))
                .unwrap_or(item);
            let from = offset(line, bare);
            if bare.contains("[[") {
                self.wiki(line, start, &[], edits);
            } else if let Some((at, new)) = self.at(line, from..from + bare.len()) {
                edits.push((at.start + start..at.end + start, new));
            }
        }
    }

    /// The links of Markdown, outside code, that starts at `base`.
    fn in_body(&self, body: &str, base: usize, edits: &mut Vec<Edit>) {
        let mut fence = None;
        for (start, line) in lines(body, base) {
            let (after, marker) = fence_after(fence, line);
            fence = after;
            if marker || fence.is_some() {
                continue;
            }
            let code = code_spans(line);
            self.wiki(line, start, &code, edits);
            self.links(line, start, &code, edits);
        }
    }

    /// The `[[targets]]` of a line, embeds too.
    fn wiki(&self, line: &str, start: usize, code: &[Range<usize>], edits: &mut Vec<Edit>) {
        for (open, _) in line.match_indices("[[") {
            let inner = open + 2;
            let Some(len) = line[inner..].find("]]") else {
                return;
            };
            if in_code(code, open) || line[..open].ends_with('\\') {
                continue;
            }
            let text = &line[inner..inner + len];
            // In a table the bar before the alias is written `\|`.
            let end = text.find(['|', '#']).unwrap_or(len);
            let target = text[..end].trim_end_matches('\\').trim();
            let at = offset(line, target);
            let named = || Some((at..at + target.len(), self.names.get(target)?.clone()));
            if let Some((at, new)) = self.at(line, at..at + target.len()).or_else(named) {
                edits.push((at.start + start..at.end + start, new));
            }
        }
    }

    /// The targets of `[text](target)`, of `[label]: target` and of the tags
    /// in a line.
    fn links(&self, line: &str, start: usize, code: &[Range<usize>], edits: &mut Vec<Edit>) {
        for target in link_targets(line, code) {
            let from = offset(line, target);
            if let Some((at, new)) = self.at(line, from..from + target.len()) {
                edits.push((at.start + start..at.end + start, new));
            }
        }
    }

    /// The new text of the JSON file `text` (a board, a deck, comments); None
    /// when it names nothing that moved. Every other byte stays.
    pub(crate) fn in_json(&self, text: &str) -> Option<String> {
        let mut edits = Vec::new();
        let mut key = String::new();
        for at in strings(text) {
            let Ok(value) = serde_json::from_str::<String>(&text[at.clone()]) else {
                continue;
            };
            if text[at.end..].trim_start().starts_with(':') {
                key = value;
                continue;
            }
            let new = match Field::named(&key) {
                Field::Code => None,
                Field::Words => self.in_words(&value),
                Field::Other => self.target(&value).or_else(|| self.in_words(&value)),
            };
            if let Some(new) = new.filter(|new| *new != value)
                && let Ok(new) = serde_json::to_string(&new)
            {
                edits.push((at, new));
            }
        }
        written(text, edits)
    }

    fn in_words(&self, text: &str) -> Option<String> {
        let mut edits = Vec::new();
        self.in_body(text, 0, &mut edits);
        written(text, edits)
    }
}

/// What a field of a JSON file holds.
enum Field {
    /// Markdown or plain words: only the links in it name files.
    Words,
    /// Code its author wrote and runs.
    Code,
    /// A path, perhaps.
    Other,
}

impl Field {
    fn named(key: &str) -> Field {
        match key {
            "text" | "label" | "title" | "name" | "alt" | "caption" | "notes" | "note" | "body"
            | "quote" | "comment" | "description" | "markdown" => Field::Words,
            "code" | "script" | "html" | "css" => Field::Code,
            _ => Field::Other,
        }
    }
}

/// Where the strings of a JSON text are, with their quotes.
fn strings(text: &str) -> Vec<Range<usize>> {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'"' {
            i += 1;
            continue;
        }
        let start = i;
        i += 1;
        while i < bytes.len() && bytes[i] != b'"' {
            i += if bytes[i] == b'\\' { 2 } else { 1 };
        }
        i += 1;
        if i <= bytes.len() {
            out.push(start..i);
        }
    }
    out
}

/// The lines of `text` without their ends, each with where it starts, counted
/// from `base`.
fn lines(text: &str, base: usize) -> impl Iterator<Item = (usize, &str)> {
    text.split_inclusive('\n').scan(base, |next, raw| {
        let start = *next;
        *next += raw.len();
        Some((start, raw.trim_end_matches(['\n', '\r'])))
    })
}

/// The targets of `[text](target)`, of `[label]: target` and of the tags in a
/// line, code left out: each a piece of `line`.
pub(crate) fn link_targets<'a>(line: &'a str, code: &[Range<usize>]) -> Vec<&'a str> {
    let mut found: Vec<&str> = line
        .match_indices("](")
        .filter(|(at, _)| !in_code(code, *at))
        .filter_map(|(at, _)| destination(&line[at + 2..]))
        .collect();
    let label = line.trim_start().strip_prefix('[');
    found.extend(label.and_then(|rest| {
        let target = rest.split_once("]:")?.1.trim_start();
        let target = target.strip_prefix('<').unwrap_or(target);
        target.split([' ', '\t', '>']).next()
    }));
    for name in [" src=", " href=", " poster="] {
        found.extend(
            line.match_indices(name)
                .filter(|(at, _)| !in_code(code, *at) && line[..*at].contains('<'))
                .filter_map(|(at, _)| {
                    let value = &line[at + name.len()..];
                    let quote = value.chars().next().filter(|q| matches!(q, '"' | '\''))?;
                    value[1..].split_once(quote).map(|(target, _)| target)
                }),
        );
    }
    found
}

fn in_code(code: &[Range<usize>], at: usize) -> bool {
    code.iter().any(|span| span.contains(&at))
}

/// Where `part`, a piece of `line`, starts in it.
fn offset(line: &str, part: &str) -> usize {
    part.as_ptr() as usize - line.as_ptr() as usize
}

/// `text` with `edits` made; None without any.
fn written(text: &str, mut edits: Vec<Edit>) -> Option<String> {
    edits.sort_by_key(|(at, _)| at.start);
    let mut out = String::with_capacity(text.len() + 64);
    let mut copied = 0;
    for (at, new) in edits {
        // One target can be found in two ways.
        if at.start < copied {
            continue;
        }
        out.push_str(&text[copied..at.start]);
        out.push_str(&new);
        copied = at.end;
    }
    (copied > 0).then(|| {
        out.push_str(&text[copied..]);
        out
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn trip() -> Places {
        Places::new(Some(("trip", "trip-2")), [].iter())
    }

    fn plan() -> Places {
        let files = [(
            "projects/trip/pages/my plan.md".to_owned(),
            "projects/trip-2/pages/my plan.md".to_owned(),
        )];
        Places::new(None, files.iter())
    }

    #[test]
    fn a_page_follows_in_its_links_and_nowhere_else() {
        let page = "---\ntitle: projects and projects/trip/ here\ncover: projects/trip/a.png\nprops:\n  files: [projects/trip/b.pdf, \"projects/trip/c.pdf\"]\n  see:\n    - \"[[projects/trip/pages/plan|Plan]]\"\n    - https://x.org/projects/trip/d\n---\n[[projects/trip/pages/plan#Day 1|Plan]] ![[projects/trip/boards/map.canvas]] ![](../../../projects/trip/x.png \"A\") [b](kasten:board/projects/trip/boards/map.canvas?node=1)\n| [[projects/trip/pages/plan\\|Plan]] | <img src=\"../projects/trip/y.png\" width=\"2\"> |\n[1]: projects/trip/files/z.pdf\nhttps://example.com/projects/trip/x and [w](https://example.com/projects/trip/x), projects/trip/words, `[[projects/trip/code]]` [[projects/trip-3/a]] [[myprojects/trip/a]]\n```\n[[projects/trip/code]]\n```\n";
        let now = trip().in_page(page).unwrap();
        let mut expected = page.to_owned();
        for link in [
            "cover: projects/trip/",
            "[projects/trip/b",
            "\"projects/trip/c",
            "\"[[projects/trip/",
            "[[projects/trip/pages/plan#",
            "![[projects/trip/",
            "../../../projects/trip/",
            "kasten:board/projects/trip/",
            "| [[projects/trip/",
            "\"../projects/trip/y",
            "[1]: projects/trip/",
        ] {
            assert!(expected.contains(link), "{link}");
            expected = expected.replacen(link, &link.replace("/trip/", "/trip-2/"), 1);
        }
        assert_eq!(now, expected);
        assert_eq!(trip().in_page("projects/trip/x"), None);
    }

    #[test]
    fn a_file_is_known_by_its_whole_path_with_and_without_its_ending() {
        assert_eq!(
            plan().in_page("[[projects/trip/pages/my plan#a]] [b](../projects/trip/pages/my%20plan.md) [[projects/trip/pages/my plan b]]\n"),
            Some("[[projects/trip-2/pages/my plan#a]] [b](../projects/trip-2/pages/my%20plan.md) [[projects/trip/pages/my plan b]]\n".to_owned())
        );
    }

    #[test]
    fn a_bare_name_follows_only_where_it_says_which_file_is_meant() {
        let files = [("assets/fig.png".to_owned(), "assets/fig-2.png".to_owned())];
        let page = "![[fig.png|300]] [[fig.png#x]] [[fig.png.old]] `![[fig.png]]` fig.png ![a](../../assets/fig.png) assets/fig.png [b](https://x.org/assets/fig.png)\n";
        assert_eq!(
            Places::new(None, files.iter()).in_page(page),
            Some(page.replace("../../assets/fig.png", "../../assets/fig-2.png"))
        );
        assert_eq!(
            Places::new(None, files.iter())
                .with_names([("fig.png", "fig-2.png")].into_iter())
                .in_page(page)
                .unwrap(),
            "![[fig-2.png|300]] [[fig-2.png#x]] [[fig.png.old]] `![[fig.png]]` fig.png ![a](../../assets/fig-2.png) assets/fig.png [b](https://x.org/assets/fig.png)\n"
        );
    }

    #[test]
    fn a_board_or_a_deck_follows_in_its_paths_and_the_links_of_its_text() {
        let board = "{\"nodes\": [\n  {\"type\":\"file\", \"file\": \"projects/trip/a.md\"},\n  {\"type\":\"text\", \"text\":\"projects/trip/a is\\n[[projects/trip/a]] \\u00e9\"},\n  {\"type\":\"link\", \"url\":\"https://x.org/projects/trip/a\"},\n  {\"images\": [\"projects/trip/b.png\"], \"code\": \"load('[[projects/trip/a]]')\", \"text\": \"projects/trip/words \\u00e9\"}\n]}\n";
        let now = trip().in_json(board).unwrap();
        assert_eq!(
            now,
            board
                .replace("\"projects/trip/a.md", "\"projects/trip-2/a.md")
                .replace(
                    "\\n[[projects/trip/a]] \\u00e9",
                    "\\n[[projects/trip-2/a]] é"
                )
                .replace("\"projects/trip/b", "\"projects/trip-2/b")
        );
        assert_eq!(trip().in_json("{\"a\": \"\\\\\", \"b"), None);
    }
}
