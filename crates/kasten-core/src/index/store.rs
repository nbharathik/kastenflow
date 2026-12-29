//! Keeping the index current: whole rebuilds, per-path refreshes after an
//! op, and a scan that finds files changed behind its back.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::time::{Duration, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};

use super::{Index, pairs};
use crate::error::Result;
use crate::frontmatter::split;
use crate::note::meta_with_extract;
use crate::time::Instant;
use crate::vault::Vault;

/// The day filters compare: the note's own date, else its file's.
fn day_of(created: Option<&str>, updated: Option<&str>, modified: u64) -> String {
    updated
        .or(created)
        .and_then(crate::days::day_of)
        .unwrap_or_else(|| Instant { millis: modified }.day())
}

/// Drops the note at `path` from every table; the project it was in, if it was in one.
fn remove(tx: &Transaction, path: &str) -> Result<Option<String>> {
    let found: Option<(i64, Option<String>)> = tx
        .query_row(
            "SELECT num, project FROM notes WHERE path = ?1",
            [path],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((num, project)) = found else {
        return Ok(None);
    };
    for table in ["tags", "links", "tasks"] {
        tx.execute(&format!("DELETE FROM {table} WHERE num = ?1"), [num])?;
    }
    tx.execute("DELETE FROM fts WHERE rowid = ?1", [num])?;
    pairs::remove(tx, num)?;
    tx.execute("DELETE FROM notes WHERE num = ?1", [num])?;
    Ok(project)
}

/// Indexes the note at `path`; the project it is in, if it is in one. Its
/// pairs of letters are left for later when `spare` time for them is used up.
fn insert(
    tx: &Transaction,
    path: &str,
    text: &str,
    modified: u64,
    size: u64,
    spare: &mut Duration,
) -> Result<Option<String>> {
    // One note the parser trips on is listed by its name alone, and the
    // rest of the vault still opens.
    let (meta, extract) = std::panic::catch_unwind(|| meta_with_extract(path, text, modified))
        .unwrap_or_else(|_| meta_with_extract(path, "", modified));
    let day = day_of(meta.created.as_deref(), meta.updated.as_deref(), modified);
    // The page a captured or clipped note came from, to find it saved again.
    let url_key = crate::clip::note_url_key(text, &meta.props);
    tx.execute(
        "INSERT INTO notes (path, id, title, title_key, kind, project, parent, icon, cover, tags, props, created, updated, day, made, modified, size, excerpt, words, locked, url_key, children_order, hidden, opens)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24)",
        params![
            meta.path,
            meta.id,
            meta.title,
            meta.title.trim().to_lowercase(),
            meta.kind,
            meta.project,
            meta.parent,
            meta.icon,
            meta.cover,
            serde_json::to_string(&meta.tags).unwrap_or_else(|_| "[]".into()),
            meta.props.to_string(),
            meta.created,
            meta.updated,
            day,
            meta.created.as_deref().and_then(crate::days::day_of),
            modified as i64,
            size as i64,
            meta.excerpt,
            meta.words,
            meta.locked,
            url_key,
            serde_json::to_string(&meta.children_order).unwrap_or_else(|_| "[]".into()),
            meta.hidden_from_ai,
            meta.opens,
        ],
    )?;
    let num = tx.last_insert_rowid();
    for tag in &meta.tags {
        tx.execute(
            "INSERT INTO tags (num, tag) VALUES (?1, ?2)",
            params![num, tag.trim().to_lowercase()],
        )?;
    }
    for link in &extract.links {
        tx.execute(
            "INSERT INTO links (num, target, embed, line, context, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                num,
                link.target.trim().to_lowercase(),
                link.embed,
                link.line as i64,
                link.context,
                link.at
            ],
        )?;
    }
    for task in &extract.tasks {
        tx.execute(
            "INSERT INTO tasks (num, line, done, text, due, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                num,
                task.line as i64,
                task.done,
                task.text,
                task.due,
                task.at
            ],
        )?;
    }
    tx.execute(
        "INSERT INTO fts (rowid, title, body) VALUES (?1, ?2, ?3)",
        params![num, meta.title, split(text).body],
    )?;
    if !spare.is_zero() {
        let started = std::time::Instant::now();
        pairs::insert(
            tx,
            &pairs::Read {
                num,
                path: &meta.path,
                modified: modified as i64,
                size: size as i64,
                title: &meta.title,
                body: split(text).body,
            },
        )?;
        *spare = spare.saturating_sub(started.elapsed());
    }
    Ok(meta.project)
}

