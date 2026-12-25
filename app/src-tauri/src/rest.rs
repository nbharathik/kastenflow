//! Work for when the app rests: making the rest of the search index, reading
//! old versions. It begins when the vault has not changed and no window has
//! asked for anything for a while, goes in short steps with longer pauses (a
//! fifth of one processor core at most), and stops at the next change or
//! command. Once a month the backup is tried, when all else is done. With nothing left to do the thread sleeps until the vault changes.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use kasten_core::Kasten;
use tauri::Runtime;
use tauri::ipc::Invoke;

use crate::crash;

/// The app rests when nothing has happened for this long.
const CALM: Duration = Duration::from_secs(5);

/// A step is followed by this many times its own length of doing nothing.
const PAUSES: u32 = 4;

/// The shortest pause between two steps, however quick they are.
const LEAST_PAUSE: Duration = Duration::from_millis(50);

/// With nothing left to do it is still asked now and then: a setting that is
/// turned on makes work too, and changes no file of the vault.
const LOOK_AGAIN: Duration = Duration::from_secs(10 * 60);

/// Milliseconds from the program's first look at the clock to the last command.
static LAST_COMMAND: AtomicU64 = AtomicU64::new(0);

fn since_start() -> u64 {
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_millis() as u64
}

/// How long ago a window last asked for something.
fn since_command() -> Duration {
    let last = LAST_COMMAND.load(Ordering::Relaxed);
    Duration::from_millis(since_start().saturating_sub(last))
}

/// The app's commands, noting when each came.
pub fn noting<R: Runtime>(
    handler: impl Fn(Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        LAST_COMMAND.store(since_start(), Ordering::Relaxed);
        handler(invoke)
    }
}

/// How long to do nothing after a step that took `took`.
fn pause_after(took: Duration) -> Duration {
    (took * PAUSES).max(LEAST_PAUSE)
}

/// One step of what is left, the search index first. Whether more is left. A
/// step that fails is not tried again until something changes.
fn step(kasten: &Kasten) -> bool {
    let steps: [fn(&Kasten) -> kasten_core::Result<bool>; 2] =
        [Kasten::fill_search, Kasten::read_old_text];
    steps.iter().any(|step| {
        crash::caught(|| step(kasten).map_err(|err| err.to_string())).unwrap_or_else(|problem| {
            eprintln!("Work left for a quiet moment stopped: {problem}");
            false
        })
    })
}

/// Waits until the app has rested for `calm`: no change to the vault, which
/// moves its work mark, and no command. Gives the mark it rests at.
fn until_calm(kasten: &Kasten, calm: Duration, since_command: impl Fn() -> Duration) -> u64 {
    loop {
        let mark = kasten.work_mark();
        if kasten.wait_for_work(mark, calm) {
            continue;
        }
        // The vault was quiet all this time; the windows may not have been.
        let mut left = calm.saturating_sub(since_command());
        while !left.is_zero() && !kasten.wait_for_work(mark, left) {
            left = calm.saturating_sub(since_command());
        }
        if left.is_zero() {
            return mark;
        }
    }
}

/// Works through what is left, for as long as nothing happens. True when
/// nothing is left, false when a change or a command cut it short.
fn work(
    kasten: &Kasten,
    mark: u64,
    step: impl Fn(&Kasten) -> bool,
    busy: impl Fn() -> bool,
) -> bool {
    loop {
        if busy() || kasten.work_mark() != mark {
            return false;
        }
        let began = Instant::now();
        if !step(kasten) {
            return true;
        }
        if kasten.wait_for_work(mark, pause_after(began.elapsed())) {
            return false;
        }
    }
}

/// The monthly trial of the backup, when it is due: never on battery, nor over
/// a line that is paid by what goes over it. A fault is not told: it is tried
/// again the next day, and the state of the backup says when it is out of reach.
fn try_backup(kasten: &Kasten, work: &Path) {
    let now = kasten_core::Instant::now();
    if !kasten.backup_trial_due(now.millis)
        || !crate::line::now().allows(kasten.backup_trial_bytes())
    {
        return;
    }
    let tried = crash::caught(|| kasten.try_backup(work, now).map_err(|err| err.to_string()));
    if let Err(problem) = tried {
        eprintln!("The backup could not be tried this time: {problem}");
    }
}

/// Starts the thread; it lives as long as the app. `cache`: where the backup is
/// restored to for a moment when it is tried.
pub fn start(kasten: Arc<Kasten>, cache: Option<PathBuf>) {
    let started = std::thread::Builder::new()
        .name("kasten-rest".into())
        .spawn(move || {
            loop {
                let mark = until_calm(&kasten, CALM, since_command);
                if work(&kasten, mark, step, || since_command() < CALM) {
                    if let Some(cache) = &cache {
                        try_backup(&kasten, cache);
                    }
                    kasten.wait_for_work(mark, LOOK_AGAIN);
                }
            }
        });
    if let Err(err) = started {
        eprintln!("The search index is not made while the app rests: {err}");
    }
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use super::*;

    fn vault() -> (std::path::PathBuf, Kasten) {
        let dir = std::env::temp_dir().join(format!(
            "kasten-rest-{}",
            kasten_core::ulid_at(kasten_core::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join(".kasten")).unwrap();
        let kasten = Kasten::open(&dir).unwrap();
        (dir, kasten)
    }

    #[test]
    fn a_step_costs_at_most_a_fifth_of_the_time() {
        let took = Duration::from_millis(100);
        assert_eq!(pause_after(took), Duration::from_millis(400));
        assert_eq!(pause_after(Duration::ZERO), LEAST_PAUSE);
    }

    #[test]
    fn it_works_until_nothing_is_left() {
        let (dir, kasten) = vault();
        let left = Cell::new(3);
        let one = |_: &Kasten| {
            left.set(left.get() - 1);
            left.get() > 0
        };
        assert!(work(&kasten, kasten.work_mark(), one, || false));
        assert_eq!(left.get(), 0);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_change_or_a_command_stops_it() {
        let (dir, kasten) = vault();
        let steps = Cell::new(0);
        let mark = kasten.work_mark();
        let changes = |k: &Kasten| {
            steps.set(steps.get() + 1);
            k.wake_workers();
            true
        };
        assert!(!work(&kasten, mark, changes, || false));
        assert_eq!(steps.get(), 1, "the change is seen after the step");
        let counts = |_: &Kasten| {
            steps.set(steps.get() + 1);
            true
        };
        assert!(!work(&kasten, kasten.work_mark(), counts, || steps.get() == 3));
        assert_eq!(steps.get(), 3);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn it_waits_for_the_windows_to_be_quiet_too() {
        let (dir, kasten) = vault();
        let calm = Duration::from_millis(40);
        let began = Instant::now();
        // A command came in 60 ms after the start.
        let since = || began.elapsed().saturating_sub(Duration::from_millis(60));
        until_calm(&kasten, calm, since);
        assert!(began.elapsed() >= Duration::from_millis(100));
        let _ = std::fs::remove_dir_all(dir);
    }
}
