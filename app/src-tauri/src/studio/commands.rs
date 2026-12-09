//! The window's commands for Studios. Only the window's own code can call them: a Studio's frame
//! has no way to a command (see `smart::guard`). Each names the Studio by its project page's path
//! (or its folder), which the window knows from the page it shows.

use std::path::PathBuf;

use kasten_core::history::Actor;
use kasten_core::smart::{BridgeCall, BridgeError, BridgeErrorCode, ErrorLog, ErrorReport};
use kasten_core::studio::{MiniApp, STARTERS, StudioFile};
use kasten_core::{Instant, NewStudio, StudioInfo};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use super::{allowed_now, bridge, current_hash, folder_arg, owner_id};
use crate::commands::notes::OpenVault;
use crate::smart::settings;
use crate::smart::{Runtime, errors};

fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    settings::dir_for(app)
}

fn refused(message: impl Into<String>) -> BridgeError {
    BridgeError {
        code: BridgeErrorCode::Refused,
        message: message.into(),
    }
}

/// What the window needs to show a Studio.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioView {
    /// The id the frame's address is made with.
    pub id: String,
    pub folder: String,
    pub path: String,
    pub title: String,
    /// The page has an `app/index.html` to show.
    pub ready: bool,
    pub problems: Vec<String>,
    pub files: Vec<StudioFile>,
    pub total_bytes: u64,
    pub apps: Vec<MiniApp>,
    /// What a person is asked to allow: the hash of all the code as it is now.
    pub hash: String,
    /// A person allowed exactly this code.
    pub allowed: bool,
    /// This code began to load in an earlier run of the app and never finished (the window may have
    /// frozen on it): it is not started again until the person says so.
    pub unfinished: bool,
}

/// A starter a person can make a Studio from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StarterView {
    pub id: &'static str,
    pub name: &'static str,
    pub about: &'static str,
}

/// The Studios of the vault, by title.
#[tauri::command(async)]
pub fn studio_list(state: State<'_, OpenVault>) -> Result<Vec<StudioInfo>, String> {
    state.require()?.studios().map_err(|e| e.to_string())
}

/// The starters of the new-Studio dialog.
#[tauri::command(async)]
pub fn studio_starters() -> Vec<StarterView> {
    STARTERS
        .iter()
        .map(|(id, name, about)| StarterView { id, name, about })
        .collect()
}

/// Makes a Studio from a starter, as the dialog does. The starter is the app's own code, so it is
/// allowed to run as it is made; what an agent writes afterwards is not.
#[tauri::command(async)]
pub fn studio_create(
    app: AppHandle,
    state: State<'_, OpenVault>,
    title: String,
    starter: Option<String>,
) -> Result<NewStudio, String> {
    let kasten = state.require()?;
    let made = kasten
        .create_studio(&Actor::Human, &title, starter.as_deref(), Instant::now())
        .map_err(|e| e.to_string())?;
    if let Some(dir) = data_dir(&app) {
        let hash = current_hash(&kasten, &made.folder)?;
        settings::set_studio_allowed(&dir, &made.folder, &hash)?;
    }
    Ok(made)
}

/// What is needed to show the Studio at `project`, and whether it may run.
#[tauri::command(async)]
pub fn studio_info(
    app: AppHandle,
    state: State<'_, OpenVault>,
    project: String,
) -> Result<StudioView, String> {
    let kasten = state.require()?;
    let folder = folder_arg(&project)?;
    let page = kasten.require_studio(&folder).map_err(|e| e.to_string())?;
    let listing = kasten.studio_listing(&folder).map_err(|e| e.to_string())?;
    let hash = current_hash(&kasten, &folder)?;
    let allowed = allowed_now(&kasten, data_dir(&app).as_deref(), &folder);
    let unfinished =
        settings::studio_left_unfinished(data_dir(&app).as_deref(), &folder, &hash, super::boot());
    Ok(StudioView {
        unfinished,
        id: owner_id(&folder),
        path: page.meta.path,
        title: page.meta.title,
        ready: listing
            .files
            .iter()
            .any(|f| f.path == kasten_core::studio::INDEX_FILE),
        problems: listing.problems,
        total_bytes: listing.total_bytes,
        apps: listing.manifest.map(|m| m.apps).unwrap_or_default(),
        files: listing.files,
        folder,
        hash,
        allowed,
    })
}

/// One file of the Studio as text, to read its source. Data and code alike; a picture is not text.
#[tauri::command(async)]
pub fn studio_read_file(
    state: State<'_, OpenVault>,
    project: String,
    path: String,
) -> Result<String, String> {
    let kasten = state.require()?;
    let folder = folder_arg(&project)?;
    let file = kasten
        .studio_file(&folder, &path)
        .map_err(|e| e.to_string())?;
    String::from_utf8(file.bytes).map_err(|_| "That file is not text.".to_owned())
}

