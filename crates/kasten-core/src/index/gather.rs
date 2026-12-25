//! The steps of a search: each gives the numbers of a bounded number of
//! notes, from their titles, their text, the words inside their words, and at
//! last those that hold only most of what was asked.

use std::collections::HashMap;

use rusqlite::ToSql;

use super::Index;
use super::filters::{Filters, filter_sql};
use super::fold::pairs_query;
use super::look::Word;
use super::pairs;
use super::search::Asked;
use super::words::Words;
use crate::error::Result;

/// Notes each step gives to be put in order.
pub(super) const POOL: usize = 100;
/// With fewer notes than this, words inside others are looked for too.
pub(super) const FEW: usize = 20;
/// With fewer than this, notes with most of the words are added.
const VERY_FEW: usize = 5;
/// Pages opened lately that are looked at.
const MOST_RECENT: usize = 12;
/// A note one of the steps found.
#[derive(Debug, Clone, Copy)]
pub(super) struct Candidate {
    pub num: i64,
    /// Its place among the matches of the whole text, the best first.
    pub place: Option<usize>,
    /// How many of the words it holds; None when that is still to be seen.
    pub held: Option<usize>,
    /// It is past what is put in order, and stays where it was found.
    pub rest: bool,
}

/// What the steps found so far, each note once.
#[derive(Default)]
pub(super) struct Candidates {
    pub all: Vec<Candidate>,
    at: HashMap<i64, usize>,
}

impl Candidates {
    fn add(&mut self, nums: Vec<i64>, held: Option<usize>, ranked: bool) {
        for (i, num) in nums.into_iter().enumerate() {
            let place = ranked.then_some(i);
            match self.at.get(&num) {
                Some(at) => {
                    let known = &mut self.all[*at];
                    known.place = known.place.or(place);
                    known.held = known.held.or(held);
                    known.rest &= i >= POOL;
                }
                None => {
                    self.at.insert(num, self.all.len());
                    self.all.push(Candidate {
                        num,
                        place,
                        held,
                        rest: i >= POOL,
                    });
                }
            }
        }
    }

    /// How many are known to hold all of `words` words.
    pub(super) fn sure(&self, words: usize) -> usize {
        self.all.iter().filter(|c| c.held == Some(words)).count()
    }
}

/// The words as an FTS5 query: each a quoted prefix match, all required.
fn match_expression(words: &[Word]) -> String {
    let parts: Vec<String> = words
        .iter()
        .map(|w| format!("\"{}\"*", w.parts.join(" ")))
        .collect();
    parts.join(" ")
}

/// The upper bound of a prefix range: `abc` → `abd`, so `title_key >= q
/// AND title_key < upper` finds every title starting with `q` by index.
fn prefix_upper(prefix: &str) -> Option<String> {
    let mut chars: Vec<char> = prefix.chars().collect();
    while let Some(last) = chars.pop() {
        if let Some(next) = char::from_u32(last as u32 + 1) {
            chars.push(next);
            return Some(chars.into_iter().collect());
        }
    }
    None
}

/// The numbers in both lists, which are in order; `one` alone when there was
/// no list before it.
fn both(before: Option<Vec<i64>>, one: Vec<i64>) -> Vec<i64> {
    match before {
        Some(mut before) => {
            before.retain(|num| one.binary_search(num).is_ok());
            before
        }
        None => one,
    }
}

impl Index {
    /// Notes with all the words, by the beginnings of theirs: by their titles,
    /// by the pages opened lately and by their whole text.
    pub(super) fn first(
        &self,
        words: &[Word],
        typed: &str,
        filters: &Filters,
        asked: &Asked,
    ) -> Result<Candidates> {
        let all = Some(words.len());
        let most = asked.limit.max(POOL);
        let mut out = Candidates::default();
        out.add(self.titled_from(typed, filters, most)?, all, false);
        if words
            .iter()
            .all(|w| w.goes_inside() || (w.runs_on() && !w.quoted))
        {
            out.add(self.titled_with(words, filters, most)?, all, false);
        }
        out.add(self.opened(asked.recent, filters)?, None, false);
        if words.iter().any(Word::runs_on) {
            return Ok(out);
        }
        let expression = match_expression(words);
        let titled = self.ranked(&format!("title : ({expression})"), filters, most)?;
        let full = titled.len() >= POOL;
        out.add(titled, all, false);
        // No text comes before a title with all the words.
        if !full || asked.limit > POOL {
            let short = words
                .iter()
                .all(|w| w.parts.iter().all(|p| p.chars().nth(1).is_none()));
            let texts = if short && filters == &Filters::default() {
                // One letter is in nearly every note: the last changed will do.
                self.last_changed(&expression, most)?
            } else {
                self.ranked(&expression, filters, most)?
            };
            out.add(texts, all, true);
        }
        Ok(out)
    }

