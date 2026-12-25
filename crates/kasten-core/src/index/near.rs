//! Finding by words remembered only in part: the notes that hold most of the
//! words when hardly any holds them all, and the word that was meant by one
//! no note holds. Both are asked only after the plain search found little.

use std::collections::HashMap;

use rusqlite::ToSql;

use super::Index;
use super::filters::{filter_sql, parse_query};
use super::related::{STOP, fold};
use super::search::{match_expression, prefix_upper};
use crate::error::Result;
use crate::search::Hit;

/// Notes looked at for how many of the words they hold.
const LOOKED_AT: usize = 60;

/// The words that tell one note from another: not "that" or "of", unless
/// there is nothing else.
pub(crate) fn telling(words: &[String]) -> Vec<String> {
    let tells = |w: &&String| {
        let short = w.chars().count() < 3 && w.chars().all(|c| c.is_ascii_alphabetic());
        !short && !STOP.contains(&fold(&w.to_lowercase()).as_str())
    };
    let telling: Vec<String> = words.iter().filter(tells).cloned().collect();
    if telling.is_empty() {
        words.to_vec()
    } else {
        telling
    }
}

/// How many of `count` telling words a note must hold: with two or three,
/// one may be wrong; with six, two.
fn enough(count: usize) -> usize {
    count - (count / 3).max(1).min(count.saturating_sub(1))
}

/// How many letters must be changed, added, left out or swapped with their
/// neighbour to turn `word` into the beginning of `term`; None above `most`.
fn edits_to_beginning(word: &[char], term: &[char], most: usize) -> Option<usize> {
    let mut before: Vec<usize> = Vec::new();
    let mut last: Vec<usize> = (0..=term.len()).collect();
    for (i, w) in word.iter().enumerate() {
        let mut row = vec![i + 1];
        for (j, t) in term.iter().enumerate() {
            let mut best = (last[j] + usize::from(w != t))
                .min(last[j + 1] + 1)
                .min(row[j] + 1);
            if i > 0 && j > 0 && *w == term[j - 1] && word[i - 1] == *t {
                best = best.min(before[j - 1] + 1);
            }
            row.push(best);
        }
        if row.iter().min().is_some_and(|least| *least > most) {
            return None;
        }
        before = std::mem::replace(&mut last, row);
    }
    last.into_iter().min().filter(|edits| *edits <= most)
}

impl Index {
    /// The notes that hold most of the words of `query`, not all, the best
    /// first. Words that say little ("that", "about") are not counted.
    pub fn search_near(&self, query: &str, limit: usize) -> Result<Vec<Hit>> {
        let (words, filters) = parse_query(query);
        let mut telling: Vec<String> = telling(&words)
            .iter()
            .filter_map(|w| match_expression(std::slice::from_ref(w)))
            .collect();
        telling.sort();
        telling.dedup();
        if telling.is_empty() || words.len() < 2 {
            return Ok(Vec::new());
        }
        let mut params: Vec<Box<dyn ToSql>> = vec![Box::new(telling.join(" OR "))];
        let filter = filter_sql(&filters, &mut params);
        params.push(Box::new(LOOKED_AT as i64));
        let sql = format!(
            "SELECT n.num, n.path, n.title, n.icon, snippet(fts, 1, '', '', '…', 14) FROM fts JOIN notes n ON n.num = fts.rowid
             WHERE fts MATCH ?1 AND n.kind NOT IN ('template', 'ai-action'){filter} ORDER BY bm25(fts, 10.0, 1.0) LIMIT ?{}",
            params.len()
        );
        let mut stmt = self.conn.prepare_cached(&sql)?;
        let refs: Vec<&dyn ToSql> = params.iter().map(|p| p.as_ref()).collect();
        let found: Vec<(i64, Hit)> = stmt
            .query_map(refs.as_slice(), |r| {
                Ok((
                    r.get(0)?,
                    Hit {
                        path: r.get(1)?,
                        title: r.get(2)?,
                        icon: r.get(3)?,
                        snippet: r.get(4)?,
                        score: 0,
                    },
                ))
            })?
            .collect::<std::result::Result<_, _>>()?;

        let mut held: HashMap<i64, usize> = HashMap::new();
        let mut holds = self
            .conn
            .prepare_cached("SELECT 1 FROM fts WHERE fts MATCH ?1 AND rowid = ?2")?;
        for word in &telling {
            for (num, _) in &found {
                if holds.exists(rusqlite::params![word, num])? {
                    *held.entry(*num).or_default() += 1;
                }
            }
        }
        let least = enough(telling.len());
        let mut near: Vec<(usize, Hit)> = found
            .into_iter()
            .map(|(num, hit)| (held.get(&num).copied().unwrap_or(0), hit))
            .filter(|(count, _)| *count >= least)
            .collect();
        // Those with more of the words first; within a count, as they were ranked.
        near.sort_by_key(|(count, _)| std::cmp::Reverse(*count));
        near.truncate(limit);
        let total = near.len();
        Ok(near
            .into_iter()
            .enumerate()
            .map(|(i, (_, hit))| Hit {
                score: (total - i) as u32,
                ..hit
            })
            .collect())
    }

