//! The menu bar on a Mac. The system's own Quit ends the app without asking
//! it, so what was typed a moment ago would not be written: this one goes the
//! way of the tray's Quit (`closing`). Its Close Window has Cmd+W, which closes
//! a tab in KastenFlow, so the menu has both, each with its own key. The rest
//! is what every app has there. Other systems show no menu bar.

use tauri::menu::{AboutMetadata, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::closing::MAIN;

/// Not the tray's names: the tray hears the events of this menu too.
const QUIT: &str = "app-quit";
const SETTINGS: &str = "app-settings";
const CLOSE_TAB: &str = "app-close-tab";
const CLOSE_WINDOW: &str = "app-close-window";

/// The event that has the page run a command; it carries the command's name.
const RUN: &str = "kasten://run-command";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let info = app.package_info();
    let about = AboutMetadata {
        name: Some(info.name.clone()),
        version: Some(info.version.to_string()),
        copyright: app.config().bundle.copyright.clone(),
        ..Default::default()
    };
    let own = |id: &str, name: &str, key: &str| MenuItem::with_id(app, id, name, true, Some(key));
    let line = || PredefinedMenuItem::separator(app);
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                info.name.clone(),
                true,
                &[
                    &PredefinedMenuItem::about(app, None, Some(about))?,
                    &line()?,
                    &own(SETTINGS, "Settings…", "CmdOrCtrl+,")?,
                    &line()?,
                    &PredefinedMenuItem::services(app, None)?,
                    &line()?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &PredefinedMenuItem::show_all(app, None)?,
                    &line()?,
                    &own(QUIT, "Quit KastenFlow", "CmdOrCtrl+Q")?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "File",
                true,
                &[
                    &own(CLOSE_TAB, "Close Tab", "CmdOrCtrl+W")?,
                    &own(CLOSE_WINDOW, "Close Window", "CmdOrCtrl+Shift+W")?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(app, None)?,
                    &PredefinedMenuItem::redo(app, None)?,
                    &line()?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "View",
                true,
                &[&PredefinedMenuItem::fullscreen(app, None)?],
            )?,
            &Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(app, None)?,
                    &PredefinedMenuItem::maximize(app, None)?,
                ],
            )?,
        ],
    )
}

/// What an entry comes to with the window `front` in front.
#[derive(Debug, PartialEq, Eq)]
enum Does {
    Quit,
    /// The page of the main window runs this command.
    Run(&'static str),
    /// This window is asked to close, as by its own button.
    Close(String),
    Nothing,
}

fn does(id: &str, front: Option<&str>) -> Does {
    match (id, front) {
        (QUIT, _) => Does::Quit,
        (SETTINGS, _) => Does::Run("settings"),
        (CLOSE_TAB, Some(MAIN)) => Does::Run("close-tab"),
        // Any other window has no tabs.
        (CLOSE_TAB | CLOSE_WINDOW, Some(front)) => Does::Close(front.to_owned()),
        _ => Does::Nothing,
    }
}

pub fn chosen(app: &AppHandle, event: &MenuEvent) {
    let front = app
        .webview_windows()
        .into_iter()
        .find(|(_, window)| window.is_focused().unwrap_or(false))
        .map(|(label, _)| label);
    match does(event.id().as_ref(), front.as_deref()) {
        Does::Quit => crate::closing::quit_when_written(app),
        Does::Run(command) => {
            if front.as_deref() != Some(MAIN) {
                crate::main_window::show_main(app);
            }
            let _ = app.emit_to(MAIN, RUN, command);
        }
        Does::Close(label) => {
            if let Some(window) = app.get_webview_window(&label) {
                let _ = window.close();
            }
        }
        Does::Nothing => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quit_writes_first_and_close_tab_never_closes_the_main_window() {
        assert_eq!(does(QUIT, None), Does::Quit);
        assert_eq!(does(QUIT, Some("page-1")), Does::Quit);
        assert_eq!(does(CLOSE_TAB, Some(MAIN)), Does::Run("close-tab"));
        assert_eq!(
            does(CLOSE_TAB, Some("page-1")),
            Does::Close("page-1".into())
        );
        assert_eq!(does(CLOSE_WINDOW, Some(MAIN)), Does::Close(MAIN.into()));
        assert_eq!(does(CLOSE_TAB, None), Does::Nothing);
        // The tray's own entries, heard here too.
        for tray in ["quit", "open", "capture"] {
            assert_eq!(does(tray, Some(MAIN)), Does::Nothing, "{tray}");
        }
    }
}