    /// Notes whose title is, or starts with, what was typed.
    fn titled_from(&self, typed: &str, filters: &Filters, limit: usize) -> Result<Vec<i64>> {
        let Some(upper) = prefix_upper(typed) else {
            return Ok(Vec::new());
        };
        self.nums(
            "SELECT n.num FROM notes n WHERE n.title_key >= ?1 AND n.title_key < ?2",
            vec![Box::new(typed.to_owned()), Box::new(upper)],
            filters,
            "n.title_key = ?1 DESC, length(n.title_key), n.modified DESC",
            limit,
        )
    }

    /// Notes whose title holds every word somewhere, the shortest titles first.
    fn titled_with(&self, words: &[Word], filters: &Filters, limit: usize) -> Result<Vec<i64>> {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let mut tests = Vec::new();
        for word in words {
            params.push(Box::new(word.text.to_lowercase()));
            tests.push(format!("instr(title_key, ?{}) > 0", params.len()));
        }
        // The titles alone are read from their own index, which is small.
        let sql = format!(
            "SELECT n.num FROM notes n WHERE n.num IN (SELECT num FROM notes INDEXED BY notes_title WHERE {})",
            tests.join(" AND ")
        );
        self.nums(
            &sql,
            params,
            filters,
            "length(n.title_key), n.modified DESC",
            limit,
        )
    }

    /// The pages opened lately, whatever they hold.
    fn opened(&self, recent: &[String], filters: &Filters) -> Result<Vec<i64>> {
        let recent = &recent[..recent.len().min(MOST_RECENT)];
        if recent.is_empty() {
            return Ok(Vec::new());
        }
        let paths = serde_json::to_string(recent).unwrap_or_else(|_| "[]".into());
        self.nums(
            "SELECT n.num FROM notes n WHERE n.path IN (SELECT value FROM json_each(?1))",
            vec![Box::new(paths)],
            filters,
            "n.num",
            MOST_RECENT,
        )
    }

    /// Notes `expression` finds, ranked by BM25 with titles weighted ten
    /// times the body.
    fn ranked(&self, expression: &str, filters: &Filters, limit: usize) -> Result<Vec<i64>> {
        if filters != &Filters::default() {
            return self.nums(
                "SELECT n.num FROM fts JOIN notes n ON n.num = fts.rowid WHERE fts MATCH ?1",
                vec![Box::new(expression.to_owned())],
                filters,
                "bm25(fts, 10.0, 1.0)",
                limit,
            );
        }
        // Ranked inside FTS5, which reads only the notes it gives.
        self.matching(expression, "rank", limit)
    }

    /// Notes `expression` finds, the last changed first.
    fn last_changed(&self, expression: &str, limit: usize) -> Result<Vec<i64>> {
        self.matching(expression, "rowid DESC", limit)
    }

