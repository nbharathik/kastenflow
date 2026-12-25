//! Keeping the history out of an agent's reach (history/shelter.rs): when it
//! is held anew, and when it is brought back.

use std::path::{Path, PathBuf};

use super::super::Kasten;
use crate::error::Result;
use crate::history::History;
use crate::time::Instant;

/// While an agent works, the history is held anew this often, whatever it holds.
const EVERY_MS: u64 = 60_000;
/// And this soon when it has new entries.
const GROWN_MS: u64 = 3_000;

/// Where the history is held, and when it was last.
#[derive(Debug, Clone)]
pub(in crate::engine) struct Shelter {
    dir: PathBuf,
    last: Option<u64>,
}

impl Kasten {
    /// Says where the history is held while an agent works: a folder of the
    /// app's own, outside the vault. Without one, an agent that deletes the
    /// vault's `.git` takes history with it.
    pub fn guard_shelter(&self, dir: &Path) {
        self.state().shelter = Some(Shelter {
            dir: dir.to_owned(),
            last: None,
        });
    }

    /// Holds the history as it is now, when that is due. With the write lock held.
    pub(super) fn hold_history(&self, history: &History, now: u64, at_once: bool) -> Result<()> {
        let Some(shelter) = self.state().shelter.clone() else {
            return Ok(());
        };
        let due = shelter.last.is_none_or(|last| {
            now >= last.saturating_add(EVERY_MS)
                || (now >= last.saturating_add(GROWN_MS) && history.has_grown_since(&shelter.dir))
        });
        if !(due || at_once) || crate::history::is_gone(&self.root().join(".git")) {
            return Ok(());
        }
        // A history held there that is not in this one is the only one left of it.
        if !crate::history::is_gone(&shelter.dir) && !history.has_sheltered(&shelter.dir) {
            let aside = format!("{}-{now}", shelter.dir.display());
            std::fs::rename(&shelter.dir, aside)?;
        }
        history.shelter(&shelter.dir)?;
        if let Some(held) = self.state().shelter.as_mut() {
            held.last = Some(now);
        }
        Ok(())
    }

    /// The clock's look while an agent works: history is in its place, and held.
    /// True when it had to be brought back.
    pub(in crate::engine) fn guard_tick(&self, history: &History, now: u64) -> Result<bool> {
        if self.state().guards.is_empty() {
            return Ok(false);
        }
        self.lock.hold(|| {
            // Also what no file tells of, as a reset that leaves the files alone.
            let back = self.history_from_shelter()? | history.guard_mend()?;
            if back {
                // What the held history does not have yet is taken in soon.
                let mut state = self.state();
                state.outside.get_or_insert(now);
                state.outside_since.get_or_insert(now);
            }
            self.hold_history(history, now, false)?;
            Ok(back)
        })
    }

    /// Brings the history back when an agent deleted it or put another in
    /// its place, and says whether it had to. The other one is set aside, not deleted. With the write lock held.
    pub(in crate::engine) fn history_from_shelter(&self) -> Result<bool> {
        let shelter = {
            let state = self.state();
            if state.guards.is_empty() {
                return Ok(false);
            }
            state.shelter.clone()
        };
        let Some(shelter) = shelter else {
            return Ok(false);
        };
        let Some(history) = self.history.get() else {
            return Ok(false);
        };
        let gone = crate::history::is_gone(&self.root().join(".git")) || history.guard_lost();
        if gone && !crate::history::is_gone(&shelter.dir) {
            history.replace(|| {
                crate::history::take_the_place(self.root(), &shelter.dir, Instant::now())
            })?;
            history.guard_anew(true)?;
            let live: Vec<String> = self.state().guards.iter().map(|s| s.id.clone()).collect();
            for id in live {
                self.change_guard_session(&id, |s| s.history_mended += 1)?;
            }
            return Ok(true);
        }
        Ok(false)
    }

    /// At a start after an agent and the app went at once: history an agent
    /// deleted is put back in its place, and opened.
    pub(super) fn history_after_a_crash(&self) -> Result<()> {
        let shelter = self.state().shelter.clone();
        if let Some(shelter) = &shelter
            && self
                .lock
                .hold(|| crate::history::bring_back(self.root(), &shelter.dir))?
        {
            self.start_history()?;
        }
        // The branch may have been moved back too, with nobody there to see it.
        if let (Some(shelter), Some(history)) = (&shelter, self.history.get()) {
            history.guard_from(&shelter.dir);
        }
        Ok(())
    }

    /// The hold is no longer needed: the last session is over, and the vault's
    /// history has all of it.
    pub(super) fn leave_shelter(&self, history: &History) {
        let shelter = self.state().shelter.clone();
        if let Some(shelter) = shelter
            && !crate::history::is_gone(&self.root().join(".git"))
            && history.has_sheltered(&shelter.dir)
        {
            // The app's own folder; one that cannot go now is written over next time.
            let _ = std::fs::remove_dir_all(&shelter.dir);
        }
    }
}
