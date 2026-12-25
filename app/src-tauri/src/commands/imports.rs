//! Moving notes in from other apps through kasten-core: what an import would
//! write, the import as one commit, and undoing it, or any one commit, as a
//! new one. The window hears how far a long one is, and can stop it.

use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant as Clock};

use kasten_core::import::{ImportOptions, ImportProgress, ImportSummary, Imported};
use kasten_core::{Instant, Undone};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use super::notes::{HUMAN, OpenVault};
use crate::closing::MAIN;
use crate::import_zip;

/// How often the window hears how far an import is.
const EVERY: Duration = Duration::from_millis(100);

/// Counts the times Cancel was pressed: an import goes on while the count
/// is what it was when it started.
#[derive(Default)]
pub struct ImportStop(AtomicU64);

#[derive(Debug, Clone, Serialize)]
struct Progress {
    stage: &'static str,
    done: usize,
    total: usize,
}

/// Tells the window how far an import is, and the import whether to go on.
struct Teller<'a> {
    app: &'a AppHandle,
    stop: &'a ImportStop,
    started: u64,
    last: Mutex<Option<(&'static str, Clock)>>,
}

impl<'a> Teller<'a> {
    fn new(app: &'a AppHandle, stop: &'a ImportStop) -> Teller<'a> {
        Teller {
            app,
            stop,
            started: stop.0.load(Ordering::Relaxed),
            last: Mutex::new(None),
        }
    }

    fn tell(&self, stage: &'static str, done: usize, total: usize) -> bool {
        let mut last = self
            .last
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if last.is_none_or(|(told, at)| told != stage || at.elapsed() >= EVERY) {
            *last = Some((stage, Clock::now()));
            let _ = self
                .app
                .emit_to(MAIN, "import-progress", Progress { stage, done, total });
        }
        self.stop.0.load(Ordering::Relaxed) == self.started
    }

    fn step(&self, p: ImportProgress) -> bool {
        self.tell(p.stage.name(), p.done, p.total)
    }
}

/// The folder to read: the one named, or a zip's files unpacked, whose
/// entries that were not go into `options` to be named.
fn ready(
    app: &AppHandle,
    source: &str,
    options: &mut ImportOptions,
    teller: &Teller,
) -> Result<PathBuf, String> {
    let source = folder(source);
    if !import_zip::is_zip(&source) {
        return Ok(source);
    }
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    let cache = cache.join("imports");
    let done = import_zip::unpack(&source, &cache, import_zip::LIMITS, &|done, total| {
        teller.tell("unpacking", done, total)
    })?;
    options.left_out = done.left_out;
    Ok(done.folder)
}

/// A folder as a person types or pastes it: quotes around it (as Windows'
/// "Copy as path" adds) left off, and `~/` as the home folder.
fn folder(source: &str) -> PathBuf {
    let source = source.trim().trim_matches(['"', '\'']);
    match source
        .strip_prefix("~/")
        .or_else(|| source.strip_prefix("~\\"))
    {
        Some(rest) => std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map_or_else(
                || PathBuf::from(source),
                |home| PathBuf::from(home).join(rest),
            ),
        None => PathBuf::from(source),
    }
}

#[tauri::command(async)]
pub fn plan_import(
    app: AppHandle,
    state: State<'_, OpenVault>,
    stop: State<'_, ImportStop>,
    source: String,
    mut options: ImportOptions,
) -> Result<ImportSummary, String> {
    let teller = Teller::new(&app, &stop);
    let folder = ready(&app, &source, &mut options, &teller)?;
    state.run(|k| k.plan_import_watched(&folder, &options, Instant::now(), &|p| teller.step(p)))
}

#[tauri::command(async)]
pub fn import_notes(
    app: AppHandle,
    state: State<'_, OpenVault>,
    stop: State<'_, ImportStop>,
    source: String,
    mut options: ImportOptions,
) -> Result<Imported, String> {
    let teller = Teller::new(&app, &stop);
    let folder = ready(&app, &source, &mut options, &teller)?;
    state.run(|k| {
        k.import_watched(&HUMAN, &folder, &options, Instant::now(), &|p| {
            teller.step(p)
        })
    })
}

/// Stops the look, the import or its undo under way. One that is writing takes
/// back what it wrote; one that is already saving its change finishes.
#[tauri::command]
pub fn cancel_import(stop: State<'_, ImportStop>) {
    stop.0.fetch_add(1, Ordering::Relaxed);
}

/// Undoes one commit as a new one. With `watched`, for an import, the window
/// hears how far it is and can stop it, as it can the import; any other undo
/// says nothing, so it never speaks for an import that is under way.
#[tauri::command(async)]
pub fn undo_commit(
    app: AppHandle,
    state: State<'_, OpenVault>,
    stop: State<'_, ImportStop>,
    commit: String,
    watched: Option<bool>,
) -> Result<Undone, String> {
    if !watched.unwrap_or(false) {
        return state.run(|k| k.undo_commit(&commit, Instant::now()));
    }
    let teller = Teller::new(&app, &stop);
    state.run(|k| k.undo_commit_watched(&commit, Instant::now(), &|p| teller.step(p)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_folders_as_people_paste_them() {
        assert_eq!(
            folder("  \"/notes/My Vault\" "),
            PathBuf::from("/notes/My Vault")
        );
        assert_eq!(folder("'/notes/x'"), PathBuf::from("/notes/x"));
        let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
        if let Some(home) = home {
            assert_eq!(folder("~/Notes"), PathBuf::from(home).join("Notes"));
        }
    }
}
