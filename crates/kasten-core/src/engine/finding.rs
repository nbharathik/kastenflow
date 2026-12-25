//! What the search box and the search view ask: notes with what to light in
//! them, and the matching places inside one note.

use super::Kasten;
use crate::error::Result;
use crate::index::parse_query;
use crate::old_text::{any_of, marks};
use crate::readable::readable;
use crate::search::{FindRequest, Found, FoundNotes, Passage, Span};

/// A longer line shows its part around the first match, this many signs.
const LONG_LINE: usize = 160;
/// How much of such a line stands before the match.
const BEFORE: usize = 60;

impl Kasten {
    /// The notes that fit `request`, the best first.
    pub fn find_notes(&self, request: &FindRequest) -> Result<FoundNotes> {
        let limit = if request.limit == 0 {
            20
        } else {
            request.limit
        };
        let mut hits = self.search(&request.query, limit.saturating_add(1))?;
        let more = hits.len() > limit;
        hits.truncate(limit);
        let any = any_of(&parse_query(&request.query).0);
        // The words around a match can span lines, each with marks of its own.
        let snippets: Vec<String> = hits
            .iter()
            .map(|hit| {
                let lines: Vec<String> = hit.snippet.lines().map(readable).collect();
                lines
                    .join(" ")
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .collect();
        let titles = hits.iter().map(|hit| hit.title.as_str());
        let mut lit = lit(
            titles.chain(snippets.iter().map(String::as_str)),
            any.as_deref(),
        )?;
        let snippet_marks = lit.split_off(hits.len());
        let mut found = Vec::with_capacity(hits.len());
        for (((hit, snippet), title_marks), snippet_marks) in
            hits.into_iter().zip(snippets).zip(lit).zip(snippet_marks)
        {
            let note = self.with_index(|index| index.note(&hit.path))?;
            let (kind, project) = note.map(|n| (n.kind, n.project)).unwrap_or_default();
            found.push(Found {
                path: hit.path,
                title: hit.title,
                icon: hit.icon,
                kind,
                project,
                snippet,
                title_marks,
                snippet_marks,
                ..Found::default()
            });
        }
        Ok(FoundNotes {
            hits: found,
            meant: None,
            more,
        })
    }

    /// The places in the note at `path` that match the words of `query`, from
    /// the top.
    pub fn find_passages(&self, path: &str, query: &str, limit: usize) -> Result<Vec<Passage>> {
        let Some(any) = any_of(&parse_query(query).0) else {
            return Ok(Vec::new());
        };
        let Some(body) = self.with_index(|index| index.body_at(path))? else {
            return Ok(Vec::new());
        };
        let lines: Vec<String> = body.lines().map(readable).collect();
        let at = marks(lines.iter().map(String::as_str), &any)?;
        let mut heading = None;
        let mut out = Vec::new();
        for ((line, raw), (text, spans)) in body.lines().enumerate().zip(lines.iter().zip(at)) {
            if out.len() == limit {
                break;
            }
            if is_heading(raw) {
                heading = Some(text.clone());
            }
            if let Some(first) = spans.first() {
                out.push(Passage {
                    line,
                    text: around(text, first[0] as usize),
                    marks: Vec::new(),
                    heading: heading.clone(),
                });
            }
        }
        let lit = marks(out.iter().map(|p| p.text.as_str()), &any)?;
        for (passage, spans) in out.iter_mut().zip(lit) {
            passage.marks = spans;
        }
        Ok(out)
    }

    /// Makes a little more of the search index while the app rests. Whether
    /// more is left to make.
    pub fn fill_search(&self) -> Result<bool> {
        Ok(false)
    }
}

/// Where the words stand in each text; nowhere for a search of filters alone.
fn lit<'a>(texts: impl Iterator<Item = &'a str>, any: Option<&str>) -> Result<Vec<Vec<Span>>> {
    match any {
        Some(any) => marks(texts, any),
        None => Ok(texts.map(|_| Vec::new()).collect()),
    }
}

fn is_heading(line: &str) -> bool {
    let hashes = line.bytes().take_while(|b| *b == b'#').count();
    (1..=6).contains(&hashes) && line[hashes..].starts_with([' ', '\t'])
}

/// The part of a long line around `at`, in UTF-16 units; a short line whole.
fn around(line: &str, at: usize) -> String {
    if line.chars().nth(LONG_LINE).is_none() {
        return line.to_owned();
    }
    let mut units = 0;
    let before = line
        .chars()
        .take_while(|c| {
            units += c.len_utf16();
            units <= at
        })
        .count();
    let from = before.saturating_sub(BEFORE);
    let mut rest = line.chars().skip(from);
    let part: String = rest.by_ref().take(LONG_LINE).collect();
    let open = if from > 0 { "…" } else { "" };
    let close = if rest.next().is_some() { "…" } else { "" };
    format!("{open}{part}{close}")
}
