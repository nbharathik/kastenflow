//! The order of what a search found: a title that is what was typed, a title
//! that starts with it, titles with all the words, then headings, then text.
//! Pages changed or opened lately come a little higher among their like. Only
//! a bounded number of notes is put in order, whatever the vault holds.

use std::collections::HashMap;

use rusqlite::ToSql;

use super::Index;
use super::filters::{Filters, filter_sql};
use super::fold::{Folded, fold, in_word};
use super::gather::{Candidate, Candidates, POOL};
use super::look::{Spot, Word, closest, held, inside_of, marks, spots};
use super::search::{Asked, Match};
use super::snippet::{headings, snippet};
use crate::error::Result;
use crate::search::Found;

/// How much of a note is read to place it. Past it only the notes that are
/// shown are read.
const READ: i64 = 60_000;
/// Notes read from the index at once.
const AT_ONCE: usize = 200;
const DAY: u64 = 86_400_000;

/// A note as the index keeps it.
struct Row {
    num: i64,
    modified: u64,
    excerpt: String,
    found: Found,
    body: String,
    /// `body` is only its beginning.
    cut: bool,
}

/// A note, and where the words stand in it.
struct Looked {
    row: Row,
    folded: String,
    inside: Vec<bool>,
    spots: Vec<Spot>,
    /// It is called what was typed.
    exact: bool,
    near: bool,
    points: f64,
}

/// `part` of `whole`, at most 1.
fn share(part: usize, whole: usize) -> f64 {
    part.min(whole) as f64 / whole.max(1) as f64
}

/// How well a title fits: 600 when it starts with what was typed, 500 with
/// all of it as whole words, 400 with their beginnings, 300 inside others.
fn title_points(title: &str, typed: &str, words: &[Word], inside: &[bool]) -> f64 {
    let spots = spots(title, words, inside);
    let have = held(&spots, words.len());
    let short = 40.0 * share(typed.len(), title.len());
    if title.starts_with(typed) {
        return 600.0 + short;
    }
    if have < words.len() {
        return 150.0 * share(have, words.len());
    }
    let every = |test: fn(&Spot) -> bool| {
        (0..words.len()).all(|w| spots.iter().any(|s| s.word == w && test(s)))
    };
    let base = if every(|s| s.begins && s.ends) {
        500.0
    } else if every(|s| s.begins) {
        400.0
    } else {
        300.0
    };
    base + short
}

/// How well the text fits: a heading with all the words, and words that stand
/// close together.
fn text_points(folded: &str, spots: &[Spot], words: usize) -> f64 {
    if spots.is_empty() {
        return 0.0;
    }
    let mut heading = 0;
    for (_, from, to) in headings(folded) {
        let first = spots.partition_point(|s| s.at < from);
        let last = spots.partition_point(|s| s.at < to);
        if first < last {
            heading = heading.max(held(&spots[first..last], words));
        }
    }
    let headed = if heading == words {
        200.0
    } else {
        60.0 * share(heading, words)
    };
    let close = match closest(spots, words) {
        Some([first, .., last]) => 60.0 * (1.0 - share(last.end - first.at, 400)),
        _ => 0.0,
    };
    headed + close
}

/// What a page changed or opened lately gets: never enough to pass a better
/// kind of match by itself.
fn lately(modified: u64, now: u64, opened: Option<usize>) -> f64 {
    let changed = match now.saturating_sub(modified) / DAY {
        0 => 30.0,
        1..=7 => 20.0,
        8..=31 => 10.0,
        _ => 0.0,
    };
    changed + opened.map_or(0.0, |at| 60.0 - 4.0 * at.min(12) as f64)
}

