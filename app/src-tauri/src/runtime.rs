//! What runs beside the commands while the app is open: the watcher, which
//! indexes changes made outside Kasten and tells the window (and rings for the
//! mailbox agents ask through), the work done while the app rests (rest.rs),
//! and the clock, which commits quiet edits, pushes backups on schedule and writes the
//! daily backup file. The clock and the backup thread sleep until their next
//! work is due or the engine reports a change (engine `wake_workers`), not on
//! a five-second beat: a quiet vault wakes them only for a safety check
//! every ten minutes.

use std::sync::Arc;
use std::time::Duration;

use kasten_core::bridge::Bell;
use kasten_core::history::BackupState;
use kasten_core::watch::{VaultWatcher, watch_with};
use kasten_core::{Instant, Kasten};
use tauri::{AppHandle, Emitter, Manager};

use crate::crash;

/// Starts the watcher and the clock; the watcher stops when dropped. `bell`
/// is the mailbox's (`bridge`): there is one watcher for the vault.
pub fn start(app: &AppHandle, kasten: Arc<Kasten>, bell: Bell) -> Option<VaultWatcher> {
    // Every change to the vault's files, whoever made it, moves a counter the
    // window's views watch. The core calls this once its write lock is free.
    let counted = app.clone();
    kasten.on_revision(move |revision| {
        crate::page_window::tell(&counted, "vault-revision", &revision);
    });
    let events = app.clone();
    let for_watch = Arc::clone(&kasten);
    let watcher = watch_with(kasten.root(), Some(bell), move |changes| {
        let paths = changes.paths;
        // A slip while indexing one change must not stop the watcher.
        let indexed = crash::caught(|| {
            // A burst the watcher could not follow: read the whole vault again
            // (the index, the kept lists of files) rather than trust what it named.
            if changes.rescan {
                for_watch
                    .rescan(Instant::now().millis)
                    .map_err(|err| err.to_string())?;
            } else {
                for_watch.outside_changes(&paths, Instant::now().millis);
            }
            Ok(())
        });
        match indexed {
            Ok(()) => {
                // To the main window only: the browser tab's webviews hear nothing.
                if changes.rescan {
                    crate::page_window::tell(&events, "vault-rescanned", ());
                }
                crate::page_window::tell(&events, "vault-changed", &paths);
                crate::automations::files_changed(&events, &paths, changes.rescan);
            }
            Err(problem) => {
                crate::page_window::tell(&events, "vault-error", problem);
            }
        }
    })
    .inspect_err(|err| {
        eprintln!("Changes made outside KastenFlow show within a few minutes: {err}")
    })
    .ok();
    // With the watcher running, every change made outside is counted, so the
    // lists of files a walk finds can be kept until a change is counted.
    // Without one the clock looks now and then, and Health says so.
    kasten.set_watching(watcher.is_some());

    crate::rest::start(Arc::clone(&kasten), app.path().app_cache_dir().ok());

    let pushing = Arc::clone(&kasten);
    let clock = app.clone();
    let started = std::thread::Builder::new()
        .name("kasten-clock".into())
        .spawn(move || {
            // A cache an earlier version committed leaves history once.
            if let Err(problem) =
                crash::caught(|| kasten.untrack_local_files().map_err(|err| err.to_string()))
            {
                crate::page_window::tell(&clock, "vault-error", problem);
            }
            // The first look only remembers what is there.
            if !kasten.watching() {
                let _ = crash::caught(|| Ok(kasten.look_outside(Instant::now().millis)));
            }
            // What changed while the app was closed, as an entry of its own.
            let away = crash::caught(|| {
                kasten
                    .take_in_while_away(Instant::now())
                    .map_err(|err| err.to_string())
            });
            match away {
                Ok(Some(_)) => {
                    crate::page_window::tell(
                        &clock,
                        "vault-committed",
                        kasten_core::Tick::default(),
                    );
                }
                Ok(None) => {}
                Err(problem) => {
                    crate::page_window::tell(&clock, "vault-error", problem);
                }
            }
            let mut last = std::time::Instant::now();
            let mut looked = last;
            loop {
                pace(&mut last);
                // Read before looking at what is pending, so a change made
                // while this round runs ends the sleep below at once.
                let mark = kasten.work_mark();
                // A slip in one tick must not end the clock, or edits
                // would stop being committed.
                let ticked = crash::caught(|| {
                    kasten
                        .commit_tick(Instant::now().millis)
                        .map_err(|err| err.to_string())
                });
                match ticked {
                    Ok(tick)
                        if tick.edits.is_some()
                            || tick.external.is_some()
                            || tick.history_back
                            || tick.pushed =>
                    {
                        crate::page_window::tell(&clock, "vault-committed", &tick);
                        crate::terminal::vault_committed(&clock);
                    }
                    Ok(_) => {}
                    Err(problem) => {
                        crate::page_window::tell(&clock, "vault-error", problem);
                    }
                }
                if !kasten.watching() && looked.elapsed() >= LOOK_OUTSIDE {
                    looked = std::time::Instant::now();
                    let found = crash::caught(|| {
                        kasten
                            .look_outside(Instant::now().millis)
                            .map_err(|err| err.to_string())
                    });
                    if let Ok(true) = found {
                        crate::page_window::tell(&clock, "vault-rescanned", ());
                        crate::page_window::tell(&clock, "vault-changed", Vec::<String>::new());
                    }
                }
                // The words of slides are read while nothing waits to be
                // committed, a few decks at a time: a change ends it.
                while kasten.work_mark() == mark
                    && kasten.commit_wait(Instant::now().millis).is_none()
                    && matches!(
                        crash::caught(|| kasten
                            .index_slides(SLIDES_STEP)
                            .map_err(|err| err.to_string())),
                        Ok(1..)
                    )
                {
                    std::thread::sleep(SLIDES_STEP);
                }
                // Keeps history quick over the years. It ends by itself as
                // soon as anybody writes, and goes on another time.
                let packed = crash::caught(|| {
                    Ok(kasten.pack_history_if_resting(Instant::now().millis, &|| false))
                });
                if let Ok(Some(Err(problem))) = packed {
                    eprintln!("History was not packed this time: {problem}");
                }
                // Sleep until the quiet spell of what waits for a commit is
                // over, or until the engine reports a change. With nothing
                // pending, only a change (or the safety limit) wakes the clock.
                let wait = kasten
                    .commit_wait(Instant::now().millis)
                    .map_or(SAFETY, |ms| Duration::from_millis(ms).min(SAFETY));
                let wait = if kasten.watching() {
                    wait
                } else {
                    wait.min(LOOK_OUTSIDE.saturating_sub(looked.elapsed()))
                };
                kasten.wait_for_work(mark, wait);
            }
        });
    if let Err(err) = started {
        eprintln!("Edits cannot be committed on schedule: {err}");
    }

    // Backups on a thread of their own: a push can wait on the network for
    // minutes, and the commits above must not wait with it.
    let backup = app.clone();
    let settings = app.path().app_config_dir().ok();
    let started = std::thread::Builder::new()
        .name("kasten-backup".into())
        .spawn(move || {
            let mut looks = crate::git_host::looks::Looks::new();
            let mut public = crate::notify::Streak::default();
            let mut pushes = crate::notify::Streak::default();
            let mut files = crate::notify::Streak::default();
            let mut last = std::time::Instant::now();
            let mut file_look = last;
            loop {
                pace(&mut last);
                let mark = pushing.work_mark();
                // Who can see the backup repository: at the start, then daily.
                if looks.due(pushing.config().git.remote.as_deref()) {
                    let paused = crate::git_host::looks::tick(&backup, &pushing, &mut looks);
                    if public.failing(paused) {
                        crate::notify::tell(&backup, crate::notify::Notice::BackupPublic);
                    }
                    // Whether backups wait or go on is in the status the window shows.
                    crate::page_window::tell(
                        &backup,
                        "vault-committed",
                        kasten_core::Tick::default(),
                    );
                }
                // The daily backup file, looked at once a minute at most.
                if file_look.elapsed() >= FILE_LOOK
                    && let Some(dir) = &settings
                {
                    file_look = std::time::Instant::now();
                    let wrote = crash::caught(|| Ok(crate::backup::file_if_due(&pushing, dir)));
                    match wrote {
                        Ok(Some(written)) => {
                            let failing = written.is_err()
                                && pushing.backup_file_status(Instant::now().millis).state
                                    == BackupState::Failing;
                            if files.failing(failing) {
                                crate::notify::tell(
                                    &backup,
                                    crate::notify::Notice::BackupFileFailing,
                                );
                            }
                            crate::page_window::tell(
                                &backup,
                                "vault-committed",
                                kasten_core::Tick::default(),
                            );
                        }
                        Ok(None) => {}
                        Err(problem) => {
                            crate::page_window::tell(&backup, "vault-error", problem);
                        }
                    }
                }
                let pushed = crash::caught(|| {
                    Ok(pushing
                        .push_if_due(Instant::now().millis)
                        .map(|pushed| pushed.is_ok()))
                });
                if let Ok(Some(worked)) = pushed {
                    let failing = !worked
                        && pushing.backup_status(Instant::now().millis).state
                            == BackupState::Failing;
                    if pushes.failing(failing) {
                        crate::notify::tell(&backup, crate::notify::Notice::BackupFailing);
                    }
                }
                match pushed {
                    Ok(Some(true)) => {
                        let tick = kasten_core::Tick {
                            pushed: true,
                            ..Default::default()
                        };
                        crate::page_window::tell(&backup, "vault-committed", &tick);
                    }
                    Ok(Some(false)) => {
                        // Somebody was quicker: the window, which knows what is
                        // being typed, has their changes brought in first.
                        if pushing.backup_status(Instant::now().millis).behind {
                            let _ = backup.emit_to(crate::closing::MAIN, "sync-wanted", ());
                        }
                        // A failed push is in the backup status, which the window reads when told.
                        let tick = kasten_core::Tick::default();
                        crate::page_window::tell(&backup, "vault-committed", &tick);
                    }
                    Ok(None) => {}
                    Err(problem) => {
                        crate::page_window::tell(&backup, "vault-error", problem);
                    }
                }
                // Sleep until the next look at the repository, push or daily
                // file is due, or until the engine reports a change. With
                // none of them waiting, only a change (or the safety limit)
                // wakes this thread.
                let mut wait = SAFETY.min(looks.next_in(pushing.config().git.remote.as_deref()));
                if let Some(ms) = pushing.push_wait(Instant::now().millis) {
                    wait = wait.min(Duration::from_millis(ms));
                }
                if let Some(dir) = &settings
                    && let Some(due) = crate::backup::file_wait(&pushing, dir)
                {
                    wait = wait.min(due.max(FILE_LOOK.saturating_sub(file_look.elapsed())));
                }
                pushing.wait_for_work(mark, wait);
            }
        });
    if let Err(err) = started {
        eprintln!("Backups cannot run on schedule: {err}");
    }
    watcher
}

/// The fastest either thread goes round, however busy the vault: changes
/// make it go round at once, but never more often than the old five-second
/// clock did.
const PACE: Duration = Duration::from_secs(5);

/// The longest either thread sleeps with nothing waiting. The engine wakes
/// them for every change it sees; this only covers one it cannot, such as a
/// git command run by hand in the vault.
const SAFETY: Duration = Duration::from_secs(10 * 60);

/// How often the vault is looked through for changes made outside while
/// nothing reports them.
const LOOK_OUTSIDE: Duration = Duration::from_secs(5 * 60);

/// How seldom the daily backup file is looked at.
const FILE_LOOK: Duration = Duration::from_secs(60);

/// How long the clock reads decks for the search of slides at a time, and
/// rests after it, so a first look at hundreds of them is felt by nobody.
const SLIDES_STEP: Duration = Duration::from_millis(30);

/// Sleeps out what is left of `PACE` since `last` and starts the next round.
fn pace(last: &mut std::time::Instant) {
    std::thread::sleep(PACE.saturating_sub(last.elapsed()));
    *last = std::time::Instant::now();
}
