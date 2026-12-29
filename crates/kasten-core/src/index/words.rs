//! The vault's words, kept in memory: words that hold what was typed inside
//! them, and the nearest ones to a word no note has. They are read from the
//! index's own word list, a little at a time, so nothing more is on the disk;
//! notes changed since are read again when a search needs them.

use std::cmp::Reverse;
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use rusqlite::{Connection, OptionalExtension};

use super::fold::{fold, runs_on, words};
use crate::error::Result;

/// Words longer than this are keys and addresses, not words.
const LONGEST: usize = 64;
/// The most words asked for in place of a part of them.
const MOST_INSIDE: usize = 48;
/// Notes changed since that are read at once; past them the list is made anew.
const CATCH_UP: usize = 40;
/// Words of changed notes kept beside the list before it is made anew.
const MOST_FRESH: usize = 4000;
/// How old a list may be once notes have changed.
const OLD: Duration = Duration::from_secs(600);

/// Words in order, in one text with a line for each, and how many notes hold each.
#[derive(Default)]
struct List {
    text: String,
    starts: Vec<u32>,
    notes: Vec<u32>,
    letters: Vec<u64>,
}

impl List {
    fn push(&mut self, word: &str, notes: u32) {
        self.starts.push(self.text.len() as u32);
        self.notes.push(notes);
        self.letters.push(letters_of(word));
        self.text.push_str(word);
        self.text.push('\n');
    }

    fn word(&self, i: usize) -> &str {
        let end = self
            .starts
            .get(i + 1)
            .map_or(self.text.len(), |next| *next as usize);
        &self.text[self.starts[i] as usize..end - 1]
    }

    fn has(&self, word: &str) -> bool {
        let mut from = 0;
        let mut to = self.starts.len();
        while from < to {
            let mid = (from + to) / 2;
            match self.word(mid).cmp(word) {
                std::cmp::Ordering::Equal => return true,
                std::cmp::Ordering::Less => from = mid + 1,
                std::cmp::Ordering::Greater => to = mid,
            }
        }
        false
    }
}

/// The newest row of the index, which tells whether notes changed.
type Top = Option<(i64, i64)>;

#[derive(Default)]
pub(super) struct Words {
    list: List,
    /// All of the vault's words are in `list`.
    whole: bool,
    /// The list that takes its place, while it is read.
    next: Option<List>,
    /// The last word read into the list being made.
    after: String,
    /// The newest row when that list was begun.
    begun: Top,
    /// Up to where changed notes were read.
    seen: Top,
    made: Option<Instant>,
    /// Words of notes changed since the list was made, that are not in it.
    fresh: BTreeMap<String, u32>,
    /// Too much changed to read note by note.
    behind: bool,
}

