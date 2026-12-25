//! The window's commands for smart pages. Only the window's own code can call
//! them: the frame has no way to a command (see `guard`). Each takes the path
//! of the smart page the call is for, which the window knows from the frame it
//! made, and runs as a person, or as the page's agent for a bridge call.

use std::path::PathBuf;

use kasten_core::Instant;
use kasten_core::history::{Actor, CommitInfo};
use kasten_core::smart::ops::Restored;
use kasten_core::smart::{
    BridgeCall, BridgeError, BridgeErrorCode, ErrorLog, ErrorReport, PageSetting,
};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use super::runtime::Runtime;
use super::trust::{Touched, Trust};
use super::{bridge, errors, page, settings, trust};
use crate::commands::notes::OpenVault;

fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    settings::dir_for(app)
}

fn refused(message: impl Into<String>) -> BridgeError {
    BridgeError {
        code: BridgeErrorCode::Refused,
        message: message.into(),
    }
}

/// What the window needs to show a smart page.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageInfo {
    /// The id the page's address is made with.
    pub id: String,
    pub path: String,
    pub title: String,
    /// Whether the page's folder is there with an `index.html` in it.
    pub ready: bool,
    /// The height the page asks for, and the most it may have, in pixels.
    pub height: Option<u32>,
    pub max_height: Option<u32>,
    /// The page's own words on what is wrong with its folder.
    pub problems: Vec<String>,
    /// Whether the page may show pictures from the web.
    pub web_images: bool,
    /// The named views the manifest offers (`![[Page#name]]`).
    pub views: Vec<NamedView>,
    /// What a person may change without the code, with the values that hold.
    pub settings: Vec<PageSetting>,
}

/// A view the manifest names, and the file it is drawn from when it is not the main page.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct NamedView {
    pub name: String,
    pub title: Option<String>,
    pub entry: Option<String>,
}

/// Whether a view's `entry` may be loaded into a frame: a page file inside the
/// folder, by the same rules as any file the folder holds (no `..`, no hidden
/// part, no absolute or drive path), and an HTML file. A manifest is written by
/// whoever made the page, so what the window builds an address from is checked
/// here and not taken as it stands.
pub(super) fn safe_entry(entry: &str) -> bool {
    kasten_core::smart::check_path(entry).is_ok() && entry.to_ascii_lowercase().ends_with(".html")
}

/// The id of the smart page at `page`, when `frame` is a live frame of that
/// page. A call from a frame that has gone away, or one made for another
/// page, finds the way shut.
pub(super) fn bound(
    kasten: &kasten_core::Kasten,
    runtime: &Runtime,
    page: &str,
    frame: &str,
) -> Result<String, String> {
    let id = page::read(kasten, page)?.meta.id.unwrap_or_default();
    if runtime.frame_is_of(frame, &id) {
        Ok(id)
    } else {
        Err("That page is not showing any more.".to_owned())
    }
}

/// Who made the page and whether it waits for a person's "Allow to run".
#[tauri::command(async)]
pub fn smart_trust(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
) -> Result<Trust, String> {
    let kasten = state.require()?;
    let note = page::read(&kasten, &page)?;
    Ok(trust::trust(
        &kasten,
        &note,
        data_dir(&app).as_deref(),
        Instant::now(),
    ))
}

/// A person's "Allow to run" for the page, which is also their word that this vault's smart
/// pages may run on this computer. `stamp` is the one `smart_trust` gave with the question: if the
/// code changed since, it is not allowed and the person is told. Only the window calls it; no agent
/// tool and no page can.
#[tauri::command(async)]
pub fn smart_allow_run(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
    stamp: Option<String>,
) -> Result<(), String> {
    let kasten = state.require()?;
    let note = page::read(&kasten, &page)?;
    let dir = data_dir(&app).ok_or("KastenFlow has no place to keep this choice.")?;
    trust::allow_run(&kasten, &note, &dir, stamp.as_deref())
}

/// Keeps that a person turned smart pages on or off here, for the vault or for `project`: the switch is
/// vault data and a vault that is copied, cloned or synced brings it, so only a person's own act in
/// the app counts as this computer's say. A failure to keep it only means one more click on the page.
pub fn switched_here(
    app: &AppHandle,
    kasten: &kasten_core::Kasten,
    project: Option<&str>,
    on: Option<bool>,
) {
    if let Some(dir) = data_dir(app) {
        let _ = settings::person_switched(&dir, kasten, project, on);
    }
}

