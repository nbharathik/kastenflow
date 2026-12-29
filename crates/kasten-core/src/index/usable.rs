//! Keeping the index usable. It only holds what the notes say, so it never
//! keeps a vault from opening and never needs a person to mend it: a damaged
//! file is emptied and filled from the notes again, and when the file cannot
//! be used at all (a full disk, no permission, another version of KastenFlow
//! at work on it) the index is kept in memory until the vault is opened
//! again. Nothing is lost either way, and `notice` says what happened.

use std::ops::{Deref, DerefMut};
use std::path::Path;
use std::sync::MutexGuard;
use std::time::{Duration, Instant};

use rusqlite::Connection;

use super::{Index, SCHEMA_VERSION, set_up, version_in};
use crate::error::{Error, Result};
use crate::sqlite_file::{self, Trouble, take_trouble};
use crate::vault::Vault;

/// How often to wait for another program that is writing the index, which is
/// at most for as long as reading all notes takes. What it wrote is then used.
const WAITS: usize = 2;
/// How often an index in memory is compared with the notes: no other program
/// can keep that one in step.
const LOOK_EVERY: Duration = Duration::from_secs(2);

/// Where the index is.
pub(super) enum Kept {
    /// In its file.
    File,
    /// In its file, which was damaged and filled again since the vault opened.
    MadeAgain,
    /// In memory, for this reason, and when it was last compared with the notes.
    Memory { why: String, looked: Instant },
}

impl Index {
    /// The index of `vault`, whose file is `path`, in step with the notes.
    /// Only a link in the file's place is refused.
    pub(crate) fn for_vault(vault: &Vault, path: &Path) -> Result<Index> {
        match sqlite_file::check(path) {
            // The system's own error: its folder is closed to this account, or no folder.
            Err(Error::Io(err)) if err.raw_os_error().is_some() => {
                return Index::in_memory(vault, &err.to_string());
            }
            checked => checked?,
        }
        take_trouble();
        let mut index = match sqlite_file::connect(path) {
            Ok(conn) => Index::over(conn),
            Err(err) => return Index::in_memory(vault, &err.to_string()),
        };
        if let Err(err) = index.catch_up(vault) {
            index.recover(vault, take_trouble(), err.to_string())?;
        }
        Ok(index)
    }

    /// The index of `vault` in memory, because `why` keeps it out of its file.
    fn in_memory(vault: &Vault, why: &str) -> Result<Index> {
        let mut conn = Connection::open_in_memory()?;
        set_up(&mut conn)?;
        let mut index = Index::over(conn);
        index.rebuild(vault)?;
        index.kept = Kept::Memory {
            why: why.to_owned(),
            looked: Instant::now(),
        };
        Ok(index)
    }

    /// Makes the tables where there are none, and takes in what changed in
    /// the notes since.
    fn catch_up(&mut self, vault: &Vault) -> Result<()> {
        sqlite_file::settle(&self.conn)?;
        set_up(&mut self.conn)?;
        if self.is_empty()? {
            self.rebuild(vault)?;
        } else {
            self.reconcile(vault)?;
        }
        Ok(())
    }

    /// Gets the index going again after `met`, which `why` tells.
    fn recover(&mut self, vault: &Vault, mut met: Trouble, mut why: String) -> Result<()> {
        let mut waits = 0;
        loop {
            match met {
                Trouble::Busy if waits < WAITS => waits += 1,
                // Once: a disk that damages it again is not trusted with it.
                Trouble::Damaged
                    if matches!(self.kept, Kept::File)
                        && sqlite_file::empty(&self.conn).is_ok() =>
                {
                    self.kept = Kept::MadeAgain;
                    self.renewed += 1;
                }
                _ => return self.move_to_memory(vault, &why),
            }
            match self.catch_up(vault) {
                Ok(()) => return Ok(()),
                Err(err) => {
                    why = err.to_string();
                    met = take_trouble();
                }
            }
        }
    }

    /// Lets go of the file, which stays as it is.
    fn move_to_memory(&mut self, vault: &Vault, why: &str) -> Result<()> {
        let renewed = self.renewed + 1;
        *self = Index::in_memory(vault, why)?;
        self.renewed = renewed;
        Ok(())
    }

