//! The search index: SQLite with FTS5 in `.kasten/cache/index.sqlite`.
//! It is derived from the files and
//! can be deleted at any time; `rebuild` recreates it and `reconcile`
//! catches up with edits made while no one was watching.

mod embed;
mod filters;
mod fold;
mod gather;
mod graph;
mod journals;
mod link_counts;
mod look;
mod marks;
mod narrow;
mod pairs;
mod projects;
mod query;
mod rank;
mod related;
mod search;
mod slides;
mod snippet;
mod store;
mod things;
mod usable;
mod words;

use std::cell::RefCell;
use std::collections::BTreeSet;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, TransactionBehavior};

use crate::error::Result;
use crate::sqlite_file::{self, Trouble};

pub use filters::{DateRange, Filters, filters_in, parse_query};
pub use graph::LinkRow;
pub use journals::{ProjectJournalEntry, ProjectJournalPage, ProjectJournalRef};
pub(crate) use marks::MarksRow;
pub use narrow::{NoteFilter, TaskFilter};
pub use projects::{Counts, ProjectRow, ProjectRows};
pub use query::TaskRow;
pub use related::Related;
pub(crate) use search::{Asked, Match, hits, marks_in, notes};
pub(crate) use slides::DeckWords;
pub(crate) use things::{Thing, ThingsIn};
pub(crate) use usable::InUse;

pub struct Index {
    conn: Connection,
    /// Which projects' notes this connection changed since `take_touched`.
    touched: Touched,
    /// Whether it is in its file or in memory (index/usable.rs).
    kept: usable::Kept,
    /// What the last use of it met, to be mended before the next one.
    met: Trouble,
    /// How many times all of it was replaced since it was opened.
    renewed: u32,
    /// The vault's words, for what is typed inside or beside them.
    words: RefCell<words::Words>,
    /// The state of the file in which the table of pairs was seen complete.
    filled: Option<i64>,
}

/// The projects whose notes changed through one connection, for readers that
/// keep per-project answers (project summaries).
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Touched {
    /// The whole index was rebuilt: every project may have changed.
    pub all: bool,
    /// The folders (`projects/<folder>/`) whose notes were added, changed or removed.
    pub projects: BTreeSet<String>,
}

impl Touched {
    pub fn is_empty(&self) -> bool {
        !self.all && self.projects.is_empty()
    }
}

impl std::fmt::Debug for Index {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Index")
    }
}

/// Bump when the tables, or what is extracted into them, change; an older
/// index is dropped and rebuilt.
const SCHEMA_VERSION: &str = "11";

const SCHEMA: &str = "
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE notes (
  num INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  id TEXT,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  project TEXT,
  parent TEXT,
  icon TEXT,
  cover TEXT,
  tags TEXT NOT NULL,
  props TEXT NOT NULL,
  created TEXT,
  updated TEXT,
  day TEXT NOT NULL,
  modified INTEGER NOT NULL,
  size INTEGER NOT NULL,
  excerpt TEXT NOT NULL,
  words INTEGER NOT NULL,
  locked INTEGER NOT NULL,
  hidden INTEGER,
  url_key TEXT,
  children_order TEXT NOT NULL DEFAULT '[]',
  opens TEXT
);
CREATE INDEX notes_title ON notes(title_key);
CREATE INDEX notes_id ON notes(id);
CREATE INDEX notes_parent ON notes(parent);
CREATE INDEX notes_url ON notes(url_key);
CREATE TABLE tags (num INTEGER NOT NULL, tag TEXT NOT NULL);
CREATE INDEX tags_tag ON tags(tag);
CREATE INDEX tags_num ON tags(num);
CREATE TABLE links (num INTEGER NOT NULL, target TEXT NOT NULL, embed INTEGER NOT NULL, line INTEGER NOT NULL, context TEXT NOT NULL, at TEXT);
CREATE INDEX links_target ON links(target);
CREATE INDEX links_num ON links(num);
CREATE TABLE tasks (num INTEGER NOT NULL, line INTEGER NOT NULL, done INTEGER NOT NULL, text TEXT NOT NULL, due TEXT, at TEXT);
CREATE INDEX tasks_num ON tasks(num);
CREATE INDEX tasks_due ON tasks(due);
CREATE VIRTUAL TABLE fts USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
INSERT INTO fts (fts, rank) VALUES ('rank', 'bm25(10.0, 1.0)');
CREATE TABLE agent_marks (path TEXT PRIMARY KEY, head TEXT NOT NULL, blob TEXT NOT NULL, marks TEXT NOT NULL);
";