fn millis(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

/// Works every note's days out again when the index kept them for another
/// zone: a stamp in UTC names the day it was here, and here has moved.
/// Changes the index alone, never a note.
pub(super) fn settle_days(conn: &mut Connection) -> Result<()> {
    let here = crate::time::zone_mark();
    let kept = |conn: &Connection| -> rusqlite::Result<Option<String>> {
        conn.query_row("SELECT value FROM meta WHERE key = 'zone'", [], |r| {
            r.get(0)
        })
        .optional()
    };
    if kept(conn)?.as_deref() == Some(here.as_str()) {
        return Ok(());
    }
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    {
        let mut read =
            tx.prepare("SELECT num, created, updated, modified, day, made FROM notes")?;
        let mut write = tx.prepare("UPDATE notes SET day = ?2, made = ?3 WHERE num = ?1")?;
        let mut rows = read.query([])?;
        let mut moved: Vec<(i64, String, Option<String>)> = Vec::new();
        while let Some(r) = rows.next()? {
            let text = |at: usize| r.get::<_, Option<String>>(at);
            let (created, updated) = (text(1)?, text(2)?);
            let day = day_of(
                created.as_deref(),
                updated.as_deref(),
                r.get::<_, i64>(3)? as u64,
            );
            let made = created.as_deref().and_then(crate::days::day_of);
            if text(4)?.as_deref() != Some(day.as_str()) || text(5)? != made {
                moved.push((r.get(0)?, day, made));
            }
        }
        for (num, day, made) in moved {
            write.execute(params![num, day, made])?;
        }
    }
    tx.execute(
        "INSERT INTO meta (key, value) VALUES ('zone', ?1)
         ON CONFLICT(key) DO UPDATE SET value = ?1",
        [here],
    )?;
    tx.commit()?;
    Ok(())
}

impl Index {
    /// Drops everything and indexes every note again.
    pub fn rebuild(&mut self, vault: &Vault) -> Result<usize> {
        // The index holds every note, whoever makes it look.
        crate::veil::scope::lifted(|| self.rebuild_all(vault))
    }

    fn rebuild_all(&mut self, vault: &Vault) -> Result<usize> {
        let files = vault.files(".md")?;
        let tx = self.conn.transaction()?;
        for table in ["notes", "tags", "links", "tasks", "fts"] {
            tx.execute(&format!("DELETE FROM {table}"), [])?;
        }
        pairs::clear(&tx)?;
        // Written in one go, the search index starts out tidy.
        tx.execute("DELETE FROM meta WHERE key = 'unmerged'", [])?;
        let mut spare = pairs::REBUILD;
        let mut count = 0;
        for file in files
            .iter()
            .filter(|f| f.size <= crate::vault::MOST_NOTE_BYTES)
            // Nothing could open a page of another name (`Plan: two.md`).
            .filter(|f| vault.is_note_path(&f.path))
        {
            if let Ok(text) = crate::note_text::read(&vault.root().join(&file.path)) {
                insert(&tx, &file.path, &text, file.modified, file.size, &mut spare)?;
                count += 1;
            }
        }
        tx.commit()?;
        self.filled = None;
        self.touched.all = true;
        Ok(count)
    }

    /// Re-reads `paths` (notes that changed, appeared or went away, and
    /// folders that appeared, went or were renamed). Other files, and
    /// private folders like `.trash`, are skipped.
    pub fn refresh(&mut self, vault: &Vault, paths: &[String]) -> Result<()> {
        // The index holds every note, whoever makes it look.
        crate::veil::scope::lifted(|| self.refresh_all(vault, paths))
    }

    fn refresh_all(&mut self, vault: &Vault, paths: &[String]) -> Result<()> {
        super::slides::forget(&self.conn, paths)?;
        let paths = self.notes_among(vault, paths)?;
        let tx = self.conn.transaction()?;
        // Counted for `tidy`, in the file, so saves by every process and
        // every run add up.
        if !paths.is_empty() {
            tx.execute(
                "INSERT INTO meta (key, value) VALUES ('unmerged', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = value + ?1",
                [paths.len() as i64],
            )?;
        }
        // The pairs of a few notes are never left for later.
        let mut always = Duration::MAX;
        // The projects the notes were in and are in now.
        let mut projects: Vec<String> = Vec::new();
        for path in &paths {
            if vault.path_of(path).is_err() {
                // One of a name no page can have goes, should an older version have taken it in.
                if !vault.is_note_path(path) {
                    projects.extend(remove(&tx, path)?);
                }
                continue;
            }
            projects.extend(remove(&tx, path)?);
            // One that an older version indexed goes out; it is no note.
            if crate::guard::files::is_guide(path) {
                continue;
            }
            let full = vault.root().join(path);
            if let Ok(meta) = fs::metadata(&full)
                && meta.is_file()
                && meta.len() <= crate::vault::MOST_NOTE_BYTES
                && let Ok(text) = crate::note_text::read(&full)
            {
                projects.extend(insert(
                    &tx,
                    path,
                    &text,
                    millis(&meta),
                    meta.len(),
                    &mut always,
                )?);
            }
        }
        tx.commit()?;
        self.touched.projects.extend(projects);
        Ok(())
    }

    /// The notes `paths` stand for: each note, and for any other path,
    /// which may be a folder that came or went without events for its
    /// files, every note under it on disk or in the index.
    fn notes_among(&self, vault: &Vault, paths: &[String]) -> Result<Vec<String>> {
        let mut notes = Vec::new();
        for path in paths {
            if crate::note_name::is_note(path) {
                notes.push(path.clone());
                continue;
            }
            // Paths under `dir/` sort from `dir/` up to `dir0`, `0` being
            // the byte after `/`, so the path index finds them.
            let dir = path.trim_end_matches('/');
            let mut stmt = self
                .conn
                .prepare_cached("SELECT path FROM notes WHERE path >= ?1 AND path < ?2")?;
            let range = [format!("{dir}/"), format!("{dir}0")];
            for known in stmt.query_map(range, |row| row.get::<_, String>(0))? {
                notes.push(known?);
            }
            if let Ok(files) = vault.files_in(path, ".md") {
                notes.extend(files.into_iter().map(|file| file.path));
            }
        }
        notes.sort();
        notes.dedup();
        Ok(notes)
    }

    /// Finds notes whose time or size differs from the index, or that
    /// appeared or went away, and refreshes them. Returns how many.
    pub fn reconcile(&mut self, vault: &Vault) -> Result<usize> {
        // The index holds every note, whoever makes it look.
        crate::veil::scope::lifted(|| self.reconcile_all(vault))
    }

    fn reconcile_all(&mut self, vault: &Vault) -> Result<usize> {
        // The computer may have moved to another zone since.
        settle_days(&mut self.conn)?;
        let files = vault.files(".md")?;
        let known: HashMap<String, (u64, u64)> = {
            let mut stmt = self
                .conn
                .prepare("SELECT path, modified, size FROM notes")?;
            let rows = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    (r.get::<_, i64>(1)? as u64, r.get::<_, i64>(2)? as u64),
                ))
            })?;
            rows.collect::<std::result::Result<_, _>>()?
        };
        let on_disk: HashSet<&str> = files.iter().map(|f| f.path.as_str()).collect();
        let mut changed: Vec<String> = files
            .iter()
            .filter(|f| known.get(&f.path) != Some(&(f.modified, f.size)))
            .map(|f| f.path.clone())
            .collect();
        changed.extend(
            known
                .keys()
                .filter(|p| !on_disk.contains(p.as_str()))
                .cloned(),
        );
        if !changed.is_empty() {
            self.refresh(vault, &changed)?;
        }
        Ok(changed.len())
    }

    /// Merges the search index's small pieces once enough saves have left
    /// them. Each save adds a piece and every word is looked up in each, so
    /// searches slow down a little with every save until a merge. One call
    /// does a bounded step (about 2 MB written), so it can run between
    /// edits; calls go on stepping until the merge is done. Returns whether
    /// it merged.
    pub fn tidy(&mut self) -> Result<bool> {
        let unmerged: i64 = self
            .conn
            .query_row(
                "SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'unmerged'",
                [],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(0);
        if unmerged < TIDY_AFTER {
            return Ok(false);
        }
        self.conn
            .execute_batch("INSERT INTO fts (fts, rank) VALUES ('usermerge', 2); INSERT INTO pairs (pairs, rank) VALUES ('usermerge', 2);")?;
        let mut merged = false;
        for table in ["fts", "pairs"] {
            let before = self.conn.total_changes();
            self.conn.execute(
                &format!("INSERT INTO {table} ({table}, rank) VALUES ('merge', 500)"),
                [],
            )?;
            // Fewer than two rows written: nothing was left to merge.
            merged |= self.conn.total_changes() - before >= 2;
        }
        if !merged {
            self.conn
                .execute("DELETE FROM meta WHERE key = 'unmerged'", [])?;
        }
        Ok(merged)
    }
}

/// Saves after which `tidy` merges.
const TIDY_AFTER: i64 = 64;