impl Index {
    /// The rows with these numbers, in no order.
    fn rows(&self, nums: &[i64], whole: bool) -> Result<Vec<Row>> {
        let nums = serde_json::to_string(nums).unwrap_or_else(|_| "[]".into());
        let mut stmt = self.conn.prepare_cached(
            "SELECT n.num, n.path, n.title, n.icon, n.kind, n.project, n.modified, n.excerpt, n.size,
                    CASE WHEN n.size > ?2 THEN substr(f.body, 1, ?2) ELSE f.body END
             FROM notes n JOIN fts f ON f.rowid = n.num
             WHERE n.num IN (SELECT value FROM json_each(?1))",
        )?;
        let most = if whole { i64::MAX } else { READ };
        let rows = stmt.query_map(rusqlite::params![nums, most], |r| {
            Ok(Row {
                num: r.get(0)?,
                modified: r.get::<_, i64>(6)? as u64,
                excerpt: r.get(7)?,
                found: Found {
                    path: r.get(1)?,
                    title: r.get(2)?,
                    icon: r.get(3)?,
                    kind: r.get(4)?,
                    project: r.get(5)?,
                    ..Found::default()
                },
                body: r.get(9)?,
                cut: r.get::<_, i64>(8)? > most,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// The best `asked.limit` of what was found, with what to show of each.
    pub(super) fn in_order(
        &self,
        found: Candidates,
        words: &[Word],
        typed: &str,
        asked: &Asked,
    ) -> Result<Vec<Match>> {
        let typed = fold(typed);
        let now = crate::time::Instant::now().millis;
        let (placed, rest): (Vec<Candidate>, Vec<Candidate>) =
            found.all.into_iter().partition(|c| !c.rest);
        let mut looked = Vec::with_capacity(placed.len());
        for some in placed.chunks(AT_ONCE) {
            let nums: Vec<i64> = some.iter().map(|c| c.num).collect();
            let by: HashMap<i64, &Candidate> = some.iter().map(|c| (c.num, c)).collect();
            for row in self.rows(&nums, false)? {
                let Some(candidate) = by.get(&row.num) else {
                    continue;
                };
                looked.extend(look(row, candidate, words, &typed, now, asked.recent));
            }
        }
        looked.sort_by(|a, b| {
            (b.exact, !b.near)
                .cmp(&(a.exact, !a.near))
                .then(b.points.total_cmp(&a.points))
                .then(b.row.modified.cmp(&a.row.modified))
                .then_with(|| a.row.found.path.cmp(&b.row.found.path))
        });
        let near = looked.split_off(looked.partition_point(|l| !l.near));
        let mut out: Vec<Match> = Vec::new();
        for one in looked.into_iter().take(asked.limit) {
            out.push(self.with_marks(one, words)?);
        }
        // What was found past those that were put in order, as it was found.
        let (rest, rest_near): (Vec<Candidate>, Vec<Candidate>) =
            rest.into_iter().partition(|c| c.held == Some(words.len()));
        self.add_rest(&rest, words, &typed, asked, &mut out)?;
        for one in near.into_iter().take(asked.limit.saturating_sub(out.len())) {
            out.push(self.with_marks(one, words)?);
        }
        self.add_rest(&rest_near, words, &typed, asked, &mut out)?;
        Ok(out)
    }

    fn add_rest(
        &self,
        rest: &[Candidate],
        words: &[Word],
        typed: &str,
        asked: &Asked,
        out: &mut Vec<Match>,
    ) -> Result<()> {
        let wanted = asked.limit.saturating_sub(out.len()).min(rest.len());
        for some in rest[..wanted].chunks(AT_ONCE) {
            let nums: Vec<i64> = some.iter().map(|c| c.num).collect();
            let mut rows: HashMap<i64, Row> = self
                .rows(&nums, false)?
                .into_iter()
                .map(|row| (row.num, row))
                .collect();
            for candidate in some {
                if let Some(row) = rows.remove(&candidate.num)
                    && let Some(one) = look(row, candidate, words, typed, 0, &[])
                {
                    out.push(self.with_marks(one, words)?);
                }
            }
        }
        Ok(())
    }

    /// The note as it is shown, with what to light.
    fn with_marks(&self, mut one: Looked, words: &[Word]) -> Result<Match> {
        // The words may stand past what was read of a very long note.
        if one.row.cut
            && held(&one.spots, words.len()) < words.len()
            && let Some(whole) = self.rows(&[one.row.num], true)?.pop()
        {
            one.folded = fold(&whole.body);
            one.inside = inside_of(&[&fold(&whole.found.title), &one.folded], words);
            one.spots = spots(&one.folded, words, &one.inside);
            one.row = whole;
        }
        let place = snippet(&one.row.body, &one.folded, &one.spots, words, &one.inside);
        let mut found = one.row.found;
        found.title_marks = marks(&found.title, words, &one.inside);
        found.snippet = place.text;
        found.snippet_marks = place.marks;
        found.heading = place.heading;
        found.near = one.near;
        Ok(Match {
            found,
            excerpt: one.row.excerpt,
        })
    }

    /// Only filters, no words: the newest matching notes.
    pub(super) fn filtered(&self, filters: &Filters, limit: usize) -> Result<Vec<Match>> {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let filter = filter_sql(filters, &mut params);
        params.push(Box::new(limit.min(i64::MAX as usize) as i64));
        let sql = format!(
            "SELECT n.path, n.title, n.icon, n.kind, n.project, n.excerpt FROM notes n WHERE 1 = 1{filter} ORDER BY n.modified DESC LIMIT ?{}",
            params.len()
        );
        let mut stmt = self.conn.prepare_cached(&sql)?;
        let refs: Vec<&dyn ToSql> = params.iter().map(|p| p.as_ref()).collect();
        let rows = stmt.query_map(refs.as_slice(), |r| {
            let excerpt: String = r.get(5)?;
            Ok(Match {
                found: Found {
                    path: r.get(0)?,
                    title: r.get(1)?,
                    icon: r.get(2)?,
                    kind: r.get(3)?,
                    project: r.get(4)?,
                    snippet: excerpt.clone(),
                    ..Found::default()
                },
                excerpt,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }
}

/// Finds the words in a note and says how well it fits; None when it turns
/// out not to hold them all.
fn look(
    row: Row,
    candidate: &Candidate,
    words: &[Word],
    typed: &str,
    now: u64,
    recent: &[String],
) -> Option<Looked> {
    let title = fold(row.found.title.trim());
    let folded = fold(&row.body);
    let inside = inside_of(&[&title, &folded], words);
    let spots = spots(&folded, words, &inside);
    let all = words.len();
    let seen = || {
        let named = super::look::spots(&title, words, &inside);
        let both: Vec<Spot> = named.into_iter().chain(spots.iter().copied()).collect();
        held(&both, all)
    };
    let holds = match candidate.held {
        // The pairs of a longer word may stand apart in a note.
        Some(count) if !row.cut && words.iter().any(Word::runs_on) => {
            let seen = seen();
            if seen < count {
                return None;
            }
            count
        }
        Some(count) => count,
        None if seen() < all => return None,
        None => all,
    };
    let exact = title == typed;
    let near = holds < all && !exact;
    let mut points = title_points(&title, typed, words, &inside);
    points += text_points(&folded, &spots, all);
    points += candidate
        .place
        .map_or(0.0, |at| 80.0 * (1.0 - share(at, POOL)));
    if near {
        points += 1000.0 * share(holds, all);
    }
    let opened = recent.iter().position(|path| *path == row.found.path);
    points += lately(row.modified, now, opened);
    Some(Looked {
        row,
        folded,
        inside,
        spots,
        exact,
        near,
        points,
    })
}

/// `query` with the words that were put right written as `found` writes them:
/// the index knows them without their accents.
pub(super) fn as_written(query: String, words: &[Word], found: &Found) -> String {
    let mut out = query;
    for word in words {
        for text in [&found.title, &found.snippet] {
            let folded = Folded::of(text);
            let alone = |spot: &&Spot| spot.begins && spot.ends;
            let none = vec![false; 1];
            let spots = spots(&folded.text, std::slice::from_ref(word), &none);
            if let Some(spot) = spots.iter().find(alone) {
                let written = text[folded.byte(spot.at)..folded.byte(spot.end)].to_lowercase();
                if written != word.text && !written.contains(|c| !in_word(c)) {
                    out = super::search::put_in(&out, &word.text, &written);
                }
                break;
            }
        }
    }
    out
}
