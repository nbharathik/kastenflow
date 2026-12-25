//! The body of a PDF's notes page: where a quotation goes and how it is
//! written. Text is only put in; what is on the page keeps its bytes.

use std::collections::HashSet;

use super::SourceChapter;
use crate::import::link_path;
use crate::pages::{Kind, Page};
use crate::sources::{Passage, one_line};

/// The deepest heading Markdown has.
const DEEPEST: u8 = 6;

/// Words that read as themselves on a page: on one line, with no mark that
/// Markdown would act on.
pub(in crate::engine) fn plain(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    let line = one_line(text);
    let number = line
        .split_once(['.', ')'])
        .map(|(n, _)| n)
        .filter(|n| !n.is_empty() && n.len() <= 9 && n.bytes().all(|b| b.is_ascii_digit()))
        .map(str::len);
    for (at, c) in line.char_indices() {
        // `==` would open a mark; one alone, as in an equation, is left.
        let doubled = c == '=' && (line[at + 1..].starts_with('=') || line[..at].ends_with('='));
        let starts = at == 0 && ">+-=:".contains(c);
        if starts || doubled || number == Some(at) || "\\*_`[]<|$#~".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// A comment as the person wrote it, over its own lines, except that no line
/// starts a heading, a fence or a rule: those would take in the rest of the page.
fn remark(comment: &str, eol: &str) -> String {
    let lines: Vec<String> = comment
        .trim()
        .lines()
        .map(|line| {
            let start = line.trim_start();
            let opens = ["#", "=", "---", "```", "~~~", "$$", "<", ":::", "+++"];
            if opens.iter().any(|mark| start.starts_with(mark)) {
                format!("\\{start}")
            } else {
                line.trim_end().to_owned()
            }
        })
        .collect();
    lines.join(eol)
}

/// A passage as a quotation with the way back to its spot, and the comment
/// under it. `target` is the PDF as a link from the page.
fn quotation(passage: &Passage, target: &str, eol: &str) -> String {
    let h = &passage.highlight;
    let words = if h.text.trim().is_empty() {
        "…".to_owned()
    } else {
        plain(&h.text)
    };
    let quote = format!(
        "> {words}{eol}>{eol}> [page {page}]({target}#page={page}&highlight={id}){eol}",
        page = h.page,
        id = h.id
    );
    match h.comment.as_deref().map(|c| remark(c, eol)) {
        Some(comment) if !comment.is_empty() => format!("{quote}{eol}{comment}{eol}"),
        _ => quote,
    }
}

/// The ids of the highlights that `body` links to.
pub(super) fn linked(body: &str) -> Vec<&str> {
    body.split("highlight=")
        .skip(1)
        .map(|rest| {
            let end = rest
                .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
                .unwrap_or(rest.len());
            &rest[..end]
        })
        .collect()
}

/// A heading that stands at the top of the page, not in a toggle or column.
struct Heading {
    level: u8,
    /// The words of the headings it is under and its own, as they compare.
    path: Vec<String>,
    start: usize,
}

/// A heading's words as they compare: its marks and letter case do not count,
/// since an editor may write them another way.
fn key(words: &str) -> String {
    one_line(&words.replace(['\\', '*', '_', '`'], "")).to_lowercase()
}

fn headings(body: &str) -> Vec<Heading> {
    Page::parse(body)
        .blocks
        .iter()
        .filter(|b| b.kind == Kind::Heading && b.depth == 0)
        .filter_map(|b| {
            Some(Heading {
                level: b.level?,
                path: b.heading_path.iter().map(|words| key(words)).collect(),
                start: b.at.start,
            })
        })
        .collect()
}

/// `block` put into `body` before `at`, after the text that ends there, a
/// blank line on either side.
fn insert(body: &str, at: usize, block: &str, eol: &str) -> String {
    let before = &body[..at];
    // Blank lines at the end of what is before stay below the block.
    let kept = before.trim_end_matches(['\n', '\r', ' ', '\t']);
    let spot = match before[kept.len()..].find('\n') {
        Some(end) if !kept.is_empty() => kept.len() + end + 1,
        _ if kept.is_empty() => 0,
        _ => before.len(),
    };
    let (head, tail) = body.split_at(spot);
    let mut out = String::with_capacity(body.len() + block.len() + 8);
    out.push_str(head);
    if !head.is_empty() {
        if !head.ends_with('\n') {
            out.push_str(eol);
        }
        out.push_str(eol);
    }
    out.push_str(block);
    if !tail.is_empty() && !tail.starts_with(['\n', '\r']) {
        out.push_str(eol);
    }
    out.push_str(tail);
    out
}

/// The chapters of a PDF, in the order of its outline.
struct Outline<'a> {
    all: Vec<&'a SourceChapter>,
}

impl Outline<'_> {
    /// The chapter a page belongs to: the last one that starts on it or before.
    fn of_page(&self, page: u32) -> Option<usize> {
        let mut best: Option<usize> = None;
        for (at, chapter) in self.all.iter().enumerate() {
            if chapter.page <= page && best.is_none_or(|b| self.all[b].page <= chapter.page) {
                best = Some(at);
            }
        }
        best
    }

    /// The chapter that chapter `at` is a part of.
    fn parent(&self, at: usize) -> Option<usize> {
        (0..at)
            .rev()
            .find(|up| self.all[*up].depth < self.all[at].depth)
    }

    /// The words of the chapters down to `at`.
    fn path(&self, at: usize) -> Vec<String> {
        let mut out = self.parent(at).map_or_else(Vec::new, |up| self.path(up));
        out.push(key(&self.all[at].title));
        out
    }

    /// Its heading on the page: the one under the same chapters, else, when
    /// no other chapter has its title, the first with its words.
    fn heading(&self, at: usize, headings: &[Heading]) -> Option<usize> {
        let path = self.path(at);
        let title = key(&self.all[at].title);
        let alone = self.all.iter().filter(|c| key(&c.title) == title).count() == 1;
        headings
            .iter()
            .position(|h| h.path.ends_with(&path))
            .or_else(|| {
                headings
                    .iter()
                    .position(|h| alone && h.path.last() == Some(&title))
            })
    }

    /// The heading of the first chapter after `at`, in the same chapter as
    /// it, that is on the page.
    fn after(&self, at: usize, headings: &[Heading]) -> Option<usize> {
        let there: HashSet<&String> = headings.iter().filter_map(|h| h.path.last()).collect();
        let up = self.parent(at);
        (at + 1..self.all.len())
            .filter(|next| there.contains(&key(&self.all[*next].title)) && self.parent(*next) == up)
            .find_map(|next| self.heading(next, headings))
    }
}