    /// `query` with each word that no note holds put right by the nearest one
    /// some note does; None when there is nothing to put right.
    pub fn meant(&self, query: &str) -> Result<Option<String>> {
        // A quoted phrase is meant as it stands.
        if query.contains('"') {
            return Ok(None);
        }
        let (words, _) = parse_query(query);
        let mut put_right = HashMap::new();
        for word in &words {
            if let Some(term) = self.nearest_term(word)? {
                put_right.insert(word.as_str(), term);
            }
        }
        if put_right.is_empty() {
            return Ok(None);
        }
        let parts: Vec<&str> = query
            .split_whitespace()
            .map(|part| put_right.get(part).map_or(part, String::as_str))
            .collect();
        Ok(Some(parts.join(" ")))
    }

    /// The word of the vault nearest to one that no word in it begins with.
    fn nearest_term(&self, word: &str) -> Result<Option<String>> {
        let word = fold(&word.to_lowercase());
        let letters: Vec<char> = word.chars().collect();
        // A short word is near too many others, and a number is not misspelt.
        if letters.len() < 4 || !letters.iter().all(|c| c.is_alphabetic()) {
            return Ok(None);
        }
        let most = if letters.len() < 8 { 1 } else { 2 };
        self.conn.execute_batch(
            "CREATE VIRTUAL TABLE IF NOT EXISTS temp.terms USING fts5vocab('main', 'fts', 'row');",
        )?;
        let upper = prefix_upper(&word).unwrap_or_default();
        let known = self
            .conn
            .prepare_cached("SELECT 1 FROM temp.terms WHERE term >= ?1 AND term < ?2 LIMIT 1")?
            .exists([&word, &upper])?;
        if known {
            return Ok(None);
        }
        let mut stmt = self
            .conn
            .prepare_cached("SELECT term, doc FROM temp.terms WHERE length(term) >= ?1")?;
        let mut rows = stmt.query([(letters.len() - most) as i64])?;
        let mut best: Option<((usize, usize, i64), String)> = None;
        while let Some(row) = rows.next()? {
            let term = row.get_ref(0)?.as_str().unwrap_or_default();
            let its: Vec<char> = term.chars().collect();
            let Some(edits) = edits_to_beginning(&letters, &its, most) else {
                continue;
            };
            let rank = (
                edits,
                its.len().abs_diff(letters.len()),
                -row.get::<_, i64>(1)?,
            );
            if best.as_ref().is_none_or(|(before, _)| rank < *before) {
                best = Some((rank, term.to_owned()));
            }
        }
        Ok(best.map(|(_, term)| term))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_the_edits_to_the_beginning_of_a_word() {
        let edits = |a: &str, b: &str| {
            let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
            edits_to_beginning(&a, &b, 2)
        };
        assert_eq!(edits("mthod", "method"), Some(1));
        assert_eq!(edits("metohd", "method"), Some(1));
        assert_eq!(edits("zetelk", "zettelkasten"), Some(1));
        assert_eq!(edits("method", "method"), Some(0));
        assert_eq!(edits("banana", "method"), None);
    }

    #[test]
    fn asks_for_most_of_the_words() {
        assert_eq!([1, 2, 3, 4, 5, 6].map(enough), [1, 1, 2, 3, 4, 4]);
    }
}
