//! Packing the history while the app rests (history/packing.rs): not while
//! somebody types, nor while files change, and at most once an hour looked at.

use super::Kasten;
use super::backup_file::IDLE;
use crate::error::Result;
use crate::history::Packed;
use crate::time::Instant;

const LOOK_EVERY: u64 = 60 * 60 * 1000;

impl Kasten {
    /// Packs the history when there is enough to pack and nothing has changed
    /// for a while. Ends where it is as soon as something does, or when `stop`
    /// says so, and goes on at a later call. None when there was nothing to do.
    pub fn pack_history_if_resting(
        &self,
        now: u64,
        stop: &dyn Fn() -> bool,
    ) -> Option<Result<Packed>> {
        let history = self.history.get()?;
        let looked = self.state().packing_looked;
        if looked.is_some_and(|at| now < at.saturating_add(LOOK_EVERY))
            || !self.quiet_for(now, IDLE)
        {
            return None;
        }
        let worth = history.worth_packing();
        let resting = || self.quiet_for(Instant::now().millis, IDLE);
        let done = worth.then(|| self.pack_history(&|| stop() || !resting()));
        if resting() && !stop() {
            self.state().packing_looked = Some(now);
        }
        done
    }

    /// Packs the history now. Every version stays; `stop` ends it at any
    /// point without harm.
    pub fn pack_history(&self, stop: &dyn Fn() -> bool) -> Result<Packed> {
        self.history_or_err()?
            .pack(&|step| self.lock.hold(step), stop)
    }
}