/// `body` with `block` at the end of the text of chapter `at`. Where its
/// heading is not on the page it is written, with those of the chapters it is
/// in that are missing too: before the chapter that comes after it, or at the
/// end of the nearest one it is in, else at the end of the page.
fn under_chapter(body: &str, outline: &Outline, at: usize, block: &str, eol: &str) -> String {
    let all = headings(body);
    if let Some(found) = outline.heading(at, &all) {
        // Before the chapters inside it, which have headings of their own.
        let end = all.get(found + 1).map_or(body.len(), |next| next.start);
        return insert(body, end, block, eol);
    }
    let mut missing = vec![at];
    let mut up = outline.parent(at);
    let over = loop {
        let Some(chapter) = up else { break None };
        if let Some(found) = outline.heading(chapter, &all) {
            break Some(found);
        }
        missing.push(chapter);
        up = outline.parent(chapter);
    };
    let (mut end, mut level) = match over {
        Some(found) => {
            let level = all[found].level;
            let end = all[found + 1..].iter().find(|next| next.level <= level);
            (end.map_or(body.len(), |next| next.start), level + 1)
        }
        None => (body.len(), 2),
    };
    if let Some(next) = outline.after(*missing.last().unwrap_or(&at), &all)
        && all[next].start < end
        && over.is_none_or(|over| over < next)
    {
        end = all[next].start;
        level = all[next].level;
    }
    let mut text = String::new();
    for chapter in missing.into_iter().rev() {
        let marks = "#".repeat(usize::from(level.min(DEEPEST)));
        let title = plain(&outline.all[chapter].title);
        text.push_str(&format!("{marks} {title}{eol}{eol}"));
        level += 1;
    }
    text.push_str(block);
    insert(body, end, &text, eol)
}

/// `body` with the passages put in, each under its chapter, in the order
/// given. `page` is the vault path of the page the body is of.
pub(super) fn with_passages(
    body: &str,
    passages: &[&Passage],
    chapters: &[SourceChapter],
    source: &str,
    page: &str,
    eol: &str,
) -> String {
    let outline = Outline {
        all: chapters
            .iter()
            .filter(|c| !c.title.trim().is_empty())
            .collect(),
    };
    let up = "../".repeat(page.matches('/').count());
    let target = format!("{up}{}", link_path(source));
    let mut groups: Vec<(Option<usize>, Vec<String>)> = Vec::new();
    for passage in passages {
        let chapter = outline.of_page(passage.highlight.page);
        let text = quotation(passage, &target, eol);
        match groups.iter_mut().find(|(at, _)| *at == chapter) {
            Some((_, texts)) => texts.push(text),
            None => groups.push((chapter, vec![text])),
        }
    }
    groups.sort_by_key(|(at, _)| *at);
    let mut out = body.to_owned();
    for (chapter, texts) in groups {
        let block = texts.join(eol);
        out = match chapter {
            Some(at) => under_chapter(&out, &outline, at, &block, eol),
            // Marked before the first chapter: above the headings.
            None if !outline.all.is_empty() => {
                let first = headings(&out).first().map_or(out.len(), |h| h.start);
                insert(&out, first, &block, eol)
            }
            None => insert(&out, out.len(), &block, eol),
        };
    }
    out
}

#[cfg(test)]
mod tests;
