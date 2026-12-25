//! `app-alive.json`: the app says it is there. Whoever asks the app for
//! something reads it first.
//!
//! The app of this version also holds a lock on `app-alive.lock` for as long
//! as it runs, and says so in the file (`held`): whether somebody has the lock
//! is the answer then, right at once after a crash or a night's sleep, and it
//! costs no writing. The time in the file is for the programs that know only
//! that: versions up to 1.2.5 call the app closed when it is more than 15
//! seconds from their own, before or after. The app writes a time a little
//! ahead, so it can write seldom and still be there for them. An app that
//! holds no lock (an earlier one, or on a drive without locks) is told by its
//! time here too.

use std::fs::{File, OpenOptions, TryLockError};

use serde::{Deserialize, Serialize};

use super::files::{Found, Mailbox};
use super::{ALIVE_AHEAD_MS, ALIVE_MAX_AGE_MS, MAX_ALIVE_BYTES};
use crate::error::{Error, Result};
use crate::local_paths;

pub(super) const FILE: &str = "app-alive.json";
const LOCK: &str = "app-alive.lock";

/// What the app writes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Alive {
    /// Until 15 seconds after this the app counts as there (milliseconds
    /// since the Unix epoch); no more than 15 seconds ahead of the clock.
    pub time: u64,
    pub version: String,
    pub pid: u32,
    /// The app holds the lock beside this file while it runs.
    #[serde(default)]
    pub held: bool,
}

/// The app's lock, held until dropped (or until the app ends, however it does).
pub(super) struct Hold(File);

impl Hold {
    /// Whether the lock file is still the one held: a cache that was emptied
    /// took it away.
    fn in_place(&self, mailbox: &Mailbox) -> bool {
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let here = std::fs::symlink_metadata(mailbox.lock_path());
            matches!((self.0.metadata(), here), (Ok(a), Ok(b)) if a.ino() == b.ino() && a.dev() == b.dev())
        }
        // A file that is open with a lock cannot be taken away on Windows.
        #[cfg(not(unix))]
        {
            let _ = &self.0;
            mailbox.lock_path().exists()
        }
    }
}

impl Mailbox {
    fn lock_path(&self) -> std::path::PathBuf {
        self.alive_path().with_file_name(LOCK)
    }

    /// Takes the app's lock. None when it cannot be had: another app has this
    /// vault open, or the drive has no locks.
    fn hold(&self) -> Option<Hold> {
        let path = self.lock_path();
        local_paths::check(&path).ok()?;
        let mut options = OpenOptions::new();
        options.create(true).truncate(false).read(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let file = options.open(&path).ok()?;
        for _ in 0..5 {
            match file.try_lock() {
                Ok(()) => return Some(Hold(file)),
                // An asker looks whether it is free: it lets go at once.
                Err(TryLockError::WouldBlock) => {
                    std::thread::sleep(std::time::Duration::from_millis(5));
                }
                Err(TryLockError::Error(_)) => return None,
            }
        }
        None
    }

    /// Whether an app holds the lock; none when that cannot be told.
    fn is_held(&self) -> Option<bool> {
        let path = self.lock_path();
        local_paths::check(&path).ok()?;
        let file = File::open(&path).ok()?;
        match file.try_lock_shared() {
            // Let go as the file is closed.
            Ok(()) => Some(false),
            Err(TryLockError::WouldBlock) => Some(true),
            Err(TryLockError::Error(_)) => None,
        }
    }

    /// The app says it is there at `now` (milliseconds since the Unix epoch),
    /// by its time alone.
    pub fn mark_alive(&self, version: &str, now: u64) -> Result<()> {
        self.write_alive(version, now, false)
    }

    /// `mark_alive` for a running app: with the lock, taken in `hold` when it
    /// is not yet or not any more, and a time that lasts until the next one.
    pub(super) fn stay_alive(
        &self,
        version: &str,
        now: u64,
        hold: &mut Option<Hold>,
    ) -> Result<()> {
        self.ensure_dirs()?;
        if hold.as_ref().is_none_or(|held| !held.in_place(self)) {
            *hold = self.hold();
        }
        self.write_alive(version, now + ALIVE_AHEAD_MS, hold.is_some())
    }

    fn write_alive(&self, version: &str, time: u64, held: bool) -> Result<()> {
        let alive = Alive {
            time,
            version: version.to_owned(),
            pid: std::process::id(),
            held,
        };
        let bytes = serde_json::to_vec(&alive).map_err(|e| Error::Invalid(e.to_string()))?;
        self.ensure_dirs()?;
        self.write(&self.alive_path(), &bytes)
    }

    /// What the app said, when it is there: it holds its lock, or, where that
    /// cannot be told, it said so lately (within 15 s of `now`, before or
    /// after). None when the app is closed.
    pub fn alive(&self, now: u64) -> Option<Alive> {
        let Found::Bytes(bytes) = self.read(&self.alive_path(), MAX_ALIVE_BYTES) else {
            return None;
        };
        let alive: Alive = serde_json::from_slice(&bytes).ok()?;
        let lately = now.saturating_sub(alive.time) <= ALIVE_MAX_AGE_MS
            && alive.time <= now + ALIVE_MAX_AGE_MS;
        let there = if alive.held {
            self.is_held().unwrap_or(lately)
        } else {
            lately
        };
        there.then_some(alive)
    }

    /// The app is closing: its file goes.
    pub fn clear_alive(&self) {
        self.forget(&self.alive_path());
    }
}