fn top(conn: &Connection) -> Result<Top> {
    Ok(conn
        .prepare_cached("SELECT num, modified FROM notes ORDER BY num DESC LIMIT 1")?
        .query_row([], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

/// Whether a word is worth keeping: numbers say nothing by their digits, and
/// runs of letters without spaces are found by their pairs.
fn kept(word: &str) -> bool {
    word.len() <= LONGEST && !word.bytes().all(|b| b.is_ascii_digit()) && !word.contains(runs_on)
}

impl Words {
    /// Whether every word of the vault is known.
    pub fn whole(&self) -> bool {
        self.whole
    }

    /// Whether the list must be read, or read again.
    fn due(&self) -> bool {
        !self.whole
            || self.behind
            || self.fresh.len() > MOST_FRESH
            || (self.seen != self.begun && self.made.is_none_or(|made| made.elapsed() > OLD))
    }

    /// Reads on in the word list, for about `time`, or to its end. Returns
    /// whether more is left.
    pub fn read(&mut self, conn: &Connection, time: Option<Duration>) -> Result<bool> {
        self.catch_up(conn)?;
        if !self.due() {
            return Ok(false);
        }
        if self.after.is_empty() {
            self.begun = top(conn)?;
            self.next = self.whole.then(List::default);
        }
        let started = Instant::now();
        // It holds nothing: it only shows the words the index has.
        conn.execute_batch(
            "CREATE VIRTUAL TABLE IF NOT EXISTS temp.vault_words USING fts5vocab(main, fts, 'row')",
        )?;
        let mut stmt = conn.prepare_cached(
            "SELECT term, doc FROM temp.vault_words WHERE term > ?1 ORDER BY term",
        )?;
        let mut rows = stmt.query([&self.after])?;
        let list = self.next.as_mut().unwrap_or(&mut self.list);
        let mut read = 0;
        while let Some(row) = rows.next()? {
            let word = row.get_ref(0)?.as_str().unwrap_or_default();
            if kept(word) {
                list.push(word, row.get(1)?);
            }
            read += 1;
            if read % 64 == 0 && time.is_some_and(|time| started.elapsed() > time) {
                self.after = word.to_owned();
                return Ok(true);
            }
        }
        if let Some(next) = self.next.take() {
            self.list = next;
        }
        self.after.clear();
        self.fresh.clear();
        self.whole = true;
        self.behind = false;
        self.seen = self.begun;
        self.made = Some(Instant::now());
        self.catch_up(conn)?;
        Ok(false)
    }

    /// Takes the words of notes changed since the last look, by any program:
    /// a changed note is put back at the end of the index.
    pub fn catch_up(&mut self, conn: &Connection) -> Result<()> {
        if !self.whole {
            return Ok(());
        }
        let now = top(conn)?;
        if now == self.seen {
            return Ok(());
        }
        let from = self.seen.map_or(0, |seen| seen.0);
        self.behind |= now.is_none_or(|now| now.0 < from);
        self.seen = now;
        let mut stmt = conn.prepare_cached(
            "SELECT title || ' ' || body FROM fts WHERE rowid >= ?1 ORDER BY rowid DESC LIMIT ?2",
        )?;
        let mut rows = stmt.query([from, CATCH_UP as i64 + 1])?;
        let mut read = 0;
        while let Some(row) = rows.next()? {
            read += 1;
            if read > CATCH_UP {
                self.behind = true;
                break;
            }
            let text = fold(row.get_ref(0)?.as_str().unwrap_or_default());
            for word in words(&text) {
                if kept(word) && !self.list.has(word) && !self.fresh.contains_key(word) {
                    self.fresh.insert(word.to_owned(), 1);
                }
            }
        }
        Ok(())
    }

    /// Words that hold `part` after their start, those of most notes first.
    pub fn inside(&self, part: &str) -> Vec<&str> {
        let mut found: Vec<(u32, &str)> = Vec::new();
        let mut last = usize::MAX;
        for (at, _) in self.list.text.match_indices(part) {
            let i = self.list.starts.partition_point(|s| *s as usize <= at) - 1;
            if i != last && self.list.starts[i] as usize != at {
                found.push((self.list.notes[i], self.list.word(i)));
            }
            last = i;
        }
        for (word, notes) in &self.fresh {
            if word.find(part).is_some_and(|at| at > 0) {
                found.push((*notes, word));
            }
        }
        found.sort_by_key(|(notes, word)| (Reverse(*notes), word.len()));
        found.truncate(MOST_INSIDE);
        found.into_iter().map(|(_, word)| word).collect()
    }

    /// The word nearest to `typed`: the fewest wrong letters, the first letter
    /// right, in the most notes. With `open` the word may still be being
    /// typed, so `zetelk` is near `zettelkasten`.
    pub fn nearest(&self, typed: &str, open: bool) -> Option<&str> {
        let wanted: Vec<char> = typed.chars().collect();
        let most = match wanted.len() {
            0..4 => return None,
            4..8 => 1,
            _ => 2,
        };
        let open = open && wanted.len() >= 6;
        let mask = letters_of(typed);
        let mut best: Option<(Farness, &str)> = None;
        let mut look = |word, notes, letters: u64| {
            // Each mistake changes at most one letter, so most words are out at once.
            if (mask & !letters).count_ones() as usize > most
                || (!open && (letters & !mask).count_ones() as usize > most)
            {
                return;
            }
            let Some((edits, begun)) = edits(&wanted, word, most, open) else {
                return;
            };
            let first = !word.starts_with(wanted[0]);
            let key = (edits, begun, first, Reverse(notes));
            if best.as_ref().is_none_or(|(least, _)| key < *least) {
                best = Some((key, word));
            }
        };
        for i in 0..self.list.starts.len() {
            look(self.list.word(i), self.list.notes[i], self.list.letters[i]);
        }
        for (word, notes) in &self.fresh {
            look(word, *notes, letters_of(word));
        }
        best.map(|(_, word)| word)
    }
}

/// How far a word is from what was typed, the nearest first: its mistakes,
/// whether only its beginning was compared, whether its first letter is
/// another, and how many notes hold it.
type Farness = (usize, bool, bool, Reverse<u32>);

/// Which letters a word has, one bit for each (rarer ones share theirs).
fn letters_of(word: &str) -> u64 {
    word.chars().fold(0, |mask, c| {
        mask | 1
            << match c {
                'a'..='z' => c as u32 - 'a' as u32,
                _ => 26 + c as u32 % 38,
            }
    })
}

/// How many mistakes turn `word` into `typed` (a letter too many, missing or
/// wrong, or two that changed places), if at most `most`; and whether only the
/// beginning of `word` was compared, which `open` allows.
fn edits(typed: &[char], word: &str, most: usize, open: bool) -> Option<(usize, bool)> {
    let word: Vec<char> = word.chars().take(typed.len() + most + 1).collect();
    if word.len() + most < typed.len() || (!open && word.len() > typed.len() + most) {
        return None;
    }
    let mut rows = vec![vec![0; word.len() + 1]; typed.len() + 1];
    rows[0] = (0..=word.len()).collect();
    for i in 1..=typed.len() {
        rows[i][0] = i;
        let mut least = i;
        for j in 1..=word.len() {
            let wrong = usize::from(typed[i - 1] != word[j - 1]);
            let mut n = (rows[i - 1][j - 1] + wrong)
                .min(rows[i - 1][j] + 1)
                .min(rows[i][j - 1] + 1);
            if i > 1 && j > 1 && typed[i - 1] == word[j - 2] && typed[i - 2] == word[j - 1] {
                n = n.min(rows[i - 2][j - 2] + 1);
            }
            rows[i][j] = n;
            least = least.min(n);
        }
        if least > most {
            return None;
        }
    }
    let last = &rows[typed.len()];
    let whole = last[word.len()];
    if whole <= most && word.len() <= typed.len() + most {
        return Some((whole, false));
    }
    let begun = last.iter().copied().min().unwrap_or(whole);
    (open && begun <= most).then_some((begun, true))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(of: &[(&str, u32)]) -> Words {
        let mut words = Words::default();
        let mut sorted = of.to_vec();
        sorted.sort_unstable();
        for (word, notes) in sorted {
            words.list.push(word, notes);
        }
        words.fresh.insert("workflows".to_owned(), 1);
        words
    }

    #[test]
    fn finds_words_that_hold_a_part() {
        let words = list(&[
            ("flow", 9),
            ("kastenflow", 3),
            ("overflowing", 5),
            ("low", 1),
        ]);
        assert_eq!(
            words.inside("flow"),
            ["overflowing", "kastenflow", "workflows"]
        );
        assert!(words.list.has("low") && !words.list.has("lo"));
    }

    #[test]
    fn finds_the_nearest_word() {
        let words = list(&[
            ("model", 5),
            ("modes", 1),
            ("yodel", 90),
            ("zettelkasten", 2),
            ("photograph", 1),
        ]);
        // Two letters that changed places are one mistake.
        assert_eq!(words.nearest("modle", false), Some("model"));
        assert_eq!(words.nearest("nodel", false), Some("yodel"));
        assert_eq!(words.nearest("modex", false), Some("model"));
        // Two mistakes from eight letters on, one before.
        assert_eq!(words.nearest("fotograph", false), Some("photograph"));
        assert_eq!(words.nearest("maddel", false), None);
        assert_eq!(words.nearest("mdl", false), None);
        // A word still being typed.
        assert_eq!(words.nearest("zetelk", true), Some("zettelkasten"));
        assert_eq!(words.nearest("zetelk", false), None);
    }
}
