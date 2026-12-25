//! Text that was in a note once: history is read from old to new, a little
//! at a time while the app rests, and what each commit took out is kept in a
//! file of its own beside the index. Only the person's window asks for it.

mod light;
mod removed;
mod store;

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use rusqlite::{Connection, TransactionBehavior};

pub(crate) use light::{any_of, expression, marks};
pub(crate) use removed::{unspaced, words_of};
pub(crate) use store::Piece;

use crate::error::{Error, Result};
use crate::history::{CommitInfo, Edited, History, NoteChange, Reader};
use crate::search::OldTextState;

pub const OLD_TEXT_PATH: &str = ".kasten/cache/old-text.sqlite";
/// There when the person turned it off. It is this computer's own choice, as
/// the file it is about is.
const OFF_PATH: &str = ".kasten/cache/old-text-off";
/// How long one step reads. A commit once begun is read to its end.
const STEP: Duration = Duration::from_millis(150);

/// The file of removed text, for one vault.
pub(crate) struct OldTexts {
    path: PathBuf,
    off: PathBuf,
    /// The commit history was read up to, so that a step with nothing to do
    /// opens nothing. Held while one reads or the switch is turned.
    read_to: Mutex<Option<String>>,
}

impl OldTexts {
    pub(crate) fn new(root: &Path) -> OldTexts {
        OldTexts {
            path: root.join(OLD_TEXT_PATH),
            off: root.join(OFF_PATH),
            read_to: Mutex::new(None),
        }
    }

    pub(crate) fn on(&self) -> bool {
        !self.off.exists()
    }

    fn reading(&self) -> std::sync::MutexGuard<'_, Option<String>> {
        self.read_to.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Turns it on or off. Off removes the file; history stays as it is.
    pub(crate) fn set(&self, on: bool) -> Result<()> {
        let mut read_to = self.reading();
        if on {
            return match std::fs::remove_file(&self.off) {
                Err(err) if err.kind() != std::io::ErrorKind::NotFound => Err(err.into()),
                _ => Ok(()),
            };
        }
        crate::local_paths::check(&self.off)?;
        if let Some(dir) = self.off.parent() {
            std::fs::create_dir_all(dir)?;
        }
        crate::atomic::write_atomic(&self.off, b"off\n")?;
        *read_to = None;
        if !self.path.exists() {
            return Ok(());
        }
        // Emptied first: where another window has it open it cannot always be
        // removed, and what it held is gone all the same.
        crate::sqlite_file::empty(&crate::sqlite_file::connect(&self.path)?)?;
        for suffix in ["", "-wal", "-shm"] {
            let mut file = self.path.as_os_str().to_owned();
            file.push(suffix);
            let _ = std::fs::remove_file(file);
        }
        Ok(())
    }

    /// Reads on for a short while. Whether more is left.
    pub(crate) fn read(&self, history: &History) -> Result<bool> {
        let mut read_to = self.reading();
        if !self.on() {
            return Ok(false);
        }
        let Some(head) = history.head() else {
            return Ok(false);
        };
        if read_to.as_ref() == Some(&head) && self.path.exists() {
            return Ok(false);
        }
        let reader = history.reader()?;
        let left = store::with(&self.path, |conn| step(conn, &reader, &head))?;
        *read_to = (!left).then_some(head);
        Ok(left)
    }

    pub(crate) fn state(&self, history: Option<&History>) -> Result<OldTextState> {
        let on = self.on();
        let mut state = OldTextState {
            on,
            ready: true,
            ..OldTextState::default()
        };
        if !on || history.and_then(History::head).is_none() {
            return Ok(state);
        }
        if !self.path.exists() {
            state.ready = false;
            return Ok(state);
        }
        store::with(&self.path, |conn| {
            let total = store::fact(conn, "total")?.and_then(|n| n.parse().ok());
            let total: usize = total.unwrap_or(0);
            Ok(OldTextState {
                on,
                ready: store::fact(conn, "whole")?.is_some(),
                read: total.saturating_sub(store::waiting(conn)?),
                total,
            })
        })
    }

    /// Goes through the pieces that fit `expression`, the last removed first,
    /// `most` at the most, until `see` has seen enough.
    pub(crate) fn matching(
        &self,
        expression: &str,
        most: usize,
        see: impl FnMut(Piece) -> bool,
    ) -> Result<()> {
        if !self.on() || !self.path.exists() {
            return Ok(());
        }
        let see = std::cell::RefCell::new(see);
        store::with(&self.path, |conn| {
            store::matching(conn, expression, most, |piece| (see.borrow_mut())(piece))
        })
    }
}

/// Reads commits until the time is up, as one change of the file: a step cut
/// short is done again. Whether more is left.
fn step(conn: &mut Connection, reader: &Reader, head: &str) -> Result<bool> {
    let began = Instant::now();
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if store::next(&tx)?.is_none() {
        let known = store::fact(&tx, "read_to")?;
        if known.as_deref() == Some(head) {
            return Ok(false);
        }
        // Another history than the one read: nothing in the file can be trusted.
        let known = known.filter(|id| reader.leads_to(id, head));
        if known.is_none() {
            store::clear(&tx)?;
        }
        let ids = reader.since(known.as_deref(), head)?;
        let total: usize = store::fact(&tx, "total")?.map_or(0, |n| n.parse().unwrap_or(0));
        store::enqueue(&tx, &ids)?;
        store::set_fact(&tx, "total", &(total + ids.len()).to_string())?;
        store::set_fact(&tx, "reading", head)?;
    }
    while began.elapsed() < STEP {
        let Some((num, id)) = store::next(&tx)? else {
            break;
        };
        match read_commit(&tx, reader, &id) {
            Ok(()) => {}
            // Its objects may just be moving into a pack. One that cannot be
            // read the next time either is passed over.
            Err(Error::Git(_)) if store::fact(&tx, "failed")?.as_ref() != Some(&id) => {
                store::set_fact(&tx, "failed", &id)?;
                tx.commit()?;
                return Ok(true);
            }
            Err(Error::Git(_)) => {}
            Err(err) => return Err(err),
        }
        store::done(&tx, num)?;
    }
    let mut left = store::next(&tx)?.is_some();
    if !left {
        let reached = store::fact(&tx, "reading")?.unwrap_or_default();
        store::set_fact(&tx, "read_to", &reached)?;
        store::set_fact(&tx, "whole", "yes")?;
        left = reached != head;
    }
    tx.commit()?;
    Ok(left)
}

fn read_commit(conn: &Connection, reader: &Reader, id: &str) -> Result<()> {
    reader.note_changes(id, &mut |commit, change| match change {
        NoteChange::Moved { from, to } => store::moved(conn, &from, &to),
        NoteChange::Edited(edited) => keep_removed(conn, commit, &edited),
    })
}

fn keep_removed(conn: &Connection, commit: &CommitInfo, edited: &Edited) -> Result<()> {
    let joined = edited
        .joined
        .as_ref()
        .map(|(other, base)| (words_of(other), words_of(base)));
    let told = |words: &str| {
        joined
            .as_ref()
            .is_some_and(|(other, base)| base.contains(words) && !other.contains(words))
    };
    for text in removed::removed(&edited.was, edited.now.as_deref(), &told) {
        let piece = Piece {
            path: edited.path.clone(),
            text,
            commit: commit.id.clone(),
            before: edited.before.clone(),
            removed: commit.time,
            by: commit
                .agent
                .then(|| commit.author.trim_start_matches("agent:").to_owned()),
        };
        store::keep(conn, &piece)?;
    }
    Ok(())
}
