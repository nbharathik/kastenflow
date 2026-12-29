//! A backup after a new history was started in the place of a damaged one:
//! the two share nothing, so git would neither send the one nor take the
//! other in. This computer knows which of the backup's entries it sent last.
//! The new history gets that entry as a second line it comes from, so the
//! backup goes on where it was, with every version it holds: nothing is
//! forced, and what other computers added since comes with Get latest.

use serde::{Deserialize, Serialize};

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::{GitToken, entries_before};

/// The backup a vault had when a new history was started.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Restarted {
    /// The remote.
    pub url: String,
    /// The entry last sent to it, when that is known.
    pub sent: Option<String>,
}

impl Kasten {
    /// Entries this vault had on this computer, the newest first: what the
    /// histories here name, and what was last sent to the backup.
    pub(super) fn entries_known(&self) -> Vec<String> {
        let record = self.state().backup.clone();
        let sent = record.restarted.and_then(|before| before.sent);
        entries_before(self.vault.root())
            .into_iter()
            .chain(record.pushed_head)
            .chain(sent)
            .collect()
    }

    /// A new history was started: the backup, if there is one, holds the old
    /// one, and is joined with this one when it is next reached.
    pub(super) fn backup_waits_to_be_joined(&self) {
        let mut record = self.state().backup.clone();
        let url = self.config().git.remote;
        record.restarted = url.map(|url| Restarted {
            sent: record.known_at(&url).map(str::to_owned),
            url,
        });
        record.pushed_head = None;
        record.fetched = None;
        record.fetched_from = None;
        record.behind = false;
        record.lost_history = false;
        record.failures = 0;
        record.refused = 0;
        record.failing_since = None;
        record.last_error = None;
        self.save_backup(&record);
        self.state().backup = record;
    }

    /// The newest entry of the backup's that this computer had, `tip` being
    /// the backup's newest, fetched.
    pub(super) fn shared_with_backup(&self, tip: &str) -> Option<String> {
        let history = self.history.get()?;
        self.entries_known()
            .into_iter()
            .find(|id| history.holds(tip, id))
    }

    /// Joins the history here with the one the backup at `url` holds, when a
    /// new one was started since. Does nothing in every other case, and asks
    /// the network only then.
    pub(super) fn join_after_new_start(&self, url: &str, token: Option<&GitToken>) -> Result<()> {
        let waits =
            |record: &super::BackupRecord| record.restarted.as_ref().is_some_and(|r| r.url == url);
        if !waits(&self.state().backup) {
            return Ok(());
        }
        let history = self.history_or_err()?;
        let tip = history.fetch_latest(url, token)?;
        let mut from = None;
        if let Some(tip) = &tip {
            let shared = self.shared_with_backup(tip);
            self.lock.hold(|| {
                self.commit_edits_held(history)?;
                self.commit_external_held(history)?;
                let head = history
                    .head()
                    .ok_or_else(|| Error::Invalid("This vault's history has no entry yet".into()))?;
                if history.related(&head, tip)? {
                    return Ok(());
                }
                let shared = shared.ok_or_else(|| {
                    Error::Backup(
                        "The backup holds the history from before the new one, and nothing here tells where the two meet. Set up a new backup in Settings; the old one stays as it is.".into(),
                    )
                })?;
                history.commit_join(
                    &history.tree_of(&head)?,
                    &head,
                    &shared,
                    "history: joined with the one in the backup",
                    &[("Kasten-Op", "join_backup".to_owned())],
                )?;
                from = Some(shared);
                Ok(())
            })?;
        }
        let mut record = self.state().backup.clone();
        record.restarted = None;
        if from.is_some() {
            record.pushed_head = from;
            record.pushed_to = Some(url.to_owned());
        }
        self.save_backup(&record);
        self.state().backup = record;
        Ok(())
    }
}