    /// Notes `expression` finds in the order FTS5 gives them, templates
    /// dropped after.
    fn matching(&self, expression: &str, order: &str, limit: usize) -> Result<Vec<i64>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT n.num, n.kind FROM (SELECT rowid AS num FROM fts WHERE fts MATCH ?1 ORDER BY {order} LIMIT ?2) f
             CROSS JOIN notes n ON n.num = f.num"
        ))?;
        let most = limit.saturating_add(8).min(i64::MAX as usize) as i64;
        let rows = stmt.query_map(rusqlite::params![expression, most], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (num, kind) = row?;
            if kind != "template" && kind != crate::note::AI_ACTION {
                out.push(num);
            }
        }
        out.truncate(limit);
        Ok(out)
    }

    /// The numbers `sql` finds that pass the filters.
    fn nums(
        &self,
        sql: &str,
        mut params: Vec<Box<dyn ToSql>>,
        filters: &Filters,
        order: &str,
        limit: usize,
    ) -> Result<Vec<i64>> {
        let filter = filter_sql(filters, &mut params);
        params.push(Box::new(limit.min(i64::MAX as usize) as i64));
        let sql = format!("{sql}{filter} ORDER BY {order} LIMIT ?{}", params.len());
        let mut stmt = self.conn.prepare_cached(&sql)?;
        let refs: Vec<&dyn ToSql> = params.iter().map(|p| p.as_ref()).collect();
        let rows = stmt.query_map(refs.as_slice(), |r| r.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// The numbers of the notes with a word that begins with `part`, is one of
    /// `inside`, or stands in a run without spaces. In order, each once.
    fn notes_with(&self, part: &str, inside: &[&str]) -> Result<Vec<i64>> {
        let mut expression = format!("\"{part}\"*");
        for word in inside {
            expression.push_str(&format!(" OR \"{word}\""));
        }
        let mut out = self.holding(&expression)?;
        let beside = pairs::found(&self.conn, &pairs_query(part))?;
        if !beside.is_empty() {
            out.extend(beside);
            out.sort_unstable();
            out.dedup();
        }
        Ok(out)
    }

    /// The numbers of the notes `expression` finds, in order.
    fn holding(&self, expression: &str) -> Result<Vec<i64>> {
        let mut stmt = self
            .conn
            .prepare_cached("SELECT rowid FROM fts WHERE fts MATCH ?1 ORDER BY rowid")?;
        let rows = stmt.query_map([expression], |r| r.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Whether any note has a word that begins with `part`.
    pub(super) fn known(&self, part: &str) -> Result<bool> {
        let mut stmt = self
            .conn
            .prepare_cached("SELECT 1 FROM fts WHERE fts MATCH ?1 LIMIT 1")?;
        Ok(stmt.exists([format!("\"{part}\"*")])?
            || !pairs::found(&self.conn, &pairs_query(part))?.is_empty())
    }

    /// Adds notes that hold the words inside others, and when that is still
    /// very few, notes that hold most of them.
    pub(super) fn wider(
        &self,
        words: &[Word],
        filters: &Filters,
        limit: usize,
        known: &Words,
        out: &mut Candidates,
    ) -> Result<()> {
        let mut held: Vec<i64> = Vec::new();
        let mut quoted: Option<Vec<i64>> = None;
        for word in words {
            let with = self.with_word(word, known)?;
            held.extend(&with);
            if word.quoted {
                quoted = Some(both(quoted, with));
            }
        }
        held.sort_unstable();
        let most = limit.max(POOL);
        let with = |count: usize, out: &mut Candidates| -> Result<()> {
            let nums: Vec<i64> = held
                .chunk_by(|a, b| a == b)
                .filter(|same| same.len() == count)
                .map(|same| same[0])
                .filter(|num| quoted.as_ref().is_none_or(|q| q.binary_search(num).is_ok()))
                .collect();
            if !nums.is_empty() {
                out.add(self.newest(&nums, filters, most)?, Some(count), false);
            }
            Ok(())
        };
        with(words.len(), out)?;
        // One word in three may be missing.
        if words.len() >= 3 && out.sure(words.len()) < VERY_FEW {
            for missing in 1..=words.len() / 3 {
                with(words.len() - missing, out)?;
            }
        }
        Ok(())
    }

    /// The numbers of the notes that hold `word`, inside others too unless it
    /// was quoted. In order, each once.
    fn with_word(&self, word: &Word, known: &Words) -> Result<Vec<i64>> {
        if word.quoted && !word.runs_on() {
            return self.holding(&match_expression(std::slice::from_ref(word)));
        }
        let mut with: Option<Vec<i64>> = None;
        for part in &word.parts {
            let inside = if word.goes_inside() {
                known.inside(part)
            } else {
                Vec::new()
            };
            with = Some(both(with, self.notes_with(part, &inside)?));
        }
        Ok(with.unwrap_or_default())
    }

    /// Those of `nums` that pass the filters, the last changed first.
    fn newest(&self, nums: &[i64], filters: &Filters, limit: usize) -> Result<Vec<i64>> {
        let nums = serde_json::to_string(nums).unwrap_or_else(|_| "[]".into());
        self.nums(
            "SELECT n.num FROM notes n WHERE n.num IN (SELECT value FROM json_each(?1))",
            vec![Box::new(nums)],
            filters,
            "n.modified DESC",
            limit,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::super::filters::read_query;
    use super::*;

    #[test]
    fn makes_the_match_expression_from_the_words() {
        let (words, filters) = read_query("type:card \"old notes\" diff");
        assert_eq!(filters.kind.as_deref(), Some("card"));
        let words: Vec<Word> = words
            .iter()
            .filter_map(|w| Word::of(&w.text, w.quoted))
            .collect();
        assert_eq!(match_expression(&words), "\"old notes\"* \"diff\"*");
        assert_eq!(Word::of("(\"*)", false), None);
    }
}
