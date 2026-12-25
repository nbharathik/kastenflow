//! Full-text search: BM25 with titles boosted, prefix matches, and filters
//! beside the words (read out of the query by `filters`):
//!
//! - `tag:paper` or `#paper`, `project:photo-organiser`, `type:card`
//! - `before:2026-10-01`, `after:2026-09-01`: the note's own date (its
//!   `updated`, else `created`, else its file's time)
//! - `on:2026-10-06`: made or changed on that day
//! - `created:2026-10`, `updated:2026-09-01..2026-09-30`: a day, a month, a
//!   year or a range `a..b` (`a..` and `..b` leave one end open); `created`
//!   is the note's `created`, `updated` its own date as `before:` reads it
//! - `under:<note id or path>`: that page and every page below it, through
//!   the `parent` chain; a path with spaces is quoted, `under:"a b.md"`
//!
//! All narrow together, with words or alone (then the newest come first).
//!
//! What was typed need not be exact. Notes that hold all the words come first
//! (their beginnings are enough). When there are few, words inside others
//! count too, a word no note has is put right, and notes with most of the
//! words follow. Every step asks for a bounded number of notes, and gather.rs
//! has the steps, and rank.rs puts what they find in order.

use super::Index;
use super::filters::{Filters, read_query};
use super::gather::FEW;
use super::look::{Word, marks};
use super::snippet::passages;
use super::words::Words;
use crate::error::Result;
use crate::search::{Found, FoundNotes, Hit, Passage, Span};

/// How long a search may read in the list of words while someone types.
const PATIENCE: std::time::Duration = std::time::Duration::from_millis(12);

/// One search: what was asked, and how.
pub(crate) struct Asked<'a> {
    pub query: &'a str,
    pub limit: usize,
    /// Paths opened lately, the last one first.
    pub recent: &'a [String],
    /// Someone is typing: rather a little less now than all of it late.
    pub typing: bool,
}

/// A note that was found, with its first words for when only its title matched.
pub(crate) struct Match {
    pub found: Found,
    pub excerpt: String,
}

/// `query` with the word `from` replaced, its filters and quotes as they were.
pub(super) fn put_in(query: &str, from: &str, to: &str) -> String {
    query
        .split_inclusive(char::is_whitespace)
        .map(|token| {
            let word = token.trim_end();
            if word == from {
                format!("{to}{}", &token[word.len()..])
            } else {
                token.to_owned()
            }
        })
        .collect()
}

impl Index {
    /// The best matches for `query`, most relevant first.
    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<Hit>> {
        let (found, _) = self.find(&Asked {
            query,
            limit,
            recent: &[],
            typing: false,
        })?;
        Ok(hits(found))
    }

    /// The notes that fit what was asked, the best first, and the query put
    /// right when a word of it is in no note.
    ///
    /// An AI's search looks past what is hidden from it: it asks for more
    /// matches until enough of them may be shown. It is not told how a word
    /// was put right, as the right word may stand on a hidden page only.
    pub(crate) fn find(&self, asked: &Asked) -> Result<(Vec<Match>, Option<String>)> {
        if crate::veil::scope::veil().is_none_or(|veil| veil.is_empty()) {
            return self.find_all(asked);
        }
        let mut wanted = asked.limit.saturating_mul(2);
        loop {
            let (mut found, _) = self.find_all(&Asked {
                limit: wanted,
                ..*asked
            })?;
            let all = found.len() < wanted;
            crate::veil::scope::sift(&mut found, |one| &one.found.path);
            if all || found.len() >= asked.limit {
                found.truncate(asked.limit);
                return Ok((found, None));
            }
            wanted = wanted.saturating_mul(4);
        }
    }

