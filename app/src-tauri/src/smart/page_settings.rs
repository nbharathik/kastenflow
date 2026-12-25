//! A smart page's settings for the window: the list the page declares, with
//! the value each has, and a person's change of one.

use std::path::Path;

use kasten_core::history::Actor;
use kasten_core::smart::{PageSetting, SmartManifest};
use kasten_core::{Instant, Kasten};
use serde_json::Value;
use tauri::{AppHandle, State};

use super::code::Reading;
use super::trust::{self, Touched};
use super::{page, settings};
use crate::commands::notes::OpenVault;

/// The settings the smart page at `page` offers, with their values.
pub fn of(kasten: &Kasten, page: &str, manifest: Option<&SmartManifest>) -> Vec<PageSetting> {
    manifest.map_or_else(Vec::new, |manifest| kasten.smart_settings(page, manifest))
}

/// A person's change of the setting `key` of the page at `page`; null goes
/// back to the default. Gives every setting as it is now. One change in
/// History that Undo takes back. Only the window calls it: no agent tool and
/// no page can.
#[tauri::command(async)]
pub fn smart_set_setting(
    app: AppHandle,
    state: State<'_, OpenVault>,
    page: String,
    key: String,
    value: Option<Value>,
) -> Result<Vec<PageSetting>, String> {
    let kasten = state.require()?;
    let dir = settings::dir_for(&app);
    set(
        &kasten,
        dir.as_deref(),
        &page,
        &key,
        value.as_ref(),
        Instant::now(),
    )
}

/// `smart_set_setting`. A page that was allowed to run as it was stays
/// allowed, and so does its leave for pictures from the web: the person chose
/// this change, and only the settings file may differ.
pub fn set(
    kasten: &Kasten,
    data_dir: Option<&Path>,
    page: &str,
    key: &str,
    value: Option<&Value>,
    now: Instant,
) -> Result<Vec<PageSetting>, String> {
    let id = page::read(kasten, page)?.meta.id.unwrap_or_default();
    let leave = data_dir.and_then(|dir| {
        // Most pages have no leave, and then their folder is not read.
        settings::web_images(Some(dir), &id, &|| page::fingerprint(kasten, page))
            .then(|| Reading::of(kasten, page).ok())
            .flatten()
            .map(|before| (dir, before))
    });
    let change = || {
        kasten
            .smart_set_setting(&Actor::Human, page, key, value, now)
            .map_err(|err| err.to_string())
    };
    let written = trust::renote_after(kasten, data_dir, page, change, |written| {
        vec![Touched::Is(written.rel.clone(), written.hash.clone())]
    })?;
    if let Some((dir, before)) = leave
        && let Ok(after) = Reading::of(kasten, page)
        && after.code == before.code
        && after
            .files()
            .iter()
            .any(|file| file.rel == written.rel && file.hash == written.hash)
    {
        // Not kept, it only means that the person gives the leave once more.
        let _ = settings::set_web_images(dir, &id, true, &after.leave);
    }
    let manifest = kasten.smart_manifest(page).map_err(|err| err.to_string())?;
    Ok(of(kasten, page, manifest.as_ref()))
}