/// Ends the frames of every page smart pages are now off for (the vault's
/// plugin, or the page's project); pages they are still on for keep running.
pub fn end_disabled_frames(kasten: &kasten_core::Kasten, runtime: &Runtime) {
    runtime.retain_frames(|id| {
        // A code picture's frame is no page's: smart pages being off does not end it.
        id == super::generator::ID
            // A Studio's frame is the Studio's, not the smart pages plugin's.
            || crate::studio::folder_of_owner(id).is_some()
            || page::path_of(kasten, id).is_some_and(|path| kasten.smart_enabled_for_page(&path))
    });
}

/// Whether smart pages run for the page at `page` (its project's choice, else
/// the vault's plugin); with no page, the vault's plugin. They are off until a
/// person turns them on in Settings → Plugins.
#[tauri::command(async)]
pub fn smart_run_enabled(state: State<'_, OpenVault>, page: Option<String>) -> bool {
    let Ok(kasten) = state.require() else {
        return false;
    };
    match page {
        Some(page) => kasten.smart_enabled_for_page(&page),
        None => kasten.config().plugin_enabled(kasten_core::SMART_PLUGIN),
    }
}

/// Turns the Smart pages plugin on or off for the open vault, as the switch in
/// Settings → Plugins does. Off ends the frames of every page it is off for at
/// once. Only the window calls it.
#[tauri::command(async)]
pub fn smart_set_run_enabled(
    app: AppHandle,
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    on: bool,
) -> Result<(), String> {
    let kasten = state.require()?;
    kasten
        .set_plugin_enabled(&Actor::Human, kasten_core::SMART_PLUGIN, on, Instant::now())
        .map_err(|e| e.to_string())?;
    switched_here(&app, &kasten, None, Some(on));
    if !on {
        end_disabled_frames(&kasten, &runtime);
    }
    Ok(())
}

/// What each project says of its own about smart pages (`on` or `off`), by
/// folder name; a project that follows the vault is not listed.
#[tauri::command(async)]
pub fn smart_project_settings(
    state: State<'_, OpenVault>,
) -> Result<std::collections::BTreeMap<String, kasten_core::ProjectSmart>, String> {
    Ok(state.require()?.project_smart_settings())
}

/// A project's own choice for smart pages: `vault` (follow the vault), `on` or
/// `off`. One change in History that Undo takes back. Turning them off ends the
/// project's frames. Only the window calls it.
#[tauri::command(async)]
pub fn smart_set_project_setting(
    app: AppHandle,
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    project: String,
    setting: kasten_core::ProjectSmart,
) -> Result<(), String> {
    let kasten = state.require()?;
    if project.is_empty() || project.contains(['/', '\\']) {
        return Err("That is not a project.".to_owned());
    }
    kasten
        .set_project_smart_pages(
            &Actor::Human,
            &format!("projects/{project}/_project.md"),
            setting,
            Instant::now(),
        )
        .map_err(|e| e.to_string())?;
    let on = match setting {
        kasten_core::ProjectSmart::On => Some(true),
        kasten_core::ProjectSmart::Off => Some(false),
        kasten_core::ProjectSmart::Vault => None,
    };
    switched_here(&app, &kasten, Some(&project), on);
    if on != Some(true) {
        end_disabled_frames(&kasten, &runtime);
    }
    Ok(())
}

/// The commits that changed the page's code folder, newest first.
#[tauri::command(async)]
pub fn smart_history(
    state: State<'_, OpenVault>,
    page: String,
    limit: Option<usize>,
) -> Result<Vec<CommitInfo>, String> {
    let kasten = state.require()?;
    page::read(&kasten, &page)?;
    let dir = kasten_core::smart::sidecar_dir(&page).ok_or("That page could not be found.")?;
    kasten
        .log(Some(&dir), limit.unwrap_or(50).min(200))
        .map_err(|e| e.to_string())
}

/// Puts the page's code folder back as it was at the commit `rev`, as a new
/// commit that Undo takes back. A person's action; the window alone calls it.
#[tauri::command(async)]
pub fn smart_restore_version(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
    rev: String,
) -> Result<Restored, String> {
    let kasten = state.require()?;
    page::read(&kasten, &page)?;
    restore_version(
        &kasten,
        data_dir(&app).as_deref(),
        &page,
        &rev,
        Instant::now(),
    )
}

/// `smart_restore_version`; a page that was allowed as it was stays allowed, as the person chose this.
pub(super) fn restore_version(
    kasten: &kasten_core::Kasten,
    data_dir: Option<&std::path::Path>,
    page: &str,
    rev: &str,
    now: Instant,
) -> Result<Restored, String> {
    let folder = kasten_core::smart::sidecar_dir(page).unwrap_or_default();
    let inside = |path: &String| {
        path.strip_prefix(&folder)
            .and_then(|rest| rest.strip_prefix('/'))
            .map(str::to_owned)
    };
    trust::renote_after(
        kasten,
        data_dir,
        page,
        || {
            kasten
                .smart_restore_version(&Actor::Human, page, rev, now)
                .map_err(|e| e.to_string())
        },
        |restored| {
            let back = restored.written.iter().filter_map(inside);
            let gone = restored.removed.iter().filter_map(inside);
            back.map(Touched::PutBack)
                .chain(gone.map(Touched::Gone))
                .collect()
        },
    )
}

