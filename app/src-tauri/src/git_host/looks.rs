//! When the backup thread looks at who can see the backup repository: at the
//! start, tried again until GitHub answers, and then daily. The look itself,
//! and what follows from it, is in `visibility.rs`.

use std::sync::Arc;
use std::time::{Duration, Instant};

use kasten_core::Kasten;
use tauri::AppHandle;

use super::visibility::{check_open_vault, go_on_without_an_answer, is_paused, repo_of};

/// How long between the daily looks.
const DAY: Duration = Duration::from_secs(24 * 60 * 60);

/// How many looks are tried before the backup goes on without an answer
/// (GitHub could not be reached): the person confirmed the address, and a push
/// to an address that cannot be reached fails by itself.
const FIRST_TRIES: u64 = 3;

/// How long after a look the first answer is tried again.
const RETRY: Duration = Duration::from_secs(5);

/// How long after a look that got no answer the next is made, once the first
/// tries are over: soon after a connection is back, not a day later.
const UNANSWERED: Duration = Duration::from_secs(15 * 60);

/// What the backup thread remembers of its looks: the backup address they are
/// for, how many were made, whether the last one was answered, and when the
/// thread started or last looked. The looks belong to one address: when the
/// address changes (a backup linked or changed in Settings, another vault
/// opened) they start again, so a new GitHub address is looked at at once and
/// not a day after an answer about the last one.
pub struct Looks {
    remote: Option<String>,
    made: u64,
    answered: bool,
    since: Instant,
}

impl Default for Looks {
    fn default() -> Self {
        Self::new()
    }
}

impl Looks {
    pub fn new() -> Looks {
        Looks::for_remote(None)
    }

    fn for_remote(remote: Option<String>) -> Looks {
        Looks {
            remote,
            made: 0,
            answered: false,
            since: Instant::now(),
        }
    }

    /// Whether these looks are for `remote`.
    fn follows(&self, remote: Option<&str>) -> bool {
        self.remote.as_deref() == remote
    }

    /// How long until the next look is due when the backup address is
    /// `remote`: at once when the address is not the one looked at, at the
    /// start while no answer is known, soon after while the first answer is
    /// awaited, then a day after the last look, or sooner when that one got
    /// no answer.
    pub fn next_in(&self, remote: Option<&str>) -> Duration {
        if !self.follows(remote) {
            return Duration::ZERO;
        }
        let gap = if self.answered {
            DAY
        } else if self.made == 0 {
            Duration::ZERO
        } else if self.made < FIRST_TRIES {
            RETRY
        } else {
            UNANSWERED
        };
        gap.saturating_sub(self.since.elapsed())
    }

    /// Whether a look is due now.
    pub fn due(&self, remote: Option<&str>) -> bool {
        self.next_in(remote).is_zero()
    }
}

/// Called by the backup thread when `looks` says a look is due. Answers
/// whether the backup is paused because its repository is public.
pub fn tick(app: &AppHandle, kasten: &Arc<Kasten>, looks: &mut Looks) -> bool {
    let remote = kasten.config().git.remote;
    if !looks.follows(remote.as_deref()) {
        *looks = Looks::for_remote(remote.clone());
    }
    looks.made += 1;
    looks.since = Instant::now();
    let answer = crate::crash::caught(|| {
        Ok(tauri::async_runtime::block_on(check_open_vault(
            app, kasten,
        )))
    })
    .ok()
    .flatten();
    let on_github = repo_of(&remote.unwrap_or_default()).is_some();
    looks.answered = answer.is_some() || !on_github;
    if !looks.answered && looks.made == FIRST_TRIES {
        go_on_without_an_answer(app, kasten);
    }
    on_github && is_paused(app, kasten)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn after_an_answer_the_next_look_is_a_day_after_the_last() {
        let mut looks = Looks::new();
        looks.made = FIRST_TRIES;
        looks.answered = true;
        let wait = looks.next_in(None);
        assert!(
            wait > DAY - Duration::from_secs(60) && wait <= DAY,
            "{wait:?}"
        );
        assert!(!looks.due(None));
    }

    /// A computer that starts without a connection must not go a day without
    /// knowing whether its backup became public.
    #[test]
    fn without_an_answer_the_next_look_comes_soon() {
        let mut looks = Looks::new();
        assert!(looks.due(None));
        for (made, longest) in [(1, RETRY), (FIRST_TRIES, UNANSWERED), (9, UNANSWERED)] {
            looks.made = made;
            looks.since = Instant::now();
            let wait = looks.next_in(None);
            assert!(!wait.is_zero() && wait <= longest, "{made}: {wait:?}");
        }
    }

    #[test]
    fn a_new_backup_address_is_looked_at_at_once_even_a_day_after_an_answer() {
        // Answered for a vault with no backup (or another repository): the next look is a day away...
        let mut looks = Looks::new();
        looks.made = 1;
        looks.answered = true;
        assert!(!looks.due(None));
        // ...but a GitHub address linked since is not that address, and is looked at now.
        let linked = Some("https://github.com/ada/notes.git");
        assert!(looks.due(linked));
        assert!(!looks.follows(linked));
        // Looks made for it stand for it alone: a change to another address starts them again.
        let mut for_it = Looks::for_remote(linked.map(str::to_owned));
        for_it.made = FIRST_TRIES;
        assert!(!for_it.due(linked));
        assert!(for_it.due(Some("https://github.com/ada/other.git")));
    }
}
