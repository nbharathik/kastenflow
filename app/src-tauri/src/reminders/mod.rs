//! Reminders of to-dos with an hour (`- [ ] Call Anna @2026-12-28 14:00`),
//! off until the person asks for them. A thread sleeps until the next one is
//! due, a minute at most, and reads the to-dos from the index only when the
//! vault changed. `plan.rs` decides what is due; this carries it out: one
//! quiet system notice while the window is not in front, and the to-dos for
//! the window to show.
//!
//! What was said is kept in the app's own folder on this computer, never in
//! the vault. Nothing here writes a to-do's words, or its page, to a log.

mod plan;
#[cfg(test)]
mod tests;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use jiff::Zoned;
use kasten_core::Kasten;
use kasten_core::index::TaskRow;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::app_settings::AppSettings;
use crate::closing::MAIN;
use crate::own_files;
use plan::Said;

const FILE: &str = "reminders.json";
/// The vaults whose reminders are remembered.
const MOST_VAULTS: usize = 8;
/// How often a look that found nothing is written down all the same.
const KEEP_EVERY: Duration = Duration::from_secs(10 * 60);
/// The most to-dos that wait for the window.
const MOST_WAITING: usize = 50;

/// Tells the window that something waits for it. It carries nothing.
const NEWS: &str = "kasten://reminders";

/// What waits for the window to show.
#[derive(Debug, Default, Clone, Serialize)]
pub struct Waiting {
    /// To-dos that came due.
    due: Vec<TaskRow>,
    /// The vault has a to-do with an hour, and nobody said yet whether to be
    /// reminded.
    ask: bool,
}

#[derive(Default)]
pub struct Reminders {
    waiting: Mutex<Waiting>,
    /// The settings changed: the clock looks at once.
    rung: Mutex<bool>,
    bell: Condvar,
}

fn held<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(|e| e.into_inner())
}

impl Reminders {
    fn ring(&self) {
        *held(&self.rung) = true;
        self.bell.notify_all();
    }

    fn sleep(&self, time: Duration) {
        let (mut rung, _) = self
            .bell
            .wait_timeout_while(held(&self.rung), time, |rung| !*rung)
            .unwrap_or_else(|e| e.into_inner());
        *rung = false;
    }
}

/// The settings about reminders may have changed. Whether there is still
/// something to ask is found out anew.
pub fn settings_changed(app: &AppHandle) {
    let state = app.state::<Reminders>();
    held(&state.waiting).ask = false;
    state.ring();
}

/// What waits for the window; the to-dos are handed over once.
#[tauri::command]
pub fn reminders_waiting(state: State<'_, Reminders>) -> Waiting {
    let mut waiting = held(&state.waiting);
    Waiting {
        due: std::mem::take(&mut waiting.due),
        ask: waiting.ask,
    }
}

/// What was said, by vault (its folder as a hash).
type Kept = BTreeMap<String, Said>;

fn vault_key(root: &Path) -> String {
    let digest = Sha256::digest(root.to_string_lossy().as_bytes());
    digest[..12].iter().map(|b| format!("{b:02x}")).collect()
}

/// Writes what was said in `vault`, beside what was said in the others.
fn keep(dir: &Path, vault: &str, said: &Said) -> std::io::Result<()> {
    let path = dir.join(FILE);
    let mut all = own_files::to_change::<Kept>(&path)?;
    all.insert(vault.to_owned(), said.clone());
    while all.len() > MOST_VAULTS {
        let oldest = all
            .iter()
            .filter(|(key, _)| *key != vault)
            .min_by(|a, b| a.1.looked.cmp(&b.1.looked))
            .map(|(key, _)| key.clone());
        let Some(oldest) = oldest else { break };
        all.remove(&oldest);
    }
    own_files::save(&path, &all)
}

