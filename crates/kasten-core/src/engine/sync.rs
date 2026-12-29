//! One sync with the backup: what waits here goes into history, what other
//! computers and the phone sent is joined with it, the phone's captures are
//! taken in, and the result is pushed. The history and the network are those
//! of Get latest and of the scheduled push; this only puts them in order.
//!
//! - Nothing is ever forced. A push the backup refuses, because somebody was
//!   quicker, means: fetch, join and try again, a few times.
//! - Each step leaves the vault whole, so power lost between two of them
//!   costs nothing: the next sync goes on from there.
//! - A page both changed in the same place stays as it is here, with the
//!   other version beside it until somebody chooses (`clashes`).

use std::sync::TryLockError;
use std::sync::atomic::Ordering;

use super::push::words;
use super::{Kasten, LatestOutcome};
use crate::backup::{GetLatest, Held, SyncAnswer, Synced};
use crate::error::{Error, Result};
use crate::history::{BEHIND, History, redacted};
use crate::time::Instant;

/// How often a push that somebody was quicker than is tried again at once.
const TRIES: usize = 4;

/// At least this long between two pushes, however often pages are left.
pub(super) const BETWEEN_MS: u64 = 30_000;

/// Says that a sync runs while it lives.
struct Running<'a>(&'a Kasten);

impl<'a> Running<'a> {
    fn start(kasten: &'a Kasten) -> Running<'a> {
        kasten.syncing.store(true, Ordering::Relaxed);
        Running(kasten)
    }
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        self.0.syncing.store(false, Ordering::Relaxed);
    }
}

fn is_capture(path: &str) -> bool {
    path.starts_with("inbox/web/")
}

impl Kasten {
    /// Syncs with the backup. `unsaved_edits` is whether an open page has
    /// edits not yet saved, which only the app knows: nothing is brought in
    /// under them. `by_hand`: the person asked, so the settings that keep
    /// KastenFlow from doing it by itself do not count, and a sync that is
    /// under way is waited for.
    pub fn sync(&self, now: Instant, unsaved_edits: bool, by_hand: bool) -> Result<SyncAnswer> {
        let _turn = match self.sync_turn.try_lock() {
            Ok(turn) => turn,
            Err(TryLockError::Poisoned(poisoned)) => poisoned.into_inner(),
            Err(TryLockError::WouldBlock) if by_hand => {
                self.sync_turn.lock().unwrap_or_else(|p| p.into_inner())
            }
            // The one under way sends the same.
            Err(TryLockError::WouldBlock) => return Ok(SyncAnswer::Synced(Synced::default())),
        };
        let held = |why| Ok(SyncAnswer::Held { why });
        let (Some(history), Some(url)) = (self.history.get(), self.confirmed_remote()) else {
            return held(Held::NoBackup);
        };
        let mode = self.config().get_latest_mode();
        if !by_hand && mode == GetLatest::Manual {
            return held(Held::Manual);
        }
        if self.state().backup.lost_for(&url) {
            return held(Held::LostHistory);
        }
        if unsaved_edits {
            return held(Held::UnsavedEdits);
        }
        let _running = Running::start(self);
        let done = self.sync_in_turn(history, &url, now, mode == GetLatest::Ask && !by_hand);
        let mut state = self.state();
        state.backup.last_checked = Some(now.millis);
        match &done {
            Ok(SyncAnswer::Synced(_)) => {
                state.backup.offline = false;
                state.backup.last_sync = Some(now.millis);
                state.backup.failures = 0;
                state.backup.failing_since = None;
                if !state.backup.lost_history {
                    state.backup.last_error = None;
                }
                let record = state.backup.clone();
                drop(state);
                self.save_backup(&record);
            }
            Ok(_) => state.backup.offline = false,
            Err(err) => {
                state.backup.offline = crate::history::unreachable(err);
                // A sign-in that is refused, say: a push that failed has said so itself.
                if !state.backup.offline && state.backup.last_attempt != Some(now.millis) {
                    state.backup.failures += 1;
                    state.backup.failing_since.get_or_insert(now.millis);
                    state.backup.last_error = Some(words(err));
                    let record = state.backup.clone();
                    drop(state);
                    self.save_backup(&record);
                }
            }
        }
        done
    }