/// A person's "Allow to run" for the code they were shown (`hash`). If the code changed since, it
/// is not allowed and they are told, so a choice is never kept for code they did not see. Only the
/// window calls it; no agent tool and no page can.
#[tauri::command(async)]
pub fn studio_allow_run(
    app: AppHandle,
    state: State<'_, OpenVault>,
    project: String,
    hash: String,
) -> Result<(), String> {
    let kasten = state.require()?;
    let folder = folder_arg(&project)?;
    kasten.require_studio(&folder).map_err(|e| e.to_string())?;
    if current_hash(&kasten, &folder)? != hash.to_ascii_lowercase() {
        return Err(
            "The code changed after you looked at it. Reload to see what it is now.".to_owned(),
        );
    }
    let dir = data_dir(&app).ok_or("KastenFlow has no place to keep this choice.")?;
    settings::set_studio_allowed(&dir, &folder, &hash)
}

/// Begins a frame for the Studio: the secret its address and everything it loads carry. Only for
/// code a person allowed; with any other nothing is served and no call is answered.
#[tauri::command(async)]
pub fn studio_frame_open(
    app: AppHandle,
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    project: String,
) -> Result<String, String> {
    let kasten = state.require()?;
    let folder = folder_arg(&project)?;
    kasten.require_studio(&folder).map_err(|e| e.to_string())?;
    let dir = data_dir(&app);
    if !allowed_now(&kasten, dir.as_deref(), &folder) {
        return Err("This code has not been allowed to run yet.".to_owned());
    }
    // Noted, and flushed, before the frame exists: code that never returns freezes the whole window,
    // and this note is how the next start knows not to run it again unasked. The frame's load, or its
    // closing, takes the note away.
    if let Some(dir) = &dir {
        let hash = current_hash(&kasten, &folder)?;
        settings::set_studio_starting(dir, &folder, &hash, super::boot())?;
    }
    runtime.open_frame(&owner_id(&folder))
}

/// Ends a frame: its address stops serving and its calls are refused. Nothing is left unfinished
/// for its Studio.
#[tauri::command(async)]
pub fn studio_frame_close(app: AppHandle, runtime: State<'_, Runtime>, frame: String) {
    forget_unfinished(&app, &runtime, &frame);
    runtime.close_frame(&frame);
}

/// The frame's page finished loading, so its code returned: the Studio is not left unfinished.
#[tauri::command(async)]
pub fn studio_frame_loaded(app: AppHandle, runtime: State<'_, Runtime>, frame: String) {
    forget_unfinished(&app, &runtime, &frame);
}

/// "Run anyway", for a Studio that did not finish loading last time: the person looked at the code
/// and chose to start it. Only the window calls it.
#[tauri::command(async)]
pub fn studio_run_anyway(app: AppHandle, project: String) -> Result<(), String> {
    let folder = folder_arg(&project)?;
    match data_dir(&app) {
        Some(dir) => settings::clear_studio_starting(&dir, &folder),
        None => Ok(()),
    }
}

fn forget_unfinished(app: &AppHandle, runtime: &Runtime, frame: &str) {
    let folder = runtime
        .frame_page(frame)
        .and_then(|id| super::folder_of_owner(&id).map(str::to_owned));
    if let (Some(folder), Some(dir)) = (folder, data_dir(app)) {
        let _ = settings::clear_studio_starting(&dir, &folder);
    }
}

/// One call from a Studio's frame, made for the Studio at `page` by the frame with the secret
/// `frame`. Refused unless the frame is this Studio's live frame and the code is still the code a
/// person allowed.
#[tauri::command(async)]
pub fn studio_call(
    app: AppHandle,
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    page: String,
    frame: String,
    call: Value,
) -> Result<Value, BridgeError> {
    let call: BridgeCall = serde_json::from_value(call).map_err(|err| BridgeError {
        code: BridgeErrorCode::BadRequest,
        message: format!("That message is not one the bridge knows: {err}"),
    })?;
    let kasten = state.require().map_err(refused)?;
    let folder = folder_arg(&page).map_err(refused)?;
    if !runtime.frame_is_of(&frame, &owner_id(&folder)) {
        return Err(refused("That Studio is not showing any more."));
    }
    if !allowed_now(&kasten, data_dir(&app).as_deref(), &folder) {
        return Err(refused(
            "This Studio's code changed after you allowed it to run. Reload it to look at the change.",
        ));
    }
    bridge::handle(&kasten, &runtime, &folder, &call, Instant::now())
}

/// Keeps an error the kit caught in the Studio, in the log of the Studio the frame is for.
#[tauri::command(async)]
pub fn studio_report(
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    page: String,
    frame: String,
    report: ErrorReport,
) -> Result<ErrorLog, String> {
    let kasten = state.require()?;
    let folder = folder_arg(&page)?;
    let id = owner_id(&folder);
    if !runtime.frame_is_of(&frame, &id) {
        return Err("That Studio is not showing any more.".to_owned());
    }
    errors::append(kasten.root(), &id, &report, Instant::now())
}

/// The errors kept for the Studio, the newest last.
#[tauri::command(async)]
pub fn studio_errors(state: State<'_, OpenVault>, page: String) -> Result<ErrorLog, String> {
    let kasten = state.require()?;
    Ok(errors::read(kasten.root(), &owner_id(&folder_arg(&page)?)))
}

/// Forgets the errors kept for the Studio.
#[tauri::command(async)]
pub fn studio_clear_errors(state: State<'_, OpenVault>, page: String) -> Result<(), String> {
    let kasten = state.require()?;
    errors::clear(kasten.root(), &owner_id(&folder_arg(&page)?))
}
