//! The engine's side of changes noted on disk while they are made
//! (crate::underway): which ones are, and what follows when one was cut short.

use super::{Kasten, Revision};
use crate::history::{Actor, History};
use crate::underway::Underway;

/// The op of a board batch that makes or takes back notes.
pub(super) const TURNS_NOTES: &str = "board_notes";

impl Kasten {
    /// Notes the change `actor` is about to make by `op`: an agent's, and any
    /// batch, and stickies that become notes or notes that become stickies:
    /// cut short, the words would be in neither place, or in both. A page that
    /// becomes a project is noted as well: its sub-pages go with it, or none.
    /// A person's own typing is not: what they wrote is never put back.
    pub(super) fn note_change(&self, actor: &Actor, op: &str) -> Option<Underway> {
        if !actor.is_agent() && !["batch", TURNS_NOTES, super::into_project::OP].contains(&op) {
            return None;
        }
        let head = self.history.get().and_then(History::head);
        Underway::start(self.vault.root(), head)
    }

    /// The change failed. An op puts back what it wrote before it says so;
    /// whatever it could not is put back here, and is not left for the next
    /// commit to take in as somebody's edit.
    pub(super) fn change_failed(&self, underway: Option<Underway>) {
        let left = underway.map(Underway::failed).unwrap_or_default();
        if !left.is_empty() {
            self.refresh_or_later(&left);
            self.bump(&left);
        }
    }

    /// The index and the counters follow the files of a change that was cut
    /// short and put back, if there was one.
    pub(super) fn follow_put_back(&self) -> Option<Revision> {
        let paths = self.lock.take_put_back();
        (!paths.is_empty()).then(|| {
            self.refresh_or_later(&paths);
            self.bump(&paths)
        })
    }
}