    /// Mends what the last use of the index met. Costs nothing when it went
    /// well.
    fn mend(&mut self, vault: &Vault) {
        let met = std::mem::take(&mut self.met);
        if let Kept::Memory { looked, .. } = &mut self.kept {
            if looked.elapsed() > LOOK_EVERY {
                *looked = Instant::now();
                let _ = self.reconcile(vault);
            }
            return;
        }
        // What cannot be mended now is met again by the call that comes next.
        let _ = match met {
            Trouble::Damaged => self.recover(vault, met, "it was damaged twice".to_owned()),
            Trouble::Refused => match version_in(&self.conn) {
                // A search no one can read, not the tables.
                Ok(Some(version)) if version == SCHEMA_VERSION => Ok(()),
                Ok(Some(_)) => {
                    self.move_to_memory(vault, "another version of KastenFlow is using its file")
                }
                // Another program is emptying it, or was stopped at that.
                _ => self.catch_up(vault),
            },
            _ => Ok(()),
        };
        take_trouble();
    }

    /// What to tell the person about the index: that it was made again, or
    /// why it is not kept in the vault. None when all is as it should be.
    pub fn notice(&self) -> Option<String> {
        match &self.kept {
            Kept::File => None,
            Kept::MadeAgain => Some(
                "The search index was damaged, so it was made again from your notes. Nothing was lost".to_owned(),
            ),
            Kept::Memory { why, .. } => Some(format!(
                "The search index cannot be kept on the disk ({why}), so it is kept in memory until you open the vault again. Your notes are not affected"
            )),
        }
    }
}

/// The index while one call uses it. What SQLite says about the file in that
/// time stays with the index when the call is done, and the next call finds
/// it mended.
pub(crate) struct InUse<'a>(MutexGuard<'a, Index>);

impl<'a> InUse<'a> {
    pub(crate) fn new(mut index: MutexGuard<'a, Index>, vault: &Vault) -> InUse<'a> {
        index.mend(vault);
        // What this thread met in another file is not the index's.
        take_trouble();
        InUse(index)
    }
}

impl Drop for InUse<'_> {
    fn drop(&mut self) {
        self.0.met = self.0.met.max(take_trouble());
    }
}

impl Deref for InUse<'_> {
    type Target = Index;

    fn deref(&self) -> &Index {
        &self.0
    }
}

impl DerefMut for InUse<'_> {
    fn deref_mut(&mut self) -> &mut Index {
        &mut self.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The folder of the index may be in the way as well as its file.
    #[test]
    fn a_file_where_the_folder_should_be_leaves_the_index_in_memory() {
        let id = crate::ulid_at(crate::Instant::now().millis);
        let dir = std::env::temp_dir().join(format!("kasten-index-folder-{id}"));
        std::fs::create_dir_all(&dir).unwrap();
        let dir = crate::local_paths::resolve_root(&dir).unwrap();
        std::fs::write(dir.join("a.md"), "# A\n").unwrap();
        std::fs::write(dir.join("cache"), "").unwrap();
        let vault = Vault::open(&dir).unwrap();

        let index = Index::for_vault(&vault, &dir.join("cache/index.sqlite")).unwrap();

        assert_eq!(index.len().unwrap(), 1);
        assert!(index.notice().unwrap().contains("kept in memory"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A program that goes on writing for longer than anyone waits keeps its
    /// file, with what it wrote in it.
    #[test]
    fn a_file_another_program_holds_is_left_to_it() {
        let id = crate::ulid_at(crate::Instant::now().millis);
        let dir = std::env::temp_dir().join(format!("kasten-index-held-{id}"));
        std::fs::create_dir_all(dir.join("library")).unwrap();
        std::fs::write(dir.join("library/a.md"), "# A\n").unwrap();
        let dir = crate::local_paths::resolve_root(&dir).unwrap();
        let vault = Vault::open(&dir).unwrap();
        let file = dir.join("index.sqlite");
        let other = Connection::open(&file).unwrap();
        other
            .execute_batch(
                "PRAGMA locking_mode = EXCLUSIVE; CREATE TABLE theirs (n);
                 BEGIN IMMEDIATE; INSERT INTO theirs VALUES (1);",
            )
            .unwrap();

        let index = Index::for_vault(&vault, &file).unwrap();

        assert_eq!(index.len().unwrap(), 1);
        let told = index.notice().unwrap();
        assert!(told.contains("kept in memory"), "{told}");
        other.execute_batch("COMMIT").unwrap();
        let theirs: i64 = other
            .query_row("SELECT count(*) FROM theirs", [], |r| r.get(0))
            .unwrap();
        assert_eq!(theirs, 1);
        drop(other);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