/// One call from a smart page's frame, made for the page at `page` by the
/// frame with the secret `frame`.
#[tauri::command(async)]
pub fn smart_call(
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
    bound(&kasten, &runtime, &page, &frame).map_err(refused)?;
    // A frame that was open when smart pages went off for its page is answered with nothing.
    if !kasten.smart_enabled_for_page(&page) {
        return Err(refused("Smart pages are off for this page."));
    }
    bridge::handle(&kasten, &runtime, &page, &call, Instant::now())
}

/// What is needed to show the smart page at `path`.
#[tauri::command(async)]
pub fn smart_page_info(
    app: AppHandle,
    state: State<'_, OpenVault>,
    path: String,
) -> Result<PageInfo, String> {
    let kasten = state.require()?;
    let note = page::read(&kasten, &path)?;
    let id = note.meta.id.clone().unwrap_or_default();
    let listing = kasten.smart_read(&path).map_err(|e| e.to_string())?;
    let size = listing.manifest.as_ref().and_then(|m| m.size.clone());
    let views = listing
        .manifest
        .as_ref()
        .map(|m| {
            m.views
                .iter()
                .map(|(name, view)| NamedView {
                    name: name.clone(),
                    title: view.title.clone(),
                    entry: view.entry.clone().filter(|entry| safe_entry(entry)),
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(PageInfo {
        views,
        settings: super::page_settings::of(&kasten, &path, listing.manifest.as_ref()),
        web_images: web_images_of(&app, &kasten, &path, &id),
        ready: listing.exists && listing.files.iter().any(|f| f.path == "index.html"),
        height: size.as_ref().and_then(|s| s.height),
        max_height: size.as_ref().and_then(|s| s.max_height),
        problems: listing.problems,
        title: note.meta.title,
        path,
        id,
    })
}

/// Keeps an error the kit caught in the page, in the log of the page the
/// frame is for and no other; gives the log as it is now.
#[tauri::command(async)]
pub fn smart_report(
    state: State<'_, OpenVault>,
    runtime: State<'_, Runtime>,
    page: String,
    frame: String,
    report: ErrorReport,
) -> Result<ErrorLog, String> {
    let kasten = state.require()?;
    let id = bound(&kasten, &runtime, &page, &frame)?;
    errors::append(kasten.root(), &id, &report, Instant::now())
}

/// The errors kept for the page, the newest last.
#[tauri::command(async)]
pub fn smart_errors(state: State<'_, OpenVault>, page: String) -> Result<ErrorLog, String> {
    let kasten = state.require()?;
    let id = page::read(&kasten, &page)?.meta.id.unwrap_or_default();
    Ok(errors::read(kasten.root(), &id))
}

/// Forgets the errors kept for the page.
#[tauri::command(async)]
pub fn smart_clear_errors(state: State<'_, OpenVault>, page: String) -> Result<(), String> {
    let kasten = state.require()?;
    let id = page::read(&kasten, &page)?.meta.id.unwrap_or_default();
    errors::clear(kasten.root(), &id)
}

/// Whether the page may show pictures from the web.
#[tauri::command(async)]
pub fn smart_web_images(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
) -> Result<bool, String> {
    let kasten = state.require()?;
    let id = page::read(&kasten, &page)?.meta.id.unwrap_or_default();
    Ok(web_images_of(&app, &kasten, &page, &id))
}

/// Whether the page's leave for pictures from the web stands: given, and for
/// the files the page has now.
fn web_images_of(app: &AppHandle, kasten: &kasten_core::Kasten, page: &str, id: &str) -> bool {
    settings::web_images(data_dir(app).as_deref(), id, &|| {
        page::fingerprint(kasten, page)
    })
}

/// A person's choice: the page may, or may not, show pictures from the web.
/// Only the window calls it; no agent tool and no page can.
#[tauri::command(async)]
pub fn smart_set_web_images(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
    allow: bool,
) -> Result<(), String> {
    let kasten = state.require()?;
    let id = page::read(&kasten, &page)?.meta.id.unwrap_or_default();
    let dir = data_dir(&app).ok_or("KastenFlow has no place to keep this choice.")?;
    settings::set_web_images(&dir, &id, allow, &page::fingerprint(&kasten, &page))
}
