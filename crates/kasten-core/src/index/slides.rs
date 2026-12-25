//! The slides of the vault's decks in the index: one row for each slide, with
//! tables of their own, so the search of notes neither sees them nor changes
//! its order for them. The decks are read when slides are looked for, or when
//! the app has nothing else to do, and not at each save (engine/slides.rs).

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, ToSql, TransactionBehavior, params};

use super::Index;
use super::filters::{Filters, parse_query};
use crate::deck::{SlideHas, SlideWords};
use crate::error::Result;
use crate::search::{DeckHits, Range, SlideCopy, SlideHit, SlideQuery, SlidesFound};
use crate::vault::FileStat;

/// Bump when these tables, or the words read from a slide, change: they are
/// emptied and filled again, and the notes' tables stay as they are.
const SLIDES_VERSION: &str = "1";

const SCHEMA: &str = "
DROP TABLE IF EXISTS slides_fts;
DROP TABLE IF EXISTS slides;
DROP TABLE IF EXISTS slide_decks;
CREATE TABLE slide_decks (
  num INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  project TEXT,
  modified INTEGER NOT NULL,
  size INTEGER NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  slides INTEGER NOT NULL
);
CREATE TABLE slides (num INTEGER PRIMARY KEY, deck INTEGER NOT NULL, id TEXT NOT NULL, number INTEGER NOT NULL, has INTEGER NOT NULL, same TEXT NOT NULL);
CREATE INDEX slides_deck ON slides(deck, number);
CREATE VIRTUAL TABLE slides_fts USING fts5(title, words, notes, deck, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
INSERT INTO slides_fts (slides_fts, rank) VALUES ('rank', 'bm25(10.0, 1.0, 0.7, 2.0)');
";

/// What a found word stands between while SQLite hands it over: no slide has
/// them, its words are read without control characters.
const OPEN: char = '\u{1}';
const CLOSE: char = '\u{2}';
/// Slides one search gives when it does not say, and at most.
const USUAL: usize = 60;
const MOST: usize = 500;
/// Copies of one slide that are named, at most.
const MOST_COPIES: usize = 100;
/// How much of a slide is shown where no word of it was looked for.
const START: usize = 100;

/// A deck as it was read for the index.
pub(crate) struct DeckWords {
    pub stat: FileStat,
    pub title: String,
    pub project: Option<String>,
    /// Empty for a file that cannot be read as a deck: it is kept without
    /// slides, so it is not read again until it changes.
    pub slides: Vec<SlideWords>,
}

/// Makes the tables of slides unless they are there as this version makes
/// them. Beside the notes' tables and without their version, so an index an
/// earlier build made gains them without the notes being read again.
pub(super) fn set_up(conn: &mut Connection) -> Result<()> {
    let ours = |conn: &Connection| -> rusqlite::Result<bool> {
        let version: Option<String> = conn
            .query_row("SELECT value FROM meta WHERE key = 'slides'", [], |r| {
                r.get(0)
            })
            .optional()?;
        Ok(version.as_deref() == Some(SLIDES_VERSION))
    };
    if ours(conn)? {
        return Ok(());
    }
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if !ours(&tx)? {
        tx.execute_batch(SCHEMA)?;
        tx.execute(
            "INSERT INTO meta (key, value) VALUES ('slides', ?1)
             ON CONFLICT(key) DO UPDATE SET value = ?1",
            [SLIDES_VERSION],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Marks the decks among `paths` to be read again, whatever their time and
/// size say.
pub(super) fn forget(conn: &Connection, paths: &[String]) -> Result<()> {
    for path in paths.iter().filter(|p| p.ends_with(".deck")) {
        conn.prepare_cached("UPDATE slide_decks SET stale = 1 WHERE path = ?1 AND stale = 0")?
            .execute([path])?;
    }
    Ok(())
}

fn remove(conn: &Connection, path: &str) -> Result<()> {
    let Some(deck) = conn
        .prepare_cached("SELECT num FROM slide_decks WHERE path = ?1")?
        .query_row([path], |r| r.get::<_, i64>(0))
        .optional()?
    else {
        return Ok(());
    };
    conn.prepare_cached(
        "DELETE FROM slides_fts WHERE rowid IN (SELECT num FROM slides WHERE deck = ?1)",
    )?
    .execute([deck])?;
    conn.prepare_cached("DELETE FROM slides WHERE deck = ?1")?
        .execute([deck])?;
    conn.prepare_cached("DELETE FROM slide_decks WHERE num = ?1")?
        .execute([deck])?;
    Ok(())
}

fn insert(conn: &Connection, deck: &DeckWords) -> Result<()> {
    conn.prepare_cached(
        "INSERT INTO slide_decks (path, title, project, modified, size, slides) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?
    .execute(params![
        deck.stat.path,
        deck.title,
        deck.project,
        deck.stat.modified as i64,
        deck.stat.size as i64,
        deck.slides.len() as i64,
    ])?;
    let num = conn.last_insert_rowid();
    for (at, slide) in deck.slides.iter().enumerate() {
        conn.prepare_cached(
            "INSERT INTO slides (deck, id, number, has, same) VALUES (?1, ?2, ?3, ?4, ?5)",
        )?
        .execute(params![num, slide.id, at as i64 + 1, slide.has, slide.same])?;
        conn.prepare_cached(
            "INSERT INTO slides_fts (rowid, title, words, notes, deck) VALUES (?1, ?2, ?3, ?4, ?5)",
        )?
        .execute(params![
            conn.last_insert_rowid(),
            slide.title,
            slide.text,
            slide.notes,
            deck.title
        ])?;
    }
    Ok(())
}

/// The text without the marks, and where they stood in it, in UTF-16 units.
fn unmarked(marked: &str) -> (String, Vec<Range>) {
    let mut text = String::with_capacity(marked.len());
    let (mut ranges, mut at, mut from) = (Vec::new(), 0, 0);
    for c in marked.chars() {
        match c {
            OPEN => from = at,
            CLOSE => ranges.push((from, at)),
            c => {
                at += c.len_utf16();
                text.push(if c == '\n' { ' ' } else { c });
            }
        }
    }
    (text, ranges)
}

/// The first words of a slide, for one that was not found by them.
fn start_of(words: &str) -> String {
    let mut out: String = words.chars().take(START).collect();
    if out.len() < words.len() {
        out.push('…');
    }
    out.replace('\n', " ")
}

/// Whether the query narrows by what only a note has.
fn asks_for_notes(filters: &Filters) -> bool {
    let project = filters.project.clone();
    *filters
        != Filters {
            project,
            ..Filters::default()
        }
}

/// Each word as FTS5 takes it: a quoted prefix match.
fn match_words(words: &[String]) -> Vec<String> {
    words
        .iter()
        .map(|w| {
            w.split(|c: char| !c.is_alphanumeric())
                .filter(|t| !t.is_empty())
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|w| !w.is_empty())
        .map(|w| format!("\"{w}\"*"))
        .collect()
}

impl Index {
    /// What to do so the index holds `found`, every deck there is: the ones
    /// to read (new, changed or marked), the latest changed first, and the
    /// paths that are gone.
    pub(crate) fn slides_behind(
        &self,
        found: Vec<FileStat>,
    ) -> Result<(Vec<FileStat>, Vec<String>)> {
        let mut stmt = self
            .conn
            .prepare_cached("SELECT path, modified, size, stale FROM slide_decks")?;
        let known: HashMap<String, (u64, u64, bool)> = stmt
            .query_map([], |r| {
                Ok((
                    r.get(0)?,
                    (
                        r.get::<_, i64>(1)? as u64,
                        r.get::<_, i64>(2)? as u64,
                        r.get(3)?,
                    ),
                ))
            })?
            .collect::<std::result::Result<_, _>>()?;
        let here: HashSet<&str> = found.iter().map(|f| f.path.as_str()).collect();
        let gone = known
            .keys()
            .filter(|path| !here.contains(path.as_str()))
            .cloned()
            .collect();
        let mut read: Vec<FileStat> = found
            .into_iter()
            .filter(|f| known.get(&f.path) != Some(&(f.modified, f.size, false)))
            .collect();
        read.sort_by_key(|f| std::cmp::Reverse(f.modified));
        Ok((read, gone))
    }

    /// Takes in the decks as they were read, and lets go of those that are gone.
    pub(crate) fn take_slides(&mut self, decks: &[DeckWords], gone: &[String]) -> Result<()> {
        let tx = self.conn.transaction()?;
        for path in gone.iter().chain(decks.iter().map(|d| &d.stat.path)) {
            remove(&tx, path)?;
        }
        for deck in decks {
            insert(&tx, deck)?;
        }
        tx.commit()?;
        Ok(())
    }

    /// The slides that hold every word of the query and have all that is
    /// asked for, by deck, the best first. A word may be of the deck's title,
    /// but one at least is of the slide itself. Without words: the slides of
    /// the decks changed last, in their order.
    pub fn find_slides(&self, ask: &SlideQuery) -> Result<SlidesFound> {
        let (words, filters) = parse_query(&ask.query);
        if asks_for_notes(&filters) {
            return Ok(SlidesFound::default());
        }
        let words = match_words(&words);
        // Something was typed, and none of it is a word.
        if words.is_empty() && filters.project.is_none() && !ask.query.trim().is_empty() {
            return Ok(SlidesFound::default());
        }
        let expression = (!words.is_empty()).then(|| {
            format!(
                "({}) AND ({{title words notes}} : ({}))",
                words.join(" AND "),
                words.join(" OR ")
            )
        });
        let mut values: Vec<Box<dyn ToSql>> = Vec::new();
        let mut narrow = String::new();
        let project = ask.project.as_ref().map(|p| p.trim().to_lowercase());
        for project in project.into_iter().chain(filters.project) {
            values.push(Box::new(project));
            narrow.push_str(&format!(" AND lower(d.project) = ?{}", values.len()));
        }
        if let Some(deck) = &ask.except {
            values.push(Box::new(deck.clone()));
            narrow.push_str(&format!(" AND d.path <> ?{}", values.len()));
        }
        let bits = ask.has.iter().fold(0, |bits, has| bits | has.bit());
        narrow.push_str(&format!(" AND s.has & {bits} = {bits}"));
        let sql = match &expression {
            Some(expression) => {
                values.push(Box::new(expression.clone()));
                format!(
                    "SELECT s.num, s.same, d.modified, d.path FROM slides_fts JOIN slides s ON s.num = slides_fts.rowid JOIN slide_decks d ON d.num = s.deck
                     WHERE slides_fts MATCH ?{}{narrow} ORDER BY slides_fts.rank, d.modified DESC, d.path, s.number",
                    values.len()
                )
            }
            None => format!(
                "SELECT s.num, s.same, d.modified, d.path FROM slides s JOIN slide_decks d ON d.num = s.deck
                 WHERE 1 = 1{narrow} ORDER BY d.modified DESC, d.path, s.number"
            ),
        };
        let mut stmt = self.conn.prepare_cached(&sql)?;
        let values: Vec<&dyn ToSql> = values.iter().map(|v| v.as_ref()).collect();
        // Slides that say and show the same are one, at the place of the best of them.
        let mut kinds: Vec<Vec<(i64, i64)>> = Vec::new();
        let mut kind_of: HashMap<String, usize> = HashMap::new();
        let mut rows = stmt.query(values.as_slice())?;
        let veil = crate::veil::scope::veil();
        while let Some(row) = rows.next()? {
            // An AI is told of no slide, nor of a copy of one, in a deck hidden from it.
            if let Some(veil) = &veil
                && veil.hides(&row.get::<_, String>(3)?)
            {
                continue;
            }
            let kind = *kind_of.entry(row.get(1)?).or_insert(kinds.len());
            if kind == kinds.len() {
                kinds.push(Vec::new());
            }
            kinds[kind].push((row.get(0)?, row.get(2)?));
        }
        let mut out = SlidesFound {
            total: kinds.len(),
            ..SlidesFound::default()
        };
        let mut places: HashMap<i64, usize> = HashMap::new();
        for mut kind in kinds
            .into_iter()
            .take(ask.limit.unwrap_or(USUAL).clamp(1, MOST))
        {
            kind.sort_by_key(|(_, modified)| std::cmp::Reverse(*modified));
            let num = kind[0].0;
            let deck: i64 = self
                .conn
                .prepare_cached("SELECT deck FROM slides WHERE num = ?1")?
                .query_row([num], |r| r.get(0))?;
            let place = match places.get(&deck) {
                Some(place) => *place,
                None => {
                    out.decks.push(self.deck_hits(deck)?);
                    places.insert(deck, out.decks.len() - 1);
                    out.decks.len() - 1
                }
            };
            let mut hit = self.slide_hit(num, expression.as_deref())?;
            for (copy, _) in kind.iter().skip(1).take(MOST_COPIES) {
                hit.copies.push(self.slide_copy(*copy)?);
            }
            out.decks[place].slides.push(hit);
        }
        Ok(out)
    }

    fn deck_hits(&self, num: i64) -> Result<DeckHits> {
        Ok(self
            .conn
            .prepare_cached(
                "SELECT path, title, project, modified, slides FROM slide_decks WHERE num = ?1",
            )?
            .query_row([num], |r| {
                Ok(DeckHits {
                    path: r.get(0)?,
                    title: r.get(1)?,
                    project: r.get(2)?,
                    modified: r.get::<_, i64>(3)? as u64,
                    of: r.get::<_, i64>(4)? as usize,
                    slides: Vec::new(),
                })
            })?)
    }

    fn slide_copy(&self, num: i64) -> Result<SlideCopy> {
        Ok(self
            .conn
            .prepare_cached(
                "SELECT d.path, d.title, d.modified, d.slides, s.id, s.number FROM slides s JOIN slide_decks d ON d.num = s.deck WHERE s.num = ?1",
            )?
            .query_row([num], |r| {
                Ok(SlideCopy {
                    path: r.get(0)?,
                    deck_title: r.get(1)?,
                    modified: r.get::<_, i64>(2)? as u64,
                    of: r.get::<_, i64>(3)? as usize,
                    id: r.get(4)?,
                    number: r.get::<_, i64>(5)? as usize,
                })
            })?)
    }

    /// One slide to show. The words around a match are cut out only for the
    /// slides shown: that is most of what a search costs.
    fn slide_hit(&self, num: i64, expression: Option<&str>) -> Result<SlideHit> {
        let (id, number, bits, title, words, notes): (
            String,
            i64,
            i64,
            String,
            String,
            String,
        ) = self
            .conn
            .prepare_cached(
                "SELECT s.id, s.number, s.has, f.title, f.words, f.notes FROM slides s JOIN slides_fts f ON f.rowid = s.num WHERE s.num = ?1",
            )?
            .query_row([num], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
            })?;
        let mut hit = SlideHit {
            id,
            number: number as usize,
            title,
            title_ranges: Vec::new(),
            in_notes: false,
            copies: Vec::new(),
            snippet: start_of(&words),
            ranges: Vec::new(),
            has: SlideHas::ALL
                .into_iter()
                .filter(|has| bits & has.bit() != 0)
                .collect(),
        };
        let Some(expression) = expression else {
            return Ok(hit);
        };
        let marked: [String; 3] = self
            .conn
            .prepare_cached(
                "SELECT highlight(slides_fts, 0, char(1), char(2)), snippet(slides_fts, 1, char(1), char(2), '…', 14), snippet(slides_fts, 2, char(1), char(2), '…', 14)
                 FROM slides_fts WHERE slides_fts MATCH ?1 AND rowid = ?2",
            )?
            .query_row(params![expression, num], |r| {
                Ok([r.get(0)?, r.get(1)?, r.get(2)?])
            })?;
        let [title, words, notes_part] = marked.map(|part| unmarked(&part));
        hit.title_ranges = title.1;
        if !words.1.is_empty() {
            (hit.snippet, hit.ranges) = words;
        } else if !notes.is_empty() && !notes_part.1.is_empty() {
            (hit.snippet, hit.ranges) = notes_part;
            hit.in_notes = true;
        }
        Ok(hit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_are_counted_as_the_window_counts() {
        let (text, ranges) = unmarked("a 🚲 \u{1}bike\u{2}\nand \u{1}é\u{2}");
        assert_eq!(text, "a 🚲 bike and é");
        assert_eq!(ranges, [(5, 9), (14, 15)]);
    }
}
