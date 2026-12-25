//! What the search box and the search view ask: notes with what to light in
//! them, and the matching places inside one note.

use std::collections::HashSet;

use super::Kasten;
use crate::error::Result;
use crate::frontmatter::split;
use crate::index::{parse_query, telling};
use crate::old_text::{expression, marks};
use crate::search::{FindRequest, Found, FoundNotes, Hit, Passage, Span};

/// With this many notes that hold every word, those that hold most are not
/// looked for.
const PLENTY: usize = 5;
/// A passage is at most this long, and starts at most this far before its
/// first word, in characters.
const PASSAGE: usize = 160;
const LEAD: usize = 60;

/// Any of the words, each also as the beginning of a longer one.
fn any_of(words: &[String]) -> Option<String> {
    let parts: Vec<String> = telling(words)
        .iter()
        .filter_map(|word| expression(std::slice::from_ref(word)))
        .collect();
    (!parts.is_empty()).then(|| parts.join(" OR "))
}

/// Where the words stand in each of `texts`; nowhere without words.
fn lit<'a>(texts: impl Iterator<Item = &'a str>, any: Option<&str>) -> Result<Vec<Vec<Span>>> {
    match any {
        Some(any) => marks(texts, any),
        None => Ok(texts.map(|_| Vec::new()).collect()),
    }
}

impl Kasten {
    /// The notes that fit `request`, the best first: those with every word,
    /// then, when they are few, those that hold them with a misspelt one put
    /// right, and last those that hold most of them.
    pub fn find_notes(&self, request: &FindRequest) -> Result<FoundNotes> {
        let limit = if request.limit == 0 {
            20
        } else {
            request.limit
        };
        let mut hits: Vec<(Hit, bool)> = self
            .search(&request.query, limit + 1)?
            .into_iter()
            .map(|hit| (hit, false))
            .collect();
        let mut asked = request.query.clone();
        let mut meant = None;
        if hits.len() < PLENTY.min(limit) {
            let mut seen: HashSet<String> = hits.iter().map(|(h, _)| h.path.clone()).collect();
            let mut add = |more: Vec<Hit>, near: bool| {
                let before = hits.len();
                for hit in more {
                    if hits.len() <= limit && seen.insert(hit.path.clone()) {
                        hits.push((hit, near));
                    }
                }
                hits.len() > before
            };
            let better = self.with_index(|index| index.meant(&request.query))?;
            let mut found = false;
            if let Some(better) = &better {
                asked.clone_from(better);
                found = add(self.search(better, limit + 1)?, false);
            }
            let most = self.with_index(|index| index.search_near(&asked, limit + 1))?;
            found |= add(most, true);
            meant = better.filter(|_| found);
        }

        let more = hits.len() > limit;
        hits.truncate(limit);
        let any = any_of(&parse_query(&asked).0);
        let titles = lit(hits.iter().map(|(h, _)| h.title.as_str()), any.as_deref())?;
        let snippets = lit(hits.iter().map(|(h, _)| h.snippet.as_str()), any.as_deref())?;
        let mut out = Vec::with_capacity(hits.len());
        for (((hit, near), title_marks), snippet_marks) in
            hits.into_iter().zip(titles).zip(snippets)
        {
            let meta = self.with_index(|index| index.note(&hit.path))?;
            let (kind, project) = meta.map(|m| (m.kind, m.project)).unwrap_or_default();
            out.push(Found {
                path: hit.path,
                title: hit.title,
                icon: hit.icon,
                kind,
                project,
                snippet: hit.snippet,
                title_marks,
                snippet_marks,
                heading: None,
                near,
            });
        }
        Ok(FoundNotes {
            hits: out,
            meant,
            more,
        })
    }

    /// The places in the note at `path` that match the words of `query`,
    /// those with the most of them first.
    pub fn find_passages(&self, path: &str, query: &str, limit: usize) -> Result<Vec<Passage>> {
        let Some(any) = any_of(&parse_query(query).0) else {
            return Ok(Vec::new());
        };
        let note = self.vault().read(path)?;
        let mut heading: Option<String> = None;
        let mut lines = Vec::new();
        for (line, raw) in split(&note.text).body.lines().enumerate() {
            let text = raw.trim_start();
            let hashes = text.chars().take_while(|c| *c == '#').count();
            let title = (1..=6).contains(&hashes) && text[hashes..].starts_with(' ');
            let text = if title {
                heading = Some(text[hashes..].trim().to_owned());
                text[hashes..].trim()
            } else {
                without_sign(text).trim_end()
            };
            if !text.is_empty() {
                lines.push((line, text, heading.clone()));
            }
        }
        let places = marks(lines.iter().map(|(_, text, _)| *text), &any)?;
        let mut found: Vec<Passage> = lines
            .into_iter()
            .zip(places)
            .filter(|(_, marks)| !marks.is_empty())
            .map(|((line, text, heading), marks)| {
                let (text, marks) = cut(text, &marks);
                Passage {
                    line,
                    text,
                    marks,
                    heading,
                }
            })
            .collect();
        found.sort_by_key(|p| std::cmp::Reverse(p.marks.len()));
        found.truncate(limit);
        Ok(found)
    }

    /// Makes a little more of the search index while the app rests. Whether
    /// more is left to make.
    pub fn fill_search(&self) -> Result<bool> {
        Ok(false)
    }
}

/// A line without the sign of a list item or a quote.
fn without_sign(text: &str) -> &str {
    let rest = text.trim_start_matches(|c: char| c.is_ascii_digit());
    let number = (rest.len() < text.len()).then(|| rest.strip_prefix(". "));
    number
        .flatten()
        .or_else(|| {
            ["- ", "* ", "+ ", "> "]
                .iter()
                .find_map(|s| text.strip_prefix(s))
        })
        .unwrap_or(text)
}

/// The part of a long line around its first mark, with the marks that are
/// whole in it, in UTF-16 units.
fn cut(text: &str, marks: &[Span]) -> (String, Vec<Span>) {
    if text.chars().count() <= PASSAGE {
        return (text.to_owned(), marks.to_vec());
    }
    let mut units = 0;
    let first = marks.first().map_or(0, |m| m[0]);
    let before = text
        .chars()
        .take_while(|c| {
            units += c.len_utf16() as u32;
            units <= first
        })
        .count();
    let from = before.saturating_sub(LEAD);
    let skipped: u32 = text.chars().take(from).map(|c| c.len_utf16() as u32).sum();
    let part: String = text.chars().skip(from).take(PASSAGE).collect();
    let held = part.encode_utf16().count() as u32;
    let lead = u32::from(from > 0);
    let marks = marks
        .iter()
        .filter(|m| m[0] >= skipped && m[1] <= skipped + held)
        .map(|m| [m[0] - skipped + lead, m[1] - skipped + lead])
        .collect();
    let start = if from > 0 { "…" } else { "" };
    let end = if from + PASSAGE < text.chars().count() {
        "…"
    } else {
        ""
    };
    (format!("{start}{part}{end}"), marks)
}
