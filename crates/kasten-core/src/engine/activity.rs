//! What the status bar shows, and nothing more: how the backup stands, the
//! copies a conflict left, proposals waiting for review, and files the index
//! has not taken yet. The bar asks after every save, so this leaves out what
//! `health` adds up for the Health view (counts of notes, assets and sources,
//! the trash, the last check, the history log) and what costs a walk of the
//! vault. The board and deck copies come from the same kept lists `health`
//! reads, so once those are kept (`memo_walks`) a note save makes no walk.
//! A read: it commits nothing and writes nothing.

use serde::Serialize;

use super::{BackupFileStatus, Kasten};
use crate::history::{BackupState, BackupStatus};

/// The part of the index report the bar shows.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityIndex {
    /// Files an op wrote that the index could not take yet.
    pub unindexed: usize,
}

/// The fields of `Health` the status bar reads, in the same shapes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    pub backup: BackupStatus,
    /// The backup files; none while there is no sign of any.
    pub backup_file: Option<BackupFileStatus>,
    /// Proposals waiting for review.
    pub proposals: usize,
    /// `(conflict …)` copies a save or a sync left, by path.
    pub conflicts: Vec<String>,
    pub index: ActivityIndex,
    /// What to tell the person, a sentence each (see `Health`).
    pub notices: Vec<String>,
}

impl Kasten {
    /// How the vault stands for the status bar. Reads only: whatever cannot
    /// be read shows as empty or off rather than failing the report.
    pub fn activity(&self, now: u64) -> Activity {
        let walked = self
            .walk_facts(&[".canvas", ".deck", ".drawio"])
            .unwrap_or_default();
        let conflicts = self.conflict_copies(&walked);
        let backup_file = Some(self.backup_file_status(now))
            .filter(|status| status.state != BackupState::Off || status.last_written.is_some());
        // Each lock is taken and let go on its own line (see `health`).
        let unindexed = self.state().unindexed.len();
        let notices = self.notices();
        Activity {
            backup: self.backup_status(now),
            backup_file,
            proposals: self.proposals().map_or(0, |p| p.len()),
            conflicts,
            index: ActivityIndex { unindexed },
            notices,
        }
    }
}
