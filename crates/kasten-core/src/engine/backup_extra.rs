//! What the backup status says beyond the last push (changes waiting, files
//! left out for their size, a rewritten backup), and the safety branch a
//! rewritten backup's history can be saved to.

use super::Kasten;
use super::push::BackupRecord;
use crate::backup::{BackupExtras, NOT_CONFIRMED, recovered::LOST, skip};
use crate::error::{Error, Result};
use crate::history::{BackupState, BackupStatus, GitToken, History};
use crate::time::Instant;

/// What `extras` were counted for: the newest commit, and the commits the
/// backup is known to hold (the one last sent, the one last fetched).
pub(super) type ExtrasKey = (Option<String>, Vec<String>);

/// How long the size of the history's objects is kept before the folder is walked again.
const SIZE_EVERY_MS: u64 = 60_000;

impl Kasten {
    /// Whether the backup at `url` was rewritten: Some(true) when it no
    /// longer holds the commit sent from here, Some(false) when it does,
    /// None when that cannot be told (nothing sent there yet, a Get latest
    /// half done, or the backup cannot be reached right now).
    pub(super) fn backup_lost(
        &self,
        history: &History,
        url: &str,
        token: Option<&GitToken>,
    ) -> Option<bool> {
        let record = self.state().backup.clone();
        // Only a commit sent to this very remote says anything about it.
        let pushed = record
            .pushed_head
            .as_deref()
            .filter(|_| record.pushed_to.as_deref() == Some(url))?;
        if self.unfinished_get_latest() {
            return None;
        }
        history.backup_rewritten(url, token, pushed).ok()
    }

    /// The commit last sent from here to the backup at `url`, if any.
    pub(super) fn sent_to(&self, url: &str) -> Option<String> {
        let record = &self.state().backup;
        let sent = record.pushed_head.clone();
        sent.filter(|_| record.pushed_to.as_deref() == Some(url))
    }

    /// Takes the backup at `url` to hold nothing: its branch is gone (it was
    /// emptied, or made again under its old name), so all of the history waits
    /// to be sent again. `sent` is what it was taken to hold before the look: a
    /// push that went through meanwhile is not forgotten.
    pub(super) fn forget_sent(&self, url: &str, sent: &str) {
        if self.sent_to(url).as_deref() != Some(sent) {
            return;
        }
        let mut record = self.state().backup.clone();
        record.pushed_head = None;
        record.fetched = None;
        record.fetched_from = None;
        self.save_backup(&record);
        self.state().backup = record;
    }

    /// Looks whether the backup at `url` still has what was sent to it, for
    /// when nothing new waits here and no push would find out. An error when it
    /// was rewritten; one that is gone counts as empty from now on. A backup
    /// that cannot be reached now changes nothing.
    pub(super) fn check_still_there(&self, history: &History, url: &str, now: u64) -> Result<()> {
        let Some(sent) = self.sent_to(url) else {
            return Ok(());
        };
        let token = self.git_token();
        match history.remote_head(url, token.as_ref()) {
            Ok(None) => self.forget_sent(url, &sent),
            Ok(Some(_)) if self.backup_lost(history, url, token.as_ref()) == Some(true) => {
                return Err(self.stop_for_lost_history(now));
            }
            _ => {}
        }
        Ok(())
    }

    /// Records that pushes stopped for a rewritten backup; the error to give.
    pub(super) fn stop_for_lost_history(&self, now: u64) -> Error {
        let mut record = self.state().backup.clone();
        record.last_attempt = Some(now);
        record.lost_history = true;
        record.last_error = Some(LOST.to_owned());
        self.save_backup(&record);
        self.state().backup = record;
        Error::Backup(LOST.to_owned())
    }

