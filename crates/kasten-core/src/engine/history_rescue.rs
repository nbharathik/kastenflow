//! A vault whose history cannot be used: it opened without it, says so, and
//! can start a new one or bring back the one its backup holds.

use serde::Serialize;

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::{self, Found, GitAsks, History, HistorySource, redacted};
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
    /// Set when nothing is damaged and the person has to say first whether
    /// the vault's `.git` folder may do what it holds.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub asks: Option<GitAsks>,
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
        Found::Asks(asks) => off(asks.said(), Some(asks)),
        Found::Broken(what) => off(what, None),
    }
}

fn off(what: String, asks: Option<GitAsks>) -> (Option<History>, HistoryNews) {
    let news = HistoryNews {
        trouble: Some(HistoryTrouble {
            what,
            off: true,
            asks,
        }),
        mended: None,
    };
    (None, news)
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
            Some(HistoryTrouble {
                what,
                off,
                asks: None,
            })
        };
        // On a line of its own, which lets go of the news.
        let opened = self.news().trouble.clone();
        opened.or_else(since)
    }

    /// What to tell the person about the history.
    pub(super) fn history_notice(&self) -> Option<String> {
        match self.history_trouble() {
            Some(HistoryTrouble {
                what, off: true, ..
            }) => Some(format!(
                "History is off: {what}. Your pages open and save as always, but no version of them is kept"
            )),
            Some(HistoryTrouble {
                what, off: false, ..
            }) => Some(format!(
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

    /// Lets the vault's `.git` folder do what it holds, on this computer, and
    /// goes on with its history. `mark` is of what the person was shown.
    pub fn trust_git_folder(&self, mark: &str, now: Instant) -> Result<()> {
        self.lock
            .hold(|| history::trust_folder(self.vault.root(), mark))?;
        self.look_at_history_again(now)
    }

    /// Goes on with the vault's history without what its `.git` folder holds
    /// that reaches out of the vault; all of it is kept beside, under
    /// another name. `mark` is of what the person was shown.
    pub fn clean_git_folder(&self, mark: &str, now: Instant) -> Result<()> {
        self.lock.hold(|| history::clean(self.vault.root(), mark))?;
        self.look_at_history_again(now)
    }

    /// Opens the history the vault opened without. What changed meanwhile is
    /// its next entry.
    fn look_at_history_again(&self, now: Instant) -> Result<()> {
        if self.has_history() {
            return Ok(());
        }
        let (history, news) = opened(history::find(self.vault.root(), &self.lock));
        let what = news.trouble.as_ref().map(|trouble| trouble.what.clone());
        *self.news() = news;
        if let Some(history) = history {
            let _ = self.history.set(history);
            self.state().outside = Some(now.millis);
        }
        self.wake_workers();
        what.map_or(Ok(()), |what| {
            Err(Error::Invalid(format!("History is off: {what}")))
        })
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
