//! The file of removed text, `.kasten/cache/old-text.sqlite`. All of it can
//! be read out of history again, so a damaged one, or one of another version,
//! is emptied and filled anew.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};

use super::removed::{unspaced, words_of};
use crate::error::Result;
use crate::note::content_hash;
use crate::sqlite_file::{self, Trouble, take_trouble};

/// Goes up when what is kept, or how a text is cut, changes.
const VERSION: i64 = 1;

/// The words are kept without a second copy of the text. A row of `words`
/// whose piece is gone is never met again: numbers are not used twice.
const SCHEMA: &str = "
CREATE TABLE facts (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE queue (num INTEGER PRIMARY KEY, id TEXT NOT NULL);
CREATE TABLE pages (num INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE);
CREATE TABLE cuts (
  num INTEGER PRIMARY KEY, id TEXT NOT NULL, before TEXT NOT NULL,
  removed INTEGER NOT NULL, by TEXT, UNIQUE (id, before)
);
CREATE TABLE pieces (
  num INTEGER PRIMARY KEY AUTOINCREMENT, page INTEGER NOT NULL,
  hash TEXT NOT NULL, cut INTEGER NOT NULL, text TEXT NOT NULL,
  UNIQUE (page, hash)
);
CREATE VIRTUAL TABLE words USING fts5(
  text, content='', columnsize=0, tokenize='unicode61 remove_diacritics 2'
);";

/// A removed piece that fits a search.
pub(crate) struct Piece {
    pub path: String,
    pub text: String,
    pub commit: String,
    pub before: String,
    pub removed: u64,
    pub by: Option<String>,
}

fn set_up(conn: &Connection) -> Result<()> {
    sqlite_file::settle(conn)?;
    let version = |conn: &Connection| -> Result<i64> {
        Ok(conn.query_row("PRAGMA user_version", [], |r| r.get(0))?)
    };
    let found = version(conn)?;
    if found == VERSION {
        return Ok(());
    }
    if found != 0 {
        sqlite_file::empty(conn)?;
        sqlite_file::settle(conn)?;
    }
    conn.execute_batch("BEGIN IMMEDIATE")?;
    // Another window may have been first.
    let made = version(conn).and_then(|now| {
        if now != VERSION {
            conn.execute_batch(SCHEMA)?;
            conn.pragma_update(None, "user_version", VERSION)?;
        }
        Ok(())
    });
    conn.execute_batch(if made.is_ok() { "COMMIT" } else { "ROLLBACK" })?;
    made
}

/// Runs `run` on the file, made if need be. When it is damaged it is emptied
/// and `run` tried once more.
pub(crate) fn with<T>(path: &Path, run: impl Fn(&mut Connection) -> Result<T>) -> Result<T> {
    let mut conn = sqlite_file::connect(path)?;
    take_trouble();
    let first = set_up(&conn).and_then(|()| run(&mut conn));
    let met = take_trouble();
    if first.is_ok() || !matches!(met, Trouble::Damaged | Trouble::Refused) {
        return first;
    }
    sqlite_file::empty(&conn)?;
    set_up(&conn)?;
    run(&mut conn)
}

pub(crate) fn fact(conn: &Connection, name: &str) -> Result<Option<String>> {
    let mut found = conn.prepare_cached("SELECT value FROM facts WHERE name = ?1")?;
    Ok(found.query_row([name], |r| r.get(0)).optional()?)
}

pub(crate) fn set_fact(conn: &Connection, name: &str, value: &str) -> Result<()> {
    conn.prepare_cached("INSERT OR REPLACE INTO facts VALUES (?1, ?2)")?
        .execute([name, value])?;
    Ok(())
}

/// Forgets everything: history is another one than was read.
pub(crate) fn clear(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "DELETE FROM facts; DELETE FROM queue; DELETE FROM pages; DELETE FROM cuts;
         DELETE FROM pieces; INSERT INTO words(words) VALUES ('delete-all');",
    )?;
    Ok(())
}

/// The commits to read, in this order.
pub(crate) fn enqueue(conn: &Connection, ids: &[String]) -> Result<()> {
    let mut add = conn.prepare("INSERT INTO queue (id) VALUES (?1)")?;
    for id in ids {
        add.execute([id])?;
    }
    Ok(())
}

