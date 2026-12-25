//! The weekly check of the backup itself (backup/verify.rs): it holds the
//! commit this computer last sent, and all of it reads back whole. Nothing is
//! changed on the remote or in the vault.

use super::{Kasten, Problem, Report};
use crate::backup::{CHECK_EVERY_MS, RemoteCheck};
use crate::error::{Error, Result};
use crate::history::{History, LeftOut, redacted, unreachable};

/// A failed check is not tried again for this long.
const RETRY_AFTER_MS: u64 = 60 * 60 * 1000;

/// A backup up to this size is fetched whole to read it back. Of a larger one
/// only what is new since the last look is, not to fill a slow line each week.
const READ_WHOLE: u64 = 200 * 1024 * 1024;

impl Kasten {
    /// `verify`, and the backup read back with it when there is one. A backup
    /// that cannot be reached is a problem that `verify` itself reports.
    pub fn verify_with_backup(&self, now: u64) -> Result<Report> {
        let mut report = self.verify()?;
        let sent = self
            .confirmed_remote()
            .is_some_and(|url| self.state().backup.known_at(&url).is_some());
        if sent
            && let Ok(check) = self.verify_remote(now)
            && !check.ok
        {
            report
                .problems
                .extend(check.problems.into_iter().map(|detail| Problem {
                    kind: "backup".to_owned(),
                    path: None,
                    detail,
                }));
            self.remember_check(&report);
        }
        Ok(report)
    }

    /// Whether the weekly check of the backup is due: something was sent to
    /// it, and it was never checked or the last good check is a week old. A
    /// check that was just tried (and failed) waits an hour.
    pub fn remote_check_due(&self, now: u64) -> bool {
        if !self.has_history() {
            return false;
        }
        let Some(url) = self.confirmed_remote() else {
            return false;
        };
        let state = self.state();
        let record = &state.backup;
        if record.known_at(&url).is_none() || record.lost_for(&url) {
            return false;
        }
        let week_old = record
            .verified_at
            .is_none_or(|at| now >= at.saturating_add(CHECK_EVERY_MS));
        let settled = record
            .last_verify_try
            .is_none_or(|at| now >= at.saturating_add(RETRY_AFTER_MS));
        week_old && settled
    }

    /// The weekly check, when it is due; None when it is not.
    pub fn verify_remote_if_due(&self, now: u64) -> Option<Result<RemoteCheck>> {
        self.remote_check_due(now).then(|| self.verify_remote(now))
    }

    /// Reads the backup back: it must hold the commit this computer last sent
    /// it, and its history must be readable from end to end. An error when
    /// the backup cannot be reached; otherwise what was found, with the time
    /// kept as the last good check when nothing is wrong.
    pub fn verify_remote(&self, now: u64) -> Result<RemoteCheck> {
        let history = self.history_or_err()?;
        let Some(url) = self.confirmed_remote() else {
            return Err(Error::Invalid(
                "No backup is set up and confirmed on this computer to check".into(),
            ));
        };
        let record = self.state().backup.clone();
        let earlier = record.verified_at;
        let unwell = |problems: Vec<String>, objects: u32| RemoteCheck {
            ok: false,
            verified_at: earlier,
            objects,
            problems,
            left_out: self.in_no_backup(history),
        };
        let Some(sent) = record.known_at(&url).map(str::to_owned) else {
            return Ok(unwell(
                vec!["Nothing has been sent to the backup from this computer yet, so there is nothing to check".into()],
                0,
            ));
        };
        self.state().backup.last_verify_try = Some(now);
        let token = self.git_token();
        let tip = history
            .fetch_latest(&url, token.as_ref())
            .map_err(|err| redacted(err, token.as_ref()))?;
        let Some(tip) = tip else {
            return Ok(unwell(
                vec!["The backup has no copy of this vault's history".into()],
                0,
            ));
        };
        self.note_fetched(&url, &tip);
        let mut problems = Vec::new();
        if !history.holds(&tip, &sent) {
            problems.push(
                "The backup no longer holds the last change this computer sent it".to_owned(),
            );
        }
        let head = history.head();
        let known: Vec<&str> = std::iter::once(sent.as_str())
            .chain(head.as_deref())
            .collect();
        let (mut objects, unreadable) = history.read_back(&tip, &known)?;
        problems.extend(unreadable);
        if problems.is_empty()
            && history
                .history_size()
                .is_some_and(|size| size <= READ_WHOLE)
        {
            let scratch = self.root().join(".kasten/cache");
            match history.read_whole(&url, token.as_ref(), &scratch) {
                Ok(read) => objects = u32::try_from(read).unwrap_or(u32::MAX),
                Err(err) => {
                    let err = redacted(err, token.as_ref());
                    if unreachable(&err) {
                        return Err(err);
                    }
                    problems.push(format!(
                        "Part of the backup cannot be read, so it could not be restored as it is. {err}"
                    ));
                }
            }
        }
        if !problems.is_empty() {
            return Ok(unwell(problems, objects));
        }
        let mut record = self.state().backup.clone();
        record.verified_at = Some(now);
        self.save_backup(&record);
        self.state().backup = record;
        Ok(RemoteCheck {
            ok: true,
            verified_at: Some(now),
            objects,
            problems,
            left_out: self.in_no_backup(history),
        })
    }

    /// How many files of the vault no entry of history holds: ignored, too big
    /// or not readable. What an agent does to one of them cannot be put back.
    pub fn files_outside_history(&self) -> Result<usize> {
        let history = self.history.get().ok_or_else(|| {
            Error::Invalid("This vault keeps no history, so nothing in it can be put back".into())
        })?;
        let mut paths = history.left_out_everywhere()?;
        paths.extend(self.in_no_backup(history).into_iter().map(|f| f.path));
        Ok(paths.len())
    }

    /// Every file of the vault that no entry holds, so no backup either: the
    /// ones over GitHub's size and the ones that cannot be read.
    pub(super) fn in_no_backup(&self, history: &History) -> Vec<LeftOut> {
        let limit = crate::backup::SKIP_LIMIT / 1024 / 1024;
        crate::backup::skip::read_list(self.root())
            .into_iter()
            .map(|file| LeftOut {
                path: file.path,
                why: format!("it is over {limit} MiB, more than a backup takes"),
                chosen: false,
            })
            .chain(history.left_out())
            .collect()
    }
}
