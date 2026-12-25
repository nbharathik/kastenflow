//! Text that names a PDF whose file got another name: links in a page's
//! words, `kasten:pdf/` links anywhere, and paths in frontmatter. The PDF
//! stays in its folder, so only the file's name in each changes; how the rest
//! was written, escaped or quoted stays.

use std::ops::Range;

use crate::extract::fence_after;
use crate::frontmatter::yaml_flow_scalar;
use crate::import::percent_decode;

const KASTEN: &str = "kasten:pdf/";

/// A PDF's old path and its new one, both in one folder.
pub(crate) struct Moved<'a> {
    old: &'a str,
    new: &'a str,
    /// Whether no other PDF of the vault has the old file name, so that the
    /// name alone, as `[[paper.pdf]]` gives it, means this one.
    unique: bool,
}

fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// The vault path that `path`, a link on the page at `from`, leads to.
fn target(from: &str, path: &str) -> Option<String> {
    if let Some(inside) = path.strip_prefix(KASTEN) {
        return Some(percent_decode(inside));
    }
    let mut parts: Vec<String> = if path.starts_with('/') {
        Vec::new()
    } else {
        let folder = from.rsplit_once('/').map_or("", |(folder, _)| folder);
        folder
            .split('/')
            .filter(|p| !p.is_empty())
            .map(str::to_owned)
            .collect()
    };
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            name => parts.push(percent_decode(name)),
        }
    }
    Some(parts.join("/"))
}

/// `line` with the words in `code spans` blanked out, byte for byte, so a
/// place in it is the same place in the line.
fn without_code(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(start) = rest.find('`') {
        let Some(end) = rest[start + 1..].find('`').map(|end| start + 1 + end) else {
            break;
        };
        out.push_str(&rest[..start]);
        out.push_str(&" ".repeat(end + 1 - start));
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    out
}

/// Where the destination after a link's `(` or a definition's `]:` stands.
fn destination(line: &str, start: usize) -> Range<usize> {
    let rest = &line[start..];
    let start = start + rest.len() - rest.trim_start().len();
    let rest = &line[start..];
    if let Some(inner) = rest.strip_prefix('<') {
        let len = inner.find('>').unwrap_or(inner.len());
        return start + 1..start + 1 + len;
    }
    let mut depth = 0usize;
    let len = rest
        .char_indices()
        .find_map(|(i, c)| match c {
            '(' => {
                depth += 1;
                None
            }
            ')' if depth == 0 => Some(i),
            ')' => {
                depth -= 1;
                None
            }
            c if c.is_whitespace() => Some(i),
            _ => None,
        })
        .unwrap_or(rest.len());
    start..start + len
}

/// The places in `line` that may hold a link's destination, and whether it
/// is one of the wiki kind. They need not be links: only one that leads to the
/// PDF is changed.
fn places(line: &str) -> Vec<(Range<usize>, bool)> {
    let mut out = Vec::new();
    for (at, _) in line.match_indices("](") {
        out.push((destination(line, at + 2), false));
    }
    if line.trim_start().starts_with('[')
        && let Some(at) = line.find("]:")
    {
        out.push((destination(line, at + 2), false));
    }
    for (at, _) in line.match_indices("[[") {
        let start = at + 2;
        if line[..at].ends_with('\\') {
            continue;
        }
        if let Some(len) = line[start..].find("]]") {
            let inner = &line[start..start + len];
            let len = inner.find('|').unwrap_or(len);
            let len = inner[..len].trim_end_matches('\\').len();
            out.push((start..start + len, true));
        }
    }
    for quote in ["=\"", "='"] {
        for (at, _) in line.match_indices(quote) {
            let start = at + 2;
            if let Some(len) = line[start..].find(&quote[1..]) {
                out.push((start..start + len, false));
            }
        }
    }
    out.extend(kasten_places(line).map(|range| (range, false)));
    out.sort_by_key(|(range, _)| (range.start, range.end));
    out
}

/// Where `kasten:pdf/` links stand in any text. A bracket that was opened in
/// the link is part of it: a file name may have a pair, which stays unescaped.
fn kasten_places(text: &str) -> impl Iterator<Item = Range<usize>> + '_ {
    text.match_indices(KASTEN).map(|(at, _)| {
        let mut open = 0usize;
        let ends = |c: char| match c {
            '(' => {
                open += 1;
                false
            }
            ')' if open > 0 => {
                open -= 1;
                false
            }
            c => c.is_whitespace() || matches!(c, ')' | '>' | '"' | '\'' | ']' | '\\'),
        };
        at..at + text[at..].find(ends).unwrap_or(text.len() - at)
    })
}

/// Whether a scalar may stand against `c`: nothing of a longer path or name.
fn edge(c: Option<char>) -> bool {
    c.is_none_or(|c| {
        c.is_whitespace() || matches!(c, '"' | '\'' | ',' | '[' | ']' | '{' | '}' | '#')
    })
}

