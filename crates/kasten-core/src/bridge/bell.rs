//! What wakes the app's side of the mailbox. The vault's one file watcher sees
//! a request appear and rings; the server sleeps until then instead of looking
//! at the folder ten times a second. A watcher can miss things (some network
//! drives report nothing), so the server trusts the bell only while it has
//! heard its own file being written, and looks by itself when it has not.

use std::path::Path;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

use super::DIR;

#[derive(Debug, Default)]
struct State {
    /// Every reason to look at the mailbox: a ring, a job done, the end.
    calls: u64,
    /// The rings of the watcher alone: they show that it works.
    rings: u64,
    /// How many watchers were started with this bell.
    watchers: u64,
}

/// The bell, shared by the watcher and the server. Cloning gives the same one.
#[derive(Debug, Clone, Default)]
pub struct Bell(Arc<(Mutex<State>, Condvar)>);

/// What the counters said at one moment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Heard {
    pub calls: u64,
    pub rings: u64,
    pub watchers: u64,
}

impl Bell {
    pub fn new() -> Bell {
        Bell::default()
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.0.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn call(&self, change: impl FnOnce(&mut State)) {
        let mut state = self.state();
        state.calls += 1;
        change(&mut state);
        self.0.1.notify_all();
    }

    /// The watcher saw a file of the mailbox change.
    pub fn ring(&self) {
        self.call(|state| state.rings += 1);
    }

    /// A watcher rings this bell from now on.
    pub(crate) fn watched(&self) {
        self.call(|state| state.watchers += 1);
    }

    /// Something else to look for: a place that came free, or the end.
    pub(super) fn nudge(&self) {
        self.call(|_| {});
    }

    pub(super) fn heard(&self) -> Heard {
        let state = self.state();
        Heard {
            calls: state.calls,
            rings: state.rings,
            watchers: state.watchers,
        }
    }

    /// Sleeps until something calls after `since`, or `limit` passes.
    pub(super) fn wait(&self, since: Heard, limit: Duration) {
        let state = self.state();
        drop(
            self.0
                .1
                .wait_timeout_while(state, limit, |now| now.calls == since.calls)
                .unwrap_or_else(|p| p.into_inner()),
        );
    }
}

/// Whether a path in the vault is the app's own sign of life or a request to
/// it: what the server wants to hear of. The answers it writes are not.
pub(crate) fn is_mail(rel: &Path) -> bool {
    rel.strip_prefix(DIR).is_ok_and(|inside| {
        inside.starts_with("requests") || inside.as_os_str() == super::alive::FILE
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_call_made_before_the_wait_is_not_lost() {
        let bell = Bell::new();
        let since = bell.heard();
        bell.ring();
        let started = std::time::Instant::now();
        bell.wait(since, Duration::from_secs(5));
        assert!(started.elapsed() < Duration::from_secs(1));
    }

    #[test]
    fn only_requests_and_the_sign_of_life_are_mail() {
        let mail = |path: &str| is_mail(Path::new(path));
        assert!(mail(".kasten/cache/bridge/requests/ab.json"));
        assert!(mail(".kasten/cache/bridge/app-alive.json"));
        assert!(!mail(".kasten/cache/bridge/replies/ab.json"));
        assert!(!mail(".kasten/cache/index.sqlite"));
        assert!(!mail("inbox/requests/a.md"));
    }
}
