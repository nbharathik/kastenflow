//! The desktop's own choices, in Settings: whether closing the window
//! keeps Kasten running in the tray, whether it may send notifications while
//! in the background, and whether it reminds of to-dos with an hour. Kept in
//! the app's settings.

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::app_settings::AppSettings;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPrefs {
    pub keep_running: bool,
    pub notifications: bool,
    pub reminders: bool,
    /// Minutes before a to-do's hour.
    pub remind_before: i64,
    pub remind_names: bool,
    /// A Mac keeps Kasten in the Dock whatever keep_running says.
    pub mac: bool,
}

fn read(settings: &AppSettings) -> DesktopPrefs {
    DesktopPrefs {
        keep_running: settings.keeps_running(),
        notifications: settings.notifies(),
        // As it was chosen, also while all notices are off.
        reminders: settings.reminders.unwrap_or(false),
        remind_before: settings.reminds_before(),
        remind_names: settings.names_todos(),
        mac: cfg!(target_os = "macos"),
    }
}

#[tauri::command(async)]
pub fn desktop_prefs(app: AppHandle) -> Result<DesktopPrefs, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(read(&AppSettings::load(&dir)))
}

#[tauri::command(async)]
pub fn set_desktop_prefs(
    app: AppHandle,
    keep_running: Option<bool>,
    notifications: Option<bool>,
    reminders: Option<bool>,
    remind_before: Option<i64>,
    remind_names: Option<bool>,
) -> Result<DesktopPrefs, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    let prefs = AppSettings::update(&dir, |s| {
        if let Some(keep) = keep_running {
            s.keep_running = Some(keep);
        }
        if let Some(on) = notifications {
            s.notifications = Some(on);
        }
        if let Some(on) = reminders {
            s.reminders = Some(on);
        }
        if let Some(minutes) = remind_before {
            s.remind_before = Some(minutes);
        }
        if let Some(on) = remind_names {
            s.remind_names = Some(on);
        }
        read(s)
    })
    .map_err(|e| e.to_string())?;
    crate::reminders::settings_changed(&app);
    Ok(prefs)
}
