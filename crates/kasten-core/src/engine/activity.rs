//! What the status bar shows, and nothing more: how the backup stands, the
//! copies a conflict left, proposals waiting for review, and files the index
//! has not taken yet. The bar asks after every save, so this leaves out what
//! `health` adds up for the Health view (counts of notes, assets and sources,
//! the trash, the last check, the history log) and what costs a walk of the
//! vault. The board and deck copies come from the same kept lists `health`
//! reads, so once those are kept (`memo_walks`) a note save makes no walk.
//! A read: it commits nothing and writes nothing.

use serde::Serialize;

use super::{BackupFileStatus, HistoryTrouble, Kasten, WhileAway};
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
    /// The copies a save, Get latest or a sync app left, by path.
    pub conflicts: Vec<String>,
    /// Why the vault is open without the history it has, if it is.
    pub history_trouble: Option<HistoryTrouble>,
    /// The entry of what changed while the app was closed, to tell once.
    pub away: Option<WhileAway>,
    pub index: ActivityIndex,
    /// Folders that could not be read, by path.
    pub unread: Vec<String>,
    /// Why the settings file is not in force, in a sentence, while it is not.
    pub settings: Option<String>,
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
        let copies = self.copies(&walked);
        let conflicts = copies.into_iter().map(|copy| copy.path).collect();
        let history_trouble = self.history_trouble();
        let away = self.while_away();
        let backup_file = Some(self.backup_file_status(now))
            .filter(|status| status.state != BackupState::Off || status.last_written.is_some());
        // Each lock is taken and let go on its own line (see `health`).
        let unindexed = self.state().unindexed.len();
        let settings = self.settings_trouble();
        let notices = self.notices();
        Activity {
            backup: self.backup_status(now),
            backup_file,
            proposals: self.proposals().map_or(0, |p| p.len()),
            conflicts,
            history_trouble,
            away,
            index: ActivityIndex { unindexed },
            unread: self.vault.unread(),
            settings,
            notices,
        }
    }
}
