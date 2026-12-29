//! Looking at the whole vault again, for when the watcher lost track of a
//! burst (an error, an overflowed buffer) or the computer slept and the
//! watcher never reported what changed meanwhile. Nothing is written to the
//! vault: the index is caught up with the files, what the engine kept about
//! files is forgotten, and the change counters move so the window reads again.

use super::Kasten;
use crate::error::Result;

impl Kasten {
    /// Catches the index up with the notes on disk (the same step that runs
    /// when the vault is opened), forgets the kept lists of files and the
    /// facts read from boards and decks, and counts a change to every kind of
    /// file. Returns how many notes the index had to take again. The commit
    /// worker is told, so what changed outside is committed after its quiet
    /// spell as any outside change is.
    pub fn rescan(&self, now: u64) -> Result<usize> {
        self.forget_echoes(None);
        let changed = self.index().reconcile(&self.vault)?;
        self.state().outside = Some(now);
        let revision = self.bump_everything();
        self.announce(revision);
        Ok(changed)
    }
}
