//! The window's commands for a smart page's frame: begin it, say that it loaded, end it, and start
//! again a page that did not finish starting. Only the window's own code can call them.

use std::path::PathBuf;

use kasten_core::Instant;
use tauri::{AppHandle, State};

use super::runtime::Runtime;
use super::{page, settings, trust};
use crate::commands::notes::OpenVault;

fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    settings::dir_for(app)
}

/// Begins a frame for the smart page at `page`: gives the secret its address
/// and everything it loads carry. Only the window's code can ask; the page's
/// own code, which sees only its own address, cannot learn another frame's.
#[tauri::command(async)]
pub fn smart_frame_open(
    app: AppHandle,
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    page: String,
) -> Result<String, String> {
    let kasten = state.require()?;
    let note = page::read(&kasten, &page)?;
    // Smart pages being off, a vault this computer has not been told may run its pages, and a page
    // nobody has vouched for (an agent's, or written outside KastenFlow) that a person has not allowed
    // yet, stop here: no secret, so nothing is served and no call is answered.
    // So does code that did not finish starting in an earlier run of the app.
    trust::open_frame(
        &kasten,
        &runtime,
        &note,
        data_dir(&app).as_deref(),
        Instant::now(),
    )
}

/// The frame's page finished loading, so its code returned: the page is not left unfinished.
#[tauri::command(async)]
pub fn smart_frame_loaded(app: AppHandle, runtime: State<'_, Runtime>, frame: String) {
    forget_unfinished(&app, &runtime, &frame);
}

/// A person's "Try again" for a page that did not finish starting last time. Only the window calls it.
#[tauri::command(async)]
pub fn smart_run_again(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
) -> Result<(), String> {
    let kasten = state.require()?;
    let id = page::read(&kasten, &page)?.meta.id.unwrap_or_default();
    match data_dir(&app) {
        Some(dir) => settings::clear_starting(&dir, &id),
        None => Ok(()),
    }
}

fn forget_unfinished(app: &AppHandle, runtime: &Runtime, frame: &str) {
    // A code picture's frame ends here too, and nothing is noted for it.
    let page = runtime
        .frame_page(frame)
        .filter(|id| id != super::generator::ID);
    if let (Some(id), Some(dir)) = (page, data_dir(app)) {
        // Kept, the note only means one more click at the next start.
        let _ = settings::clear_starting(&dir, &id);
    }
}

/// Ends a frame: its address stops serving and its calls are refused. Nothing is left unfinished for
/// its page.
#[tauri::command(async)]
pub fn smart_frame_close(app: AppHandle, runtime: State<'_, Runtime>, frame: String) {
    forget_unfinished(&app, &runtime, &frame);
    runtime.close_frame(&frame);
}