    /// Fills in what the status holds beyond the last push.
    pub(super) fn add_backup_facts(
        &self,
        status: &mut BackupStatus,
        record: &BackupRecord,
        remote: Option<&str>,
    ) {
        let Some(history) = self.history.get() else {
            return;
        };
        status.skipped = skip::read_list(self.vault.root());
        status.left_out = history.left_out();
        status.recovered_branch.clone_from(&record.recovered_branch);
        let Some(remote) = remote else {
            return;
        };
        if record.lost_for(remote) {
            status.lost_history = true;
            status.state = BackupState::Failing;
            status.last_error = Some(LOST.to_owned());
        }
        let extras = self.extras_for(history, known_commits(record, remote));
        status.unpushed = extras.unpushed;
        status.waiting = extras.unpushed > 0;
        status.warn = extras.warn;
        status.repo_size = extras.repo_size;
    }

    /// The counts for the newest commit, kept while it and the commits the
    /// backup is known to hold stay as they are.
    fn extras_for(&self, history: &History, known: Vec<String>) -> BackupExtras {
        let key: ExtrasKey = (history.head(), known);
        let previous = self.state().backup_extras.clone();
        if let Some((kept, extras, _)) = &previous
            && *kept == key
        {
            return extras.clone();
        }
        // Counted with no lock held: the repository has its own. The size of the objects is a walk of a folder, so it is
        // looked at again only after SIZE_EVERY_MS, not for every commit the status is asked after.
        let hidden: Vec<&str> = key.1.iter().map(String::as_str).collect();
        let now = Instant::now().millis;
        let (extras, sized_at) = match &previous {
            Some((_, old, at)) if now.saturating_sub(*at) < SIZE_EVERY_MS => {
                (history.extras_sized(&hidden, old.repo_size), *at)
            }
            _ => (history.extras(&hidden), now),
        };
        self.state().backup_extras = Some((key, extras.clone(), sized_at));
        extras
    }

    /// How many commits the backup at `url` lacks, as far as is known here.
    pub(super) fn unpushed_for(&self, history: &History, url: &str) -> u32 {
        let record = self.state().backup.clone();
        self.extras_for(history, known_commits(&record, url))
            .unpushed
    }

    /// Notes what Get latest fetched from the backup at `url`, so what it
    /// brought in is not counted as waiting.
    pub(super) fn note_fetched(&self, url: &str, tip: &str) {
        let mut record = self.state().backup.clone();
        if record.fetched.as_deref() == Some(tip) && record.fetched_from.as_deref() == Some(url) {
            return;
        }
        record.fetched = Some(tip.to_owned());
        record.fetched_from = Some(url.to_owned());
        self.save_backup(&record);
        self.state().backup = record;
    }

    /// Saves this computer's full history to a branch of its own on the
    /// backup (`kasten/recovered-<date>`), for a backup someone rewrote.
    /// A normal push to a new name: nothing there is overwritten. Answers
    /// the branch's name.
    pub fn save_full_history_to_safety_branch(&self, now: u64) -> Result<String> {
        let history = self.history_or_err()?;
        if self.config().git.remote.is_none() {
            return Err(Error::Invalid("No backup remote is set up".into()));
        }
        let Some(url) = self.confirmed_remote() else {
            return Err(Error::Invalid(NOT_CONFIRMED.into()));
        };
        let token = self.git_token();
        let date = Instant { millis: now }.day();
        let name = history
            .push_recovered(&url, token.as_ref(), &date)
            .map_err(|err| crate::history::redacted(err, token.as_ref()))?;
        let mut record = self.state().backup.clone();
        record.recovered_branch = Some(name.clone());
        self.save_backup(&record);
        self.state().backup = record;
        Ok(name)
    }
}

/// The commits the backup at `url` is known to hold from here: the one last
/// sent and the one last fetched.
fn known_commits(record: &BackupRecord, url: &str) -> Vec<String> {
    record
        .known_at(url)
        .into_iter()
        .chain(record.fetched_at(url))
        .map(str::to_owned)
        .collect()
}