    /// `find` for a person, who sees everything.
    fn find_all(&self, asked: &Asked) -> Result<(Vec<Match>, Option<String>)> {
        let (typed_words, filters) = read_query(asked.query);
        let mut words: Vec<Word> = typed_words
            .iter()
            .filter_map(|w| Word::of(&w.text, w.quoted))
            .collect();
        if words.is_empty() {
            if filters == Filters::default() {
                return Ok((Vec::new(), None));
            }
            return Ok((self.filtered(&filters, asked.limit)?, None));
        }
        // Titles are compared with all that was typed, marks too: `R & D`.
        let texts: Vec<&str> = typed_words.iter().map(|w| w.text.as_str()).collect();
        let mut typed = texts.join(" ").trim().to_lowercase();
        let mut meant = None;
        let mut found = self.first(&words, &typed, &filters, asked)?;
        if found.sure(words.len()) < FEW {
            let known = &mut *self.words.borrow_mut();
            known.read(&self.conn, asked.typing.then_some(PATIENCE))?;
            if let Some(right) = self.put_right(&mut words, asked.query, known)? {
                meant = Some(right);
                let texts: Vec<&str> = words.iter().map(|w| w.text.as_str()).collect();
                typed = texts.join(" ").to_lowercase();
                found = self.first(&words, &typed, &filters, asked)?;
            }
            if found.sure(words.len()) < FEW {
                self.wider(&words, &filters, asked.limit, known, &mut found)?;
            }
        }
        let matches = self.in_order(found, &words, &typed, asked)?;
        // The word as the notes write it, with its accents.
        let meant = meant
            .filter(|_| !matches.is_empty())
            .map(|query| super::rank::as_written(query, &words, &matches[0].found));
        Ok((matches, meant))
    }

    /// The lines of a note's `body` that match `query`.
    pub(crate) fn passages(
        &self,
        body: &str,
        title: &str,
        query: &str,
        limit: usize,
    ) -> Result<Vec<Passage>> {
        let mut words: Vec<Word> = read_query(query)
            .0
            .iter()
            .filter_map(|w| Word::of(&w.text, w.quoted))
            .collect();
        let found = passages(body, title, &words, limit);
        if !found.is_empty() || words.is_empty() {
            return Ok(found);
        }
        let known = &mut *self.words.borrow_mut();
        known.read(&self.conn, Some(PATIENCE))?;
        Ok(match self.put_right(&mut words, query, known)? {
            Some(_) => passages(body, title, &words, limit),
            None => found,
        })
    }

    /// Puts words no note has right, by the nearest word of the vault. The
    /// query as it was meant, or None when nothing was changed.
    fn put_right(
        &self,
        words: &mut [Word],
        query: &str,
        known: &mut Words,
    ) -> Result<Option<String>> {
        let mut meant = None;
        let last = words.len() - 1;
        for (i, word) in words.iter_mut().enumerate() {
            let [part] = word.parts.as_slice() else {
                continue;
            };
            if word.quoted
                || word.runs_on()
                || part.bytes().any(|b| b.is_ascii_digit())
                || part.chars().nth(3).is_none()
                || self.known(part)?
            {
                continue;
            }
            // Until every word is known, a word that seems wrong may not be.
            if !known.whole() || !known.inside(part).is_empty() {
                continue;
            }
            let open = i == last && query.ends_with(word.text.as_str());
            let Some(right) = known.nearest(part, open).map(str::to_owned) else {
                continue;
            };
            meant = Some(put_in(
                meant.as_deref().unwrap_or(query),
                &word.text,
                &right,
            ));
            if let Some(better) = Word::of(&right, false) {
                *word = better;
            }
        }
        Ok(meant)
    }
}

/// What to light in `text` for `query`, wherever its words stand.
pub(crate) fn marks_in(text: &str, query: &str) -> Vec<Span> {
    let (words, _) = read_query(query);
    let words: Vec<Word> = words
        .iter()
        .filter_map(|w| Word::of(&w.text, w.quoted))
        .collect();
    let inside: Vec<bool> = words.iter().map(Word::goes_inside).collect();
    marks(text, &words, &inside)
}

/// What was found as plain hits, scored by their order.
pub(crate) fn hits(found: Vec<Match>) -> Vec<Hit> {
    let total = found.len();
    found
        .into_iter()
        .enumerate()
        .map(|(i, Match { found, excerpt })| Hit {
            path: found.path,
            title: found.title,
            icon: found.icon,
            snippet: if found.snippet.is_empty() {
                excerpt
            } else {
                found.snippet
            },
            score: (total - i) as u32,
        })
        .collect()
}

/// What was found for the search box, at most `limit` of it.
pub(crate) fn notes(found: Vec<Match>, meant: Option<String>, limit: usize) -> FoundNotes {
    FoundNotes {
        more: found.len() > limit,
        meant,
        hits: found.into_iter().take(limit).map(|m| m.found).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn puts_a_word_right_and_leaves_the_rest_of_the_query() {
        assert_eq!(
            put_in("tag:modle  modle graph", "modle", "model"),
            "tag:modle  model graph"
        );
    }
}