const TABLES: [&str; 12] = [
    "meta",
    "notes",
    "tags",
    "links",
    "tasks",
    "fts",
    "agent_marks",
    "slide_decks",
    "slides",
    "slides_fts",
    "pairs",
    "pairs_read",
];

/// The version of the tables in the file, or None when it has none.
fn version_in(conn: &Connection) -> Result<Option<String>> {
    let tables: i64 = conn.query_row(
        "SELECT count(*) FROM sqlite_schema WHERE name = 'meta'",
        [],
        |r| r.get(0),
    )?;
    if tables == 0 {
        return Ok(None);
    }
    Ok(conn
        .query_row("SELECT value FROM meta WHERE key = 'schema'", [], |r| {
            r.get(0)
        })
        .optional()?)
}

/// Makes the tables, unless they are there as this version makes them.
fn set_up(conn: &mut Connection) -> Result<()> {
    let ours = |conn: &Connection| matches!(version_in(conn), Ok(Some(version)) if version == SCHEMA_VERSION);
    if !ours(conn) {
        // In one go, and only when they are still not there: programs that
        // open a vault together must not take each other's tables apart.
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !ours(&tx) {
            for table in TABLES {
                tx.execute_batch(&format!("DROP TABLE IF EXISTS {table};"))?;
            }
            tx.execute_batch(SCHEMA)?;
            tx.execute(
                "INSERT INTO meta (key, value) VALUES ('schema', ?1)",
                [SCHEMA_VERSION],
            )?;
        }
        tx.commit()?;
    }
    // Added after schema 7 without a new version, so an index made by an
    // earlier build gains it in place (a few milliseconds) instead of
    // being rebuilt: it lets one project's notes be found without a scan.
    conn.execute_batch("CREATE INDEX IF NOT EXISTS notes_project ON notes(project);")?;
    // Words inside runs of letters, added the same way and filled quietly.
    pairs::set_up(conn)?;
    // The day a note was made on, for the person: added the same way.
    let made = |conn: &Connection| -> rusqlite::Result<bool> {
        conn.query_row(
            "SELECT count(*) FROM pragma_table_info('notes') WHERE name = 'made'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map(|n| n > 0)
    };
    if !made(conn)? {
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        if !made(&tx)? {
            tx.execute_batch("ALTER TABLE notes ADD COLUMN made TEXT;")?;
            tx.execute("DELETE FROM meta WHERE key = 'zone'", [])?;
        }
        tx.commit()?;
    }
    slides::set_up(conn)?;
    things::set_up(conn)?;
    store::settle_days(conn)
}

impl Index {
    /// Opens (or creates) the index file.
    pub fn open(path: &Path) -> Result<Index> {
        let mut conn = sqlite_file::connect(path)?;
        sqlite_file::settle(&conn)?;
        set_up(&mut conn)?;
        Ok(Index::over(conn))
    }

    fn over(conn: Connection) -> Index {
        Index {
            conn,
            touched: Touched::default(),
            kept: usable::Kept::File,
            met: Trouble::None,
            renewed: 0,
            words: RefCell::default(),
            filled: None,
        }
    }

    /// The projects changed through this connection since the last call, and
    /// forgets them. A change made through another connection to the same
    /// file is not here: `stamp` tells of it.
    pub fn take_touched(&mut self) -> Touched {
        std::mem::take(&mut self.touched)
    }

    /// Puts back what `take_touched` gave, for a reader that could not use it.
    pub fn restore_touched(&mut self, back: Touched) {
        self.touched.all |= back.all;
        self.touched.projects.extend(back.projects);
    }

    /// How many notes are indexed.
    pub fn len(&self) -> Result<usize> {
        let n: i64 = self
            .conn
            .query_row("SELECT count(*) FROM notes", [], |r| r.get(0))?;
        Ok(n as usize)
    }

    pub fn is_empty(&self) -> Result<bool> {
        Ok(self.len()? == 0)
    }
}