pub(crate) fn next(conn: &Connection) -> Result<Option<(i64, String)>> {
    let mut first = conn.prepare_cached("SELECT num, id FROM queue ORDER BY num LIMIT 1")?;
    Ok(first
        .query_row([], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

pub(crate) fn done(conn: &Connection, num: i64) -> Result<()> {
    conn.prepare_cached("DELETE FROM queue WHERE num = ?1")?
        .execute([num])?;
    Ok(())
}

pub(crate) fn waiting(conn: &Connection) -> Result<usize> {
    let count: i64 = conn.query_row("SELECT count(*) FROM queue", [], |r| r.get(0))?;
    Ok(count as usize)
}

fn page(conn: &Connection, path: &str) -> Result<Option<i64>> {
    let mut found = conn.prepare_cached("SELECT num FROM pages WHERE path = ?1")?;
    Ok(found.query_row([path], |r| r.get(0)).optional()?)
}

/// What was taken out of the note at `from` belongs to `to` from now on.
pub(crate) fn moved(conn: &Connection, from: &str, to: &str) -> Result<()> {
    let Some(old) = page(conn, from)? else {
        return Ok(());
    };
    let Some(new) = page(conn, to)? else {
        conn.execute(
            "UPDATE pages SET path = ?2 WHERE num = ?1",
            params![old, to],
        )?;
        return Ok(());
    };
    conn.execute(
        "UPDATE OR REPLACE pieces SET page = ?2 WHERE page = ?1",
        [old, new],
    )?;
    conn.execute("DELETE FROM pages WHERE num = ?1", [old])?;
    Ok(())
}

/// Text as the index of words takes it: signs of a script without spaces
/// stand alone there, so a word is found in the middle of a sentence.
pub(crate) fn spaced(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if unspaced(c) {
            out.extend([' ', c, ' ']);
        } else {
            out.push(c);
        }
    }
    out
}

/// Keeps a removed piece. One taken out of the same note before is the same
/// piece, removed again.
pub(crate) fn keep(conn: &Connection, piece: &Piece) -> Result<()> {
    let page = match page(conn, &piece.path)? {
        Some(num) => num,
        None => {
            conn.execute("INSERT INTO pages (path) VALUES (?1)", [&piece.path])?;
            conn.last_insert_rowid()
        }
    };
    conn.prepare_cached(
        "INSERT OR IGNORE INTO cuts (id, before, removed, by) VALUES (?1, ?2, ?3, ?4)",
    )?
    .execute(params![
        piece.commit,
        piece.before,
        piece.removed as i64,
        piece.by
    ])?;
    let cut: i64 = conn
        .prepare_cached("SELECT num FROM cuts WHERE id = ?1 AND before = ?2")?
        .query_row([&piece.commit, &piece.before], |r| r.get(0))?;
    let hash = content_hash(&words_of(&piece.text));
    let known: Option<i64> = conn
        .prepare_cached("SELECT num FROM pieces WHERE page = ?1 AND hash = ?2")?
        .query_row(params![page, hash], |r| r.get(0))
        .optional()?;
    if let Some(num) = known {
        conn.prepare_cached("UPDATE pieces SET cut = ?2, text = ?3 WHERE num = ?1")?
            .execute(params![num, cut, piece.text])?;
        return Ok(());
    }
    conn.prepare_cached("INSERT INTO pieces (page, hash, cut, text) VALUES (?1, ?2, ?3, ?4)")?
        .execute(params![page, hash, cut, piece.text])?;
    conn.prepare_cached("INSERT INTO words (rowid, text) VALUES (?1, ?2)")?
        .execute(params![conn.last_insert_rowid(), spaced(&piece.text)])?;
    Ok(())
}

/// Goes through the pieces that fit `expression`, the last removed first,
/// `most` at the most, until `see` has seen enough.
pub(crate) fn matching(
    conn: &Connection,
    expression: &str,
    most: usize,
    mut see: impl FnMut(Piece) -> bool,
) -> Result<()> {
    let mut found = conn.prepare(
        "SELECT g.path, p.text, c.id, c.before, c.removed, c.by FROM
           (SELECT p.num, c.removed FROM words w
              CROSS JOIN pieces p ON p.num = w.rowid CROSS JOIN cuts c ON c.num = p.cut
            WHERE words MATCH ?1 ORDER BY c.removed DESC, p.num DESC LIMIT ?2) f
         CROSS JOIN pieces p ON p.num = f.num CROSS JOIN cuts c ON c.num = p.cut
         CROSS JOIN pages g ON g.num = p.page
         ORDER BY f.removed DESC, f.num DESC",
    )?;
    let mut rows = found.query(params![expression, most as i64])?;
    while let Some(row) = rows.next()? {
        let piece = Piece {
            path: row.get(0)?,
            text: row.get(1)?,
            commit: row.get(2)?,
            before: row.get(3)?,
            removed: row.get::<_, i64>(4)?.max(0) as u64,
            by: row.get(5)?,
        };
        if !see(piece) {
            break;
        }
    }
    Ok(())
}