impl<'a> Moved<'a> {
    pub(crate) fn new(old: &'a str, new: &'a str, unique: bool) -> Moved<'a> {
        Moved { old, new, unique }
    }

    /// A destination with the PDF's new name, when it leads to the PDF.
    fn followed(&self, from: &str, dest: &str, wiki: bool) -> Option<String> {
        let cut = dest.find(['?', '#']).unwrap_or(dest.len());
        let path = &dest[..cut];
        let name_at = path.rfind('/').map_or(0, |at| at + 1);
        let leads = if wiki {
            path.trim().trim_start_matches('/') == self.old
                || (self.unique && path.trim() == file_name(self.old))
        } else {
            target(from, path).as_deref() == Some(self.old)
        };
        leads.then(|| {
            format!(
                "{}{}{}",
                &path[..name_at],
                file_name(self.new),
                &dest[cut..]
            )
        })
    }

    /// `line` of the page at `from` with its links following the PDF.
    fn line(&self, from: &str, line: &str) -> Option<String> {
        let seen = without_code(line);
        let mut out = String::new();
        let mut last = 0;
        for (range, wiki) in places(&seen) {
            // A place may be found twice (a `kasten:` link in brackets).
            if range.start < last {
                continue;
            }
            if let Some(dest) = self.followed(from, &line[range.clone()], wiki) {
                out.push_str(&line[last..range.start]);
                out.push_str(&dest);
                last = range.end;
            }
        }
        (last > 0).then(|| out + &line[last..])
    }

    /// The words of the page at `from` with their links following the PDF,
    /// but for those shown as code; None when nothing changes.
    pub(crate) fn body(&self, from: &str, text: &str) -> Option<String> {
        let mut fence = None;
        let mut changed = false;
        let mut out = String::with_capacity(text.len() + 32);
        for raw in text.split_inclusive('\n') {
            let (after, marker) = fence_after(fence, raw.trim_end_matches(['\n', '\r']));
            fence = after;
            let line = if marker || fence.is_some() || !raw.contains(['[', '=', ':']) {
                None
            } else {
                self.line(from, raw)
            };
            changed |= line.is_some();
            out.push_str(line.as_deref().unwrap_or(raw));
        }
        changed.then_some(out)
    }

    /// A page's frontmatter with the paths and links in it following the PDF:
    /// a highlight card's `source: {file: …}`, the `highlights_of` of a page of
    /// notes, a property that names the PDF. A title is only a title.
    pub(crate) fn front(&self, from: &str, prefix: &str) -> Option<String> {
        let inner = |path: &str| {
            let scalar = yaml_flow_scalar(path);
            match scalar.strip_prefix('"').and_then(|s| s.strip_suffix('"')) {
                Some(inside) => inside.to_owned(),
                None => scalar,
            }
        };
        let (old, new) = (inner(self.old), inner(self.new));
        let mut changed = false;
        let mut out = String::with_capacity(prefix.len() + 32);
        for raw in prefix.split_inclusive('\n') {
            if raw.starts_with("title:") {
                out.push_str(raw);
                continue;
            }
            let linked = self.line(from, raw);
            changed |= linked.is_some();
            let line = linked.as_deref().unwrap_or(raw);
            let mut last = 0;
            for (at, _) in line.match_indices(old.as_str()) {
                let end = at + old.len();
                if edge(line[..at].chars().next_back()) && edge(line[end..].chars().next()) {
                    out.push_str(&line[last..at]);
                    out.push_str(&new);
                    last = end;
                    changed = true;
                }
            }
            out.push_str(&line[last..]);
        }
        changed.then_some(out)
    }

    /// Any text with its `kasten:pdf/` links following the PDF: a deck's.
    pub(crate) fn kasten_links(&self, text: &str) -> Option<String> {
        let mut out = String::new();
        let mut last = 0;
        for range in kasten_places(text) {
            if let Some(dest) = self.followed("", &text[range.clone()], false) {
                out.push_str(&text[last..range.start]);
                out.push_str(&dest);
                last = range.end;
            }
        }
        (last > 0).then(|| out + &text[last..])
    }

    /// A reference's `file` field that names the PDF, with its new path; the
    /// field may hold several files, or Zotero's `Name:path:type`. A bare file
    /// name counts when no other PDF has it.
    pub(crate) fn bib_file(&self, value: &str) -> Option<String> {
        let names = |piece: &str| {
            let path = piece.trim().replace('\\', "/");
            path == self.old || (self.unique && path.eq_ignore_ascii_case(file_name(self.old)))
        };
        let follow = |piece: &str| {
            let core = piece.trim();
            piece.replacen(core, self.new, 1)
        };
        let mut changed = false;
        let pieces: Vec<String> = value
            .split(';')
            .map(|piece| {
                if names(piece) {
                    changed = true;
                    return follow(piece);
                }
                let mut parts: Vec<String> = piece.split(':').map(str::to_owned).collect();
                // Zotero's name comes first and may be the file's too; the path
                // is what a reader opens, so the last that fits is it.
                if let Some(at) = parts.iter().rposition(|part| names(part)) {
                    changed = true;
                    parts[at] = follow(&parts[at]);
                }
                parts.join(":")
            })
            .collect();
        changed.then(|| pieces.join(";"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const OLD: &str = "sources/My paper (v2) #3.pdf";
    const NEW: &str = "sources/better-name.pdf";

    #[test]
    fn links_follow_however_they_are_written() {
        let moved = Moved::new(OLD, NEW, true);
        for (was, now) in [
            (
                "[p. 3](../sources/My%20paper%20%28v2%29%20%233.pdf#page=3&highlight=A) and",
                "[p. 3](../sources/better-name.pdf#page=3&highlight=A) and",
            ),
            (
                "[p](<../sources/My paper (v2) %233.pdf#page=3> \"t\")",
                "[p](<../sources/better-name.pdf#page=3> \"t\")",
            ),
            (
                "see <kasten:pdf/sources/My%20paper%20(v2)%20%233.pdf?page=3>",
                "see <kasten:pdf/sources/better-name.pdf?page=3>",
            ),
            (
                "(kasten:pdf/sources/My%20paper%20(v2)%20%233.pdf) and",
                "(kasten:pdf/sources/better-name.pdf) and",
            ),
            (
                "[x]: ../sources/My%20paper%20%28v2%29%20%233.pdf",
                "[x]: ../sources/better-name.pdf",
            ),
        ] {
            assert_eq!(moved.body("inbox/a.md", was).as_deref(), Some(now));
        }
    }

    #[test]
    fn wiki_links_and_a_stray_backtick() {
        let moved = Moved::new("sources/x.pdf", "sources/y.pdf", true);
        let was =
            "é ` ![[x.pdf#page=2]] | [[sources/x.pdf\\|a]] <a href=\"/sources/x.pdf\">b</a>\n";
        let now =
            "é ` ![[y.pdf#page=2]] | [[sources/y.pdf\\|a]] <a href=\"/sources/y.pdf\">b</a>\n";
        assert_eq!(moved.body("a.md", was).as_deref(), Some(now));
        let shared = Moved::new("sources/x.pdf", "sources/y.pdf", false);
        assert_eq!(shared.body("a.md", "[[x.pdf]]"), None);
    }

    #[test]
    fn other_files_words_and_code_stay() {
        let moved = Moved::new("sources/x.pdf", "sources/y.pdf", true);
        for text in [
            "[a](../sources/xx.pdf) [b](../other/x.pdf) [c](https://e.org/sources/x.pdf)",
            "[a](sources/x.pdf)",
            "`[a](../sources/x.pdf)`",
            "```\n[a](../sources/x.pdf)\n```\n",
            "Read sources/x.pdf again",
        ] {
            assert_eq!(moved.body("inbox/a.md", text), None, "{text}");
        }
    }

    #[test]
    fn paths_in_frontmatter_follow() {
        let moved = Moved::new("sources/x.pdf", "sources/y.pdf", true);
        let was = "---\ntitle: sources/x.pdf\nsource: {file: sources/x.pdf, page: 3}\nhighlights_of: \"sources/x.pdf\"\nother: sources/x.pdf.bak\n---\n";
        let now = "---\ntitle: sources/x.pdf\nsource: {file: sources/y.pdf, page: 3}\nhighlights_of: \"sources/y.pdf\"\nother: sources/x.pdf.bak\n---\n";
        assert_eq!(moved.front("inbox/a.md", was).as_deref(), Some(now));
        // A folder with a comma keeps the path in quotes.
        let odd = Moved::new("sources/a, b/x.pdf", "sources/a, b/y.pdf", true);
        assert_eq!(
            odd.front("a.md", "source: {file: \"sources/a, b/x.pdf\", page: 1}\n")
                .as_deref(),
            Some("source: {file: \"sources/a, b/y.pdf\", page: 1}\n")
        );
    }

    #[test]
    fn a_references_file_follows() {
        let moved = Moved::new("sources/x.pdf", "sources/y.pdf", true);
        let file = |value: &str| moved.bib_file(value);
        assert_eq!(file("sources/x.pdf").as_deref(), Some("sources/y.pdf"));
        assert_eq!(
            file("x.pdf:sources/x.pdf:application/pdf;b.pdf").as_deref(),
            Some("x.pdf:sources/y.pdf:application/pdf;b.pdf")
        );
        assert_eq!(file("X.pdf").as_deref(), Some("sources/y.pdf"));
        assert_eq!(file("C:\\papers\\x.pdf"), None);
    }

    #[test]
    fn a_decks_links_follow() {
        let moved = Moved::new("sources/x.pdf", "sources/y.pdf", true);
        assert_eq!(
            moved
                .kasten_links(
                    "{\"href\": \"kasten:pdf/sources/x.pdf?page=2\", \"a\": \"sources/x.pdf\"}"
                )
                .as_deref(),
            Some("{\"href\": \"kasten:pdf/sources/y.pdf?page=2\", \"a\": \"sources/x.pdf\"}")
        );
    }
}
