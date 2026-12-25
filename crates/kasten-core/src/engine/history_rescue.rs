//! A vault whose history cannot be used: it opened without it, says so, and
//! can start a new one or bring back the one its backup holds.

use serde::Serialize;

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::{self, Found, History, HistorySource, redacted};
use crate::time::Instant;

/// Why the vault is open without its history.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryTrouble {
    /// What is wrong, as the rest of a sentence that starts with "History is
    /// off:" (or "Nothing is backed up:"), without a full stop.
    pub what: String,
    /// Whether no version is kept until it is put right. Otherwise history
    /// goes on, on this computer alone.
    pub off: bool,
}

/// What was found out about the history when the vault opened.
#[derive(Debug, Default)]
pub(super) struct HistoryNews {
    trouble: Option<HistoryTrouble>,
    /// A sentence about what was put right.
    mended: Option<String>,
}

/// `found` as the history to go on with, and what to say about it.
pub(super) fn opened(found: Found) -> (Option<History>, HistoryNews) {
    match found {
        Found::None => (None, HistoryNews::default()),
        Found::Open(history, mended) => (
            Some(*history),
            HistoryNews {
                trouble: None,
                mended,
            },
        ),
        Found::Broken(what) => (
            None,
            HistoryNews {
                trouble: Some(HistoryTrouble { what, off: true }),
                mended: None,
            },
        ),
    }
}

impl Kasten {
    fn news(&self) -> std::sync::MutexGuard<'_, HistoryNews> {
        self.history_news.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Why this vault has no history to go on with, or none that a backup
    /// can take, though there is one: found when it opened, or since.
    pub fn history_trouble(&self) -> Option<HistoryTrouble> {
        let since = || {
            let (what, off) = self.history.get()?.trouble()?;
            Some(HistoryTrouble { what, off })
        };
        // On a line of its own, which lets go of the news.
        let opened = self.news().trouble.clone();
        opened.or_else(since)
    }

    /// What to tell the person about the history.
    pub(super) fn history_notice(&self) -> Option<String> {
        match self.history_trouble() {
            Some(HistoryTrouble { what, off: true }) => Some(format!(
                "History is off: {what}. Your pages open and save as always, but no version of them is kept"
            )),
            Some(HistoryTrouble { what, off: false }) => Some(format!(
                "Nothing is backed up: {what}. New versions are kept on this computer only"
            )),
            None => {
                let opened = self.news().mended.clone();
                opened.or_else(|| self.history.get()?.was_mended())
            }
        }
    }

    /// Sets a damaged history aside and starts a new one with everything in
    /// the vault. Returns the name the damaged one has now, in the vault's
    /// folder; None when there was nothing left to set aside.
    pub fn start_history_again(&self, now: Instant) -> Result<Option<String>> {
        let name = self.config().name;
        let aside = self.renew(|root| history::start_again(root, &name, now))?;
        self.backup_waits_to_be_joined();
        Ok(aside)
    }

    /// Sets a damaged history aside and brings back the one `source` holds.
    /// No page changes: what the backup has not got becomes the next entry.
    /// Returns what `start_history_again` does.
    pub fn history_from_backup(
        &self,
        source: &HistorySource,
        now: Instant,
    ) -> Result<Option<String>> {
        self.is_damaged()?;
        let token = match source {
            HistorySource::Remote { token, .. } => token.as_ref(),
            HistorySource::File(_) => None,
        };
        let fetched = history::fetch_whole(self.vault.root(), source, &self.entries_known())
            .map_err(|err| redacted(err, token))?;
        let aside = self.renew(|root| history::put_in_place(root, fetched, now))?;
        let mut record = self.state().backup.clone();
        record.restarted = None;
        self.save_backup(&record);
        let mut state = self.state();
        state.backup = record;
        state.outside = Some(now.millis);
        drop(state);
        self.wake_workers();
        Ok(aside)
    }

    /// `history_from_backup` from the backup this computer confirmed.
    pub fn history_from_remote(&self, now: Instant) -> Result<Option<String>> {
        let url = self.confirmed_remote().ok_or_else(|| {
            Error::Invalid("No backup is set up and confirmed on this computer".into())
        })?;
        let token = self.git_token();
        self.history_from_backup(&HistorySource::Remote { url, token }, now)
    }

    /// Whether `history_from_remote` has a backup to ask.
    pub fn has_confirmed_remote(&self) -> bool {
        self.confirmed_remote().is_some()
    }

    /// Only a history that cannot be used is ever moved.
    fn is_damaged(&self) -> Result<()> {
        if self.history_trouble().is_none() {
            return Err(Error::Invalid(
                "This vault's history is not damaged, so it stays as it is".into(),
            ));
        }
        Ok(())
    }

    fn renew(
        &self,
        make: impl FnOnce(&std::path::Path) -> Result<(History, Option<String>)>,
    ) -> Result<Option<String>> {
        let aside = self.lock.hold(|| {
            self.is_damaged()?;
            if let Some(held) = self.history.get() {
                let aside = held.replace(|| make(self.vault.root()))?;
                // The person's own doing: an agent that is watched goes on from here.
                held.guard_anew(false)?;
                return Ok(aside);
            }
            let (history, aside) = make(self.vault.root())?;
            let _ = self.history.set(history);
            Ok(aside)
        })?;
        *self.news() = HistoryNews::default();
        self.wake_workers();
        Ok(aside)
    }
}
