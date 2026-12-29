//! The table of pairs: words of Chinese, Japanese, Thai and Korean inside
//! their sentences (fold.rs says how they are cut). It was added after schema
//! 7 without a new version, so an index of an earlier build is kept and this
//! is filled quietly, a step at a time.
//!
//! An earlier build may share the file and change notes without knowing this
//! table, and a row's number can come back for another note. So each row says
//! which file it was read from; one that no longer fits its note is not
//! believed, and is read again.

use std::time::{Duration, Instant};

use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};

use super::Index;
use super::fold::pairs_of;
use crate::error::Result;

/// How long one step may take; an edit waits no longer than this.
const STEP: Duration = Duration::from_millis(30);
/// How long the pairs may hold up making the whole index anew: a vault all in
/// Chinese takes longer, and the rest of it is read in steps.
pub(super) const REBUILD: Duration = Duration::from_secs(2);
/// Notes looked for at once.
const AT_ONCE: i64 = 200;

/// `d` was read from the note `n` as it is now.
const FITS: &str =
    "d.num = n.num AND d.modified = n.modified AND d.size = n.size AND d.path = n.path";

/// Adds the tables to an index that has none. The pairs are kept without
/// their places, which halves them: what they find is looked at again when it
/// is put in order (rank.rs).
pub(super) fn set_up(conn: &Connection) -> Result<()> {
    Ok(conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS pairs_read (num INTEGER PRIMARY KEY, path TEXT NOT NULL, modified INTEGER NOT NULL, size INTEGER NOT NULL, held INTEGER NOT NULL);
         CREATE VIRTUAL TABLE IF NOT EXISTS pairs USING fts5(text, content = '', contentless_delete = 1, detail = none, tokenize = 'ascii');",
    )?)
}

/// Forgets what was read for the row `num`.
pub(super) fn remove(tx: &Transaction, num: i64) -> Result<()> {
    let held: Option<bool> = tx
        .prepare_cached("SELECT held FROM pairs_read WHERE num = ?1")?
        .query_row([num], |r| r.get(0))
        .optional()?;
    if held == Some(true) {
        tx.prepare_cached("DELETE FROM pairs WHERE rowid = ?1")?
            .execute([num])?;
    }
    if held.is_some() {
        tx.prepare_cached("DELETE FROM pairs_read WHERE num = ?1")?
            .execute([num])?;
    }
    Ok(())
}

/// Forgets everything.
pub(super) fn clear(tx: &Transaction) -> Result<()> {
    Ok(tx.execute_batch(
        "INSERT INTO pairs (pairs) VALUES ('delete-all'); DELETE FROM pairs_read;",
    )?)
}

/// What a row is made from.
pub(super) struct Read<'a> {
    pub num: i64,
    pub path: &'a str,
    pub modified: i64,
    pub size: i64,
    pub title: &'a str,
    pub body: &'a str,
}

/// Keeps the pairs of one note, in place of any its number had.
pub(super) fn insert(tx: &Transaction, read: &Read) -> Result<()> {
    remove(tx, read.num)?;
    let mut pairs = pairs_of(read.title);
    pairs.push_str(&pairs_of(read.body));
    if !pairs.is_empty() {
        tx.prepare_cached("INSERT INTO pairs (rowid, text) VALUES (?1, ?2)")?
            .execute(params![read.num, pairs])?;
    }
    tx.prepare_cached(
        "INSERT INTO pairs_read (num, path, modified, size, held) VALUES (?1, ?2, ?3, ?4, ?5)",
    )?
    .execute(params![
        read.num,
        read.path,
        read.modified,
        read.size,
        !pairs.is_empty()
    ])?;
    Ok(())
}

/// The numbers of the notes `expression` finds, where the table is right.
pub(super) fn found(conn: &Connection, expression: &str) -> Result<Vec<i64>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT n.num FROM pairs p JOIN pairs_read d ON d.num = p.rowid JOIN notes n ON {FITS}
         WHERE p.pairs MATCH ?1"
    ))?;
    let rows = stmt.query_map([expression], |r| r.get(0))?;
    Ok(rows.collect::<std::result::Result<_, _>>()?)
}

fn numbers(conn: &Connection, sql: &str) -> Result<Vec<i64>> {
    let mut stmt = conn.prepare_cached(sql)?;
    let rows = stmt.query_map([AT_ONCE], |r| r.get(0))?;
    Ok(rows.collect::<std::result::Result<_, _>>()?)
}

impl Index {
    /// Reads a little more of what searches inside words need, for a moment
    /// when nothing else is going on. Returns whether more is left. When all
    /// is read and no other program changed the index, it costs nothing.
    pub fn fill_step(&mut self) -> Result<bool> {
        if self.fill_pairs()? {
            return Ok(true);
        }
        let words = self.words.get_mut();
        words.read(&self.conn, Some(STEP))
    }

    fn fill_pairs(&mut self) -> Result<bool> {
        // What this connection changes it keeps right itself.
        let version: i64 = self
            .conn
            .pragma_query_value(None, "data_version", |r| r.get(0))?;
        if self.filled == Some(version) {
            return Ok(false);
        }
        let gone = numbers(
            &self.conn,
            &format!(
                "SELECT d.num FROM pairs_read d LEFT JOIN notes n ON {FITS} WHERE n.num IS NULL LIMIT ?1"
            ),
        )?;
        let missing = numbers(
            &self.conn,
            "SELECT num FROM notes WHERE num NOT IN (SELECT num FROM pairs_read) LIMIT ?1",
        )?;
        if gone.is_empty() && missing.is_empty() {
            self.filled = Some(version);
            return Ok(false);
        }
        let started = Instant::now();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        for num in gone {
            remove(&tx, num)?;
        }
        for num in missing {
            // Another program may have taken it out since.
            type Row = (String, i64, i64, String, String);
            let row: Option<Row> = tx
                .prepare_cached(
                    "SELECT n.path, n.modified, n.size, f.title, f.body FROM notes n JOIN fts f ON f.rowid = n.num WHERE n.num = ?1",
                )?
                .query_row([num], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
                })
                .optional()?;
            if let Some((path, modified, size, title, body)) = &row {
                insert(
                    &tx,
                    &Read {
                        num,
                        path,
                        modified: *modified,
                        size: *size,
                        title,
                        body,
                    },
                )?;
            }
            if started.elapsed() > STEP {
                break;
            }
        }
        tx.commit()?;
        Ok(true)
    }
}
