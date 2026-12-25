//! The words on boards and in diagrams, kept beside the notes' own index:
//! one row for each sticky, section, link, connection or box that says
//! something, so a hit leads to that very thing. A file is read again when
//! its time or size is not what it was, so nothing has to tell this index of
//! a change, and losing it costs one slower search.

use std::collections::HashMap;

use rusqlite::{Connection, params};

use super::Index;
use crate::error::Result;
use crate::vault::FileStat;

/// Added after schema 7 without a new version, as an index made earlier gains
/// these tables in place. `first` and `last` are the rows a file has in `things`,
/// which are written together, so they go again without a look at all the others.
const TABLES: &str = "
CREATE TABLE IF NOT EXISTS thing_files (path TEXT PRIMARY KEY, title TEXT NOT NULL, modified INTEGER NOT NULL, size INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS things USING fts5(words, path UNINDEXED, node UNINDEXED, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
";

/// Something on a board or in a diagram that says something.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Thing {
    /// What to go to: the node's or the cell's id; empty for the file's own title.
    pub node: String,
    pub words: String,
}

/// A file as it was read: its title and what is on it.
pub(crate) struct ThingsIn {
    pub stat: FileStat,
    pub title: String,
    pub things: Vec<Thing>,
}

/// A row that matches.
pub(crate) struct ThingRow {
    pub path: String,
    pub title: String,
    pub node: String,
    pub snippet: String,
}

pub(super) fn set_up(conn: &Connection) -> Result<()> {
    Ok(conn.execute_batch(TABLES)?)
}

/// The words as an FTS5 query: each a quoted prefix match, all required.
fn match_expression(words: &[String]) -> Option<String> {
    let parts: Vec<String> = words
        .iter()
        .map(|w| {
            w.split(|c: char| !c.is_alphanumeric())
                .filter(|t| !t.is_empty())
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|w| !w.is_empty())
        .map(|w| format!("\"{w}\"*"))
        .collect();
    (!parts.is_empty()).then(|| parts.join(" "))
}

impl Index {
    /// Which of `found` are not indexed as they are now. Files the walk did
    /// not find are dropped here.
    pub(crate) fn stale_things(&mut self, found: &[FileStat]) -> Result<Vec<FileStat>> {
        let mut known: HashMap<String, (i64, i64)> = {
            let mut stmt = self
                .conn
                .prepare_cached("SELECT path, modified, size FROM thing_files")?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?;
            rows.collect::<std::result::Result<_, _>>()?
        };
        let stale = found
            .iter()
            .filter(|stat| {
                known.remove(&stat.path) != Some((stat.modified as i64, stat.size as i64))
            })
            .cloned()
            .collect();
        if !known.is_empty() {
            let tx = self.conn.transaction()?;
            for path in known.keys() {
                forget(&tx, path)?;
            }
            tx.commit()?;
        }
        Ok(stale)
    }

    /// Keeps what was read from these files in place of what was known of them.
    pub(crate) fn put_things(&mut self, files: &[ThingsIn]) -> Result<()> {
        if files.is_empty() {
            return Ok(());
        }
        let tx = self.conn.transaction()?;
        for file in files {
            let path = &file.stat.path;
            forget(&tx, path)?;
            let top: i64 = tx.query_row("SELECT coalesce(max(rowid), 0) FROM things", [], |r| {
                r.get(0)
            })?;
            let mut last = top;
            let mut insert = tx.prepare_cached(
                "INSERT INTO things (rowid, words, path, node) VALUES (?1, ?2, ?3, ?4)",
            )?;
            for thing in &file.things {
                last += 1;
                insert.execute(params![last, thing.words, path, thing.node])?;
            }
            tx.execute(
                "INSERT INTO thing_files (path, title, modified, size, first, last) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    path,
                    file.title,
                    file.stat.modified as i64,
                    file.stat.size as i64,
                    top + 1,
                    last
                ],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// The things that say every one of `words`, best first. `ending` keeps to
    /// one kind of file, `under` to one folder.
    pub(crate) fn find_things(
        &self,
        words: &[String],
        ending: &str,
        under: &str,
        limit: usize,
    ) -> Result<Vec<ThingRow>> {
        let Some(expression) = match_expression(words) else {
            return Ok(Vec::new());
        };
        let mut stmt = self.conn.prepare_cached(
            "SELECT t.path, f.title, t.node, snippet(things, 0, '', '', '…', 14)
             FROM things t JOIN thing_files f ON f.path = t.path
             WHERE things MATCH ?1 AND (?2 = '' OR substr(t.path, -length(?2)) = ?2) AND lower(substr(t.path, 1, length(?3))) = lower(?3)
             ORDER BY bm25(things), t.path LIMIT ?4",
        )?;
        let rows = stmt.query_map(params![expression, ending, under, limit as i64], |r| {
            Ok(ThingRow {
                path: r.get(0)?,
                title: r.get(1)?,
                node: r.get(2)?,
                snippet: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }
}

fn forget(conn: &Connection, path: &str) -> Result<()> {
    conn.execute(
        "DELETE FROM things WHERE rowid IN (SELECT t.rowid FROM thing_files f JOIN things t ON t.rowid BETWEEN f.first AND f.last WHERE f.path = ?1)",
        [path],
    )?;
    conn.execute("DELETE FROM thing_files WHERE path = ?1", [path])?;
    Ok(())
}
