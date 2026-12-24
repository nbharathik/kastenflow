//! The SQLite files in `.kasten/cache/`. What they hold can be made again
//! from the notes, so none of them is worth an error the person has to deal
//! with. But the app, the MCP server and the CLI have the same files open, so
//! one is never deleted under them: a damaged file is emptied in place, under
//! SQLite's own locks, and a busy one is waited for.

use std::cell::Cell;
use std::fs;
use std::path::Path;
use std::time::Duration;

use rusqlite::config::DbConfig;
use rusqlite::{Connection, ErrorCode, OpenFlags};

use crate::error::{Error, Result};

/// How long to wait for another program that is writing.
const BUSY: Duration = Duration::from_millis(if cfg!(test) { 50 } else { 10_000 });

/// What an error of SQLite's says about the file, the worst last.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default)]
pub(crate) enum Trouble {
    #[default]
    None,
    /// The statement was refused. A search no one can read is, and so is any
    /// statement about tables that are not there.
    Refused,
    /// Another program is writing to it.
    Busy,
    /// It cannot be used here: a full disk, no permission, a disk that fails.
    Unusable,
    /// What it holds makes no sense.
    Damaged,
}

fn trouble_of(err: &rusqlite::Error) -> Trouble {
    use rusqlite::Error as Sql;
    match err {
        Sql::SqliteFailure(err, _) | Sql::SqlInputError { error: err, .. } => match err.code {
            ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase => Trouble::Damaged,
            ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked => Trouble::Busy,
            ErrorCode::Unknown | ErrorCode::SchemaChanged | ErrorCode::ConstraintViolation => {
                Trouble::Refused
            }
            _ => Trouble::Unusable,
        },
        // A column holding another type than was written into it.
        Sql::FromSqlConversionFailure(..)
        | Sql::IntegralValueOutOfRange(..)
        | Sql::InvalidColumnType(..) => Trouble::Damaged,
        _ => Trouble::None,
    }
}

thread_local! {
    static MET: Cell<Trouble> = const { Cell::new(Trouble::None) };
}

/// Any of the many calls that read a cache may be the one that meets a
/// damaged page, and its error goes to whoever called it. So what each error
/// says about the file is noted here too, for the one that can mend it.
impl From<rusqlite::Error> for Error {
    fn from(err: rusqlite::Error) -> Self {
        MET.set(MET.get().max(trouble_of(&err)));
        Error::Index(err.to_string())
    }
}

/// The worst trouble this thread met since it last asked.
pub(crate) fn take_trouble() -> Trouble {
    MET.take()
}

/// Refuses a link at `path` or beside it, where SQLite keeps its own files: it
/// would take what the notes say out of the vault.
pub(crate) fn check(path: &Path) -> Result<()> {
    for suffix in ["", "-wal", "-shm", "-journal"] {
        let mut file = path.as_os_str().to_owned();
        file.push(suffix);
        crate::local_paths::check(Path::new(&file))?;
    }
    Ok(())
}

/// Opens the file at `path`, or makes it.
pub(crate) fn connect(path: &Path) -> Result<Connection> {
    check(path)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let conn =
        Connection::open_with_flags(path, OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW)?;
    // Before anything else is asked of the file, so all of it waits.
    conn.busy_timeout(BUSY)?;
    Ok(conn)
}

/// Lets others read while one writes. A crash may lose the last change, which
/// the notes still have.
pub(crate) fn settle(conn: &Connection) -> Result<()> {
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    Ok(())
}

/// Empties the file, however damaged it is. Another program that has it open
/// finds it without tables, not gone.
pub(crate) fn empty(conn: &Connection) -> Result<()> {
    conn.flush_prepared_statement_cache();
    // SQLite keeps the way the file is written only when it read the file
    // first. Whether that goes well does not matter.
    let _ = conn.query_row("SELECT count(*) FROM sqlite_schema", [], |_| Ok(()));
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_RESET_DATABASE, true)?;
    let emptied = conn.execute_batch("VACUUM");
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_RESET_DATABASE, false)?;
    Ok(emptied?)
}