    fn sync_in_turn(
        &self,
        history: &History,
        url: &str,
        now: Instant,
        ask: bool,
    ) -> Result<SyncAnswer> {
        // One stopped part way (power lost) is finished before anything else.
        let mut all = Synced::default();
        if let Some(finished) = self.finish_get_latest(now)? {
            // Nobody heard yet what that one brought.
            all.brought += 1;
            all.files += finished.changed.len();
            all.copies.extend(finished.copies);
            all.set_aside.extend(finished.set_aside);
            all.agents_freer |= finished.agents_freer;
        }
        for _ in 0..TRIES {
            if let Some(stop) = self.bring_in(history, url, now, ask, &mut all)? {
                return Ok(stop);
            }
            let taken = self.take_in_captures(now)?;
            if taken.lines > 0 {
                // Undo takes back one entry: with more than one there is none to offer.
                all.captured.commit = taken.commit.filter(|_| all.captured.lines == 0);
                all.captured.lines += taken.lines;
            }
            self.commit_edits()?;
            self.commit_external()?;
            let waiting = self.unpushed_for(history, url);
            if waiting == 0 {
                return Ok(SyncAnswer::Synced(all));
            }
            match self.push(now.millis) {
                Ok(()) => {
                    all.sent += usize::try_from(waiting).unwrap_or(usize::MAX);
                    return Ok(SyncAnswer::Synced(all));
                }
                // Somebody was quicker: their changes come in first.
                Err(err) if err.to_string().contains(BEHIND) => {}
                Err(err) => return Err(err),
            }
        }
        Err(Error::Backup(
            "The backup kept changing while this computer sent its changes. They are safe here and go with the next sync".into(),
        ))
    }

    /// Brings in what the backup has and this vault lacks, joining the two
    /// where both changed. Some when that must not go on by itself.
    fn bring_in(
        &self,
        history: &History,
        url: &str,
        now: Instant,
        ask: bool,
        all: &mut Synced,
    ) -> Result<Option<SyncAnswer>> {
        let token = self.git_token();
        let hide = |err: Error| redacted(err, token.as_ref());
        let sent = self.sent_to(url);
        // A backup that no longer holds what was sent to it was rewritten:
        // nothing goes in or out until the person has chosen.
        let lost = |tip: &str| sent.as_ref().is_some_and(|sent| !history.holds(tip, sent));
        let stop = || {
            self.stop_for_lost_history(now.millis);
            Ok(Some(SyncAnswer::Held {
                why: Held::LostHistory,
            }))
        };
        // A cheap look first: nothing is fetched when there is nothing new.
        let Some(there) = history.remote_head(url, token.as_ref()).map_err(hide)? else {
            if let Some(sent) = &sent {
                self.forget_sent(url, sent);
            }
            return Ok(None);
        };
        let Some(before) = history.head() else {
            return Err(Error::Invalid(
                "This vault's history has no commit yet".into(),
            ));
        };
        if history.holds(&before, &there) {
            if lost(&there) {
                return stop();
            }
            self.note_fetched(url, &there);
            return Ok(None);
        }
        let Some(theirs) = history.fetch_latest(url, token.as_ref()).map_err(hide)? else {
            return Ok(None);
        };
        if lost(&theirs) {
            return stop();
        }
        if !history.related(&before, &theirs)? {
            return Ok(Some(SyncAnswer::Held {
                why: Held::Unrelated,
            }));
        }
        if ask {
            return Ok(Some(SyncAnswer::Available));
        }
        self.note_fetched(url, &theirs);
        let Some(latest) = self.take_latest(history, &theirs, now, false)? else {
            return Ok(None);
        };
        if latest.outcome == LatestOutcome::UpToDate {
            return Ok(None);
        }
        let news = history.commits_beyond(&theirs, &[before.as_str()]);
        all.brought += usize::try_from(news).unwrap_or(usize::MAX);
        all.files += latest.changed.len();
        all.captured.notes += self.new_captures(&latest.changed);
        all.copies.extend(latest.copies);
        all.set_aside.extend(latest.set_aside);
        all.agents_freer |= latest.agents_freer;
        Ok(None)
    }

    /// How many of `changed` are notes from the phone that stay in the inbox.
    fn new_captures(&self, changed: &[String]) -> usize {
        changed
            .iter()
            .filter(|path| is_capture(path))
            .filter_map(|path| Some((path, self.vault.read(path).ok()?.text)))
            .filter_map(|(path, text)| crate::captures::read(path, &text))
            .filter(|capture| capture.day.is_none())
            .count()
    }

    /// Asks for a push soon, as when a page is left: what waits goes into
    /// history now, and the push does not wait for the pause in writing, only
    /// for the least time between two.
    pub fn sync_soon(&self, now: u64) -> Result<()> {
        if self.history.get().is_none() {
            return Ok(());
        }
        self.commit_edits()?;
        self.state().push_soon = Some(now);
        self.wake_workers();
        Ok(())
    }

    /// Whether a sync is under way.
    pub fn syncing(&self) -> bool {
        self.syncing.load(Ordering::Relaxed)
    }
}