/// Starts the clock for the vault that was opened.
pub fn start(app: &AppHandle, kasten: &Arc<Kasten>) {
    let Ok(dir) = app.path().app_config_dir() else {
        return;
    };
    let mut clock = Clock::new(dir, Arc::clone(kasten));
    let app = app.clone();
    let started = std::thread::Builder::new()
        .name("kasten-reminders".into())
        .spawn(move || {
            loop {
                // A slip in one look must not end the reminders. What went
                // wrong could name a note, so only that it did is written.
                let time = crate::crash::caught(|| Ok(clock.look(&app))).unwrap_or_else(|_| {
                    eprintln!("KastenFlow could not look for reminders this time");
                    plan::LONGEST_SLEEP
                });
                app.state::<Reminders>().sleep(time);
            }
        });
    if started.is_err() {
        eprintln!("KastenFlow cannot remind you of to-dos in this run");
    }
}

struct Clock {
    dir: PathBuf,
    kasten: Arc<Kasten>,
    vault: String,
    said: Said,
    kept: Instant,
    /// The to-dos with an hour, as of this revision of the vault.
    rows: Vec<TaskRow>,
    read_at: Option<(u64, u64)>,
}

impl Clock {
    fn new(dir: PathBuf, kasten: Arc<Kasten>) -> Clock {
        let vault = vault_key(kasten.root());
        let said = own_files::load::<Kept>(&dir.join(FILE))
            .remove(&vault)
            .unwrap_or_default();
        Clock {
            dir,
            kasten,
            vault,
            said,
            kept: Instant::now(),
            rows: Vec::new(),
            read_at: None,
        }
    }

    /// Reads the to-dos again when the vault changed since.
    fn read(&mut self) {
        // Counted first: a change while reading is read the next time.
        let revision = self.kasten.revision();
        let mark = (revision.epoch, revision.all);
        if self.read_at == Some(mark) {
            return;
        }
        if let Ok(mut rows) = self.kasten.tasks() {
            rows.retain(|row| row.due.is_some() && row.at.is_some());
            self.rows = rows;
            self.read_at = Some(mark);
        }
    }

    /// Looks once, says what is due, and answers how long to sleep.
    fn look(&mut self, app: &AppHandle) -> Duration {
        let settings = AppSettings::load(&self.dir);
        let state = app.state::<Reminders>();
        // Asked only where the answer would do something.
        let undecided = settings.reminders.is_none() && settings.notifies();
        if undecided || settings.reminds() {
            self.read();
        }
        let ask = undecided && self.rows.iter().any(plan::is_timed);
        let asks_now = {
            let mut waiting = held(&state.waiting);
            let news = waiting.ask != ask;
            waiting.ask = ask;
            news
        };

        let before = self.said.clone();
        let mut sleep = plan::LONGEST_SLEEP;
        let mut due = Vec::new();
        let now = Zoned::now();
        if settings.reminds() {
            let found = plan::look(&now, &self.rows, settings.reminds_before(), &mut self.said);
            (due, sleep) = (found.due, found.sleep);
        } else {
            plan::rest(&mut self.said);
        }
        // Before it is said, so that nothing is said twice.
        if before.from != self.said.from
            || !due.is_empty()
            || (settings.reminds() && self.kept.elapsed() >= KEEP_EVERY)
        {
            self.kept = Instant::now();
            if let Err(err) = keep(&self.dir, &self.vault, &self.said) {
                eprintln!(
                    "Which reminders were given could not be kept: {}",
                    err.kind()
                );
            }
        }
        if let Some(words) = plan::words(&due, &now, settings.names_todos()) {
            crate::notify::tell(app, crate::notify::Notice::TodoDue { words });
        }
        let news = asks_now || !due.is_empty();
        {
            let mut waiting = held(&state.waiting);
            waiting.due.extend(due.into_iter().map(|due| due.row));
            let over = waiting.due.len().saturating_sub(MOST_WAITING);
            waiting.due.drain(..over);
        }
        if news {
            let _ = app.emit_to(MAIN, NEWS, ());
        }
        sleep
    }
}
