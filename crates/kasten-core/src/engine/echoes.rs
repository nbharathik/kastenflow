//! The engine's own writes, as the watcher tells of them a moment later. An op
//! has indexed, counted and announced its files by then: taking the echo for a
//! change made outside did all of it a second time after every save, and set
//! the clock to look through the whole vault for something to commit. So each
//! op notes what its files looked like when it was done with them, and a file
//! that still looks like that brings no news. Anyone else's write changes the
//! time, the size or the file itself, and is taken in as before. A file an op
//! took away is noted as gone. Gone looks the same whoever did it, so whatever
//! else takes files into the index (a rescan, a commit of what changed outside)
//! makes the notes of its files forgotten.

use std::collections::HashMap;
use std::fs;
use std::io::ErrorKind;
use std::sync::{Mutex, MutexGuard};
use std::time::SystemTime;

use super::Kasten;

/// More files than this are not remembered: their echoes are read again.
const MOST: usize = 4096;

/// A file as it was seen: when it was written, its size and its `mark`. None
/// when it was gone.
type Look = Option<(SystemTime, u64, u128)>;

/// Which file it is and when it last changed in any way, where the system says.
#[cfg(unix)]
fn mark(meta: &fs::Metadata) -> u128 {
    use std::os::unix::fs::MetadataExt;
    let changed = (meta.ctime() as u128) << 30 | meta.ctime_nsec() as u128;
    changed ^ (u128::from(meta.ino()) << 64)
}

#[cfg(not(unix))]
fn mark(meta: &fs::Metadata) -> u128 {
    meta.created()
        .ok()
        .and_then(|at| at.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map_or(0, |at| at.as_nanos())
}

#[derive(Default)]
pub(super) struct Echoes(Mutex<HashMap<String, Look>>);

impl Kasten {
    fn echoes(&self) -> MutexGuard<'_, HashMap<String, Look>> {
        self.echoes.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// What the file looks like now, or none when that cannot be told.
    fn look(&self, path: &str) -> Option<Look> {
        match fs::symlink_metadata(self.root().join(path)) {
            Ok(meta) => Some(Some((meta.modified().ok()?, meta.len(), mark(&meta)))),
            Err(err) if err.kind() == ErrorKind::NotFound => Some(None),
            Err(_) => None,
        }
    }

    /// Notes the files an op has just written. Called before they are read
    /// into the index, so a write that comes in between is still news. Only
    /// an engine with a watcher hears of its writes again.
    pub(super) fn expect_echoes(&self, paths: &[String]) {
        if !self.keeps_walks() {
            return;
        }
        let mut echoes = self.echoes();
        if echoes.len() + paths.len() > MOST {
            echoes.clear();
        }
        for path in paths.iter().take(MOST) {
            match self.look(path) {
                Some(look) => echoes.insert(path.clone(), look),
                None => echoes.remove(path),
            };
        }
    }

    /// Every report about these files is news again (about all of them, with none given).
    pub(super) fn forget_echoes(&self, paths: Option<&[String]>) {
        let mut echoes = self.echoes();
        match paths {
            Some(paths) => echoes.retain(|path, _| !paths.contains(path)),
            None => echoes.clear(),
        }
    }

    /// The paths among `told` that somebody else changed, or that the index
    /// still has to take.
    pub(super) fn news_among(&self, told: &[String]) -> Vec<String> {
        let waiting = self.state().unindexed.clone();
        let mut echoes = self.echoes();
        let mut news = Vec::new();
        for path in told {
            let own = echoes
                .get(path)
                .is_some_and(|was| self.look(path) == Some(*was));
            if !own || waiting.contains(path) {
                echoes.remove(path);
                news.push(path.clone());
            }
        }
        news
    }
}
