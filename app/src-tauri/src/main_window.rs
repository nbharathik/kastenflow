//! The main window opens hidden, over a background in the page's own
//! colour, at the size and place it was left, and shows once the page has
//! drawn, so it never opens as a white flash. A second launch, the Dock
//! and the tray bring it forward.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Deserialize;
use tauri::window::Color;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Theme, WebviewWindow, Window};
use tauri_plugin_window_state::{StateFlags, WindowExt};

use crate::app_settings::AppSettings;
use crate::closing::MAIN;
use crate::presenter::Rect;

/// What is remembered of the window: never full screen, which is for
/// presenting, and never whether it was shown.
pub fn remembered() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

/// Where the window's place is kept: a file of its own when `KASTEN_VAULT`
/// picks the vault, so a development window never moves the everyday one.
pub fn state_file(vault_from_env: bool) -> &'static str {
    if vault_from_env {
        ".window-state-kasten-vault.json"
    } else {
        ".window-state.json"
    }
}

/// Whether the page draws the window's top itself, with the buttons to minimize, maximize and close (src/shell/frame).
pub const OWN_FRAME: bool = cfg!(windows);

/// How long the window waits for the page before it shows anyway.
const PATIENCE: Duration = Duration::from_secs(3);

/// How long after that a window without a bar waits for the page to draw its buttons, before it gets the system's.
const BUTTONS: Duration = Duration::from_secs(12);

/// The height of a window's title bar, about: a little more than any system's. None where the page draws its own.
const TITLE_BAR: f64 = if OWN_FRAME { 0.0 } else { 40.0 };

static SHOWN: AtomicBool = AtomicBool::new(false);
/// The page has drawn, and with it the window's buttons.
static DRAWN: AtomicBool = AtomicBool::new(false);

/// The page's own background in each theme (`--color-canvas`).
pub fn background(dark: bool) -> Color {
    if dark {
        Color(0x19, 0x19, 0x19, 0xff)
    } else {
        Color(0xff, 0xff, 0xff, 0xff)
    }
}

/// How much of the title bar, or of the window's own top, has to be on a screen to get hold of the window.
const GRIP: (i64, i64) = (160, 24);

/// What the plugin keeps of the window, as far as its place goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
struct Left {
    width: u32,
    height: u32,
    x: i32,
    y: i32,
    prev_x: i32,
    prev_y: i32,
    maximized: bool,
}

/// Where the main window was left, from the file `state_file` names.
fn left(file: &Path) -> Option<Left> {
    let all: serde_json::Value = serde_json::from_slice(&std::fs::read(file).ok()?).ok()?;
    serde_json::from_value(all.get(MAIN)?.clone())
        .ok()
        .filter(|left: &Left| left.width > 0 && left.height > 0)
}

/// How much of `a` and `b` lie over each other, across and down.
fn shared(a: Rect, b: Rect) -> (i64, i64) {
    let along = |a: i32, long: u32, b: i32, wide: u32| {
        let end = (i64::from(a) + i64::from(long)).min(i64::from(b) + i64::from(wide));
        (end - i64::from(a.max(b))).max(0)
    };
    (along(a.x, a.w, b.x, b.w), along(a.y, a.h, b.y, b.h))
}

/// `window` as it fits the `screens` there are now, the main one first: never
/// larger than its screen, and, when too little of its title bar is on any of
/// them to get hold of it, moved whole onto the nearest. `bar` is the height of
/// the title bar, which the window's own size leaves out; 0 where the window has
/// none and is held by its top.
fn fitted(window: Rect, screens: &[Rect], bar: u32) -> Rect {
    let area = |s: &&Rect| {
        let (across, down) = shared(window, **s);
        across * down
    };
    // The first of the largest: with no screen under it, the main one.
    let Some(screen) = screens.iter().rev().max_by_key(area).copied() else {
        return window;
    };
    let (w, h) = (
        window.w.min(screen.w),
        window.h.min(screen.h.saturating_sub(bar)),
    );
    let top = Rect {
        w,
        h: bar.max(GRIP.1 as u32),
        ..window
    };
    let held = screens.iter().any(|screen| {
        let (across, down) = shared(top, *screen);
        across >= GRIP.0.min(w.into()) && down >= GRIP.1.min(top.h.into())
    });
    if held && (w, h) == (window.w, window.h) {
        return window;
    }
    let last = |start: i32, room: u32, long: u32| start + room.saturating_sub(long) as i32;
    Rect {
        x: window.x.min(last(screen.x, screen.w, w)).max(screen.x),
        y: window
            .y
            .min(last(screen.y, screen.h, h + bar))
            .max(screen.y),
        w,
        h,
    }
}

/// Puts the window right where the screens are not what they were: a smaller
/// one, one unplugged, or, at the first start, one smaller than the window.
fn fit_screens(app: &AppHandle, window: &WebviewWindow, was: Option<Left>) {
    let main = window.primary_monitor().ok().flatten();
    let scale = main.as_ref().map_or(1.0, |m| m.scale_factor());
    let mut screens: Vec<Rect> = Vec::new();
    for monitor in main
        .iter()
        .chain(&window.available_monitors().unwrap_or_default())
    {
        let area = monitor.work_area();
        let screen = Rect {
            x: area.position.x,
            y: area.position.y,
            w: area.size.width,
            h: area.size.height,
        };
        if !screens.contains(&screen) {
            screens.push(screen);
        }
    }
    let Some(first) = screens.first().copied() else {
        return;
    };
    let long = |logical: f64| (logical * scale).round() as u32;
    let bar = long(TITLE_BAR);
    if let Some(left) = was {
        let (x, y) = if left.maximized {
            (left.prev_x, left.prev_y)
        } else {
            (left.x, left.y)
        };
        let before = Rect {
            x,
            y,
            w: left.width,
            h: left.height,
        };
        let now = fitted(before, &screens, bar);
        if (now.w, now.h) != (before.w, before.h) {
            let _ = window.set_size(PhysicalSize::new(now.w, now.h));
        }
        if (now.x, now.y) != (before.x, before.y) {
            let _ = window.set_position(PhysicalPosition::new(now.x, now.y));
        }
        return;
    }
    let windows = &app.config().app.windows;
    let Some(made) = windows.iter().find(|w| w.label == MAIN) else {
        return;
    };
    let (w, h) = (long(made.width), long(made.height));
    let room = (first.w, first.h.saturating_sub(bar));
    if w > room.0 || h > room.1 {
        let _ = window.set_size(PhysicalSize::new(w.min(room.0), h.min(room.1)));
        let _ = window.set_position(PhysicalPosition::new(
            first.x + (room.0.saturating_sub(w) / 2) as i32,
            first.y,
        ));
    }
}

/// Readies the hidden window at start: the background of the theme last
/// seen (else the system's), and the size and place it was left at. A page
/// that never says it has drawn still gets its window after a while.
pub fn prepare(app: &AppHandle, settings: Option<&Path>) {
    let Some(window) = app.get_webview_window(MAIN) else {
        return;
    };
    let dark = settings
        .and_then(|dir| AppSettings::load(dir).dark)
        .unwrap_or_else(|| matches!(window.theme(), Ok(Theme::Dark)));
    let _ = window.set_background_color(Some(background(dark)));
    // Maximizing a hidden window shows it on Windows, so that waits for
    // the first show.
    let _ = window.restore_state(StateFlags::SIZE | StateFlags::POSITION);
    let vault_from_env = std::env::var_os("KASTEN_VAULT").is_some();
    let was = settings.and_then(|dir| left(&dir.join(state_file(vault_from_env))));
    fit_screens(app, &window, was);
    // Tauri lays its strip for pulling at the top edge over a window without a bar only when it is told so once more:
    // with `unstable`, making the window leaves it out (`WebviewKind::WindowContent` in tauri-runtime-wry).
    if OWN_FRAME {
        let _ = window.set_decorations(false);
    }
    let app = app.clone();
    let _ = std::thread::Builder::new()
        .name("kasten-show".into())
        .spawn(move || {
            std::thread::sleep(PATIENCE);
            show_first(&app);
            if OWN_FRAME {
                std::thread::sleep(BUTTONS);
                frame(&app, !DRAWN.load(Ordering::SeqCst));
            }
        });
}

/// Gives the window the system's bar for as long as the page has not drawn its own top, so that it can always be moved and closed.
fn frame(app: &AppHandle, bar: bool) {
    if let Some(window) = app.get_window(MAIN)
        && window.is_decorated().is_ok_and(|now| now != bar)
    {
        let _ = window.set_decorations(bar);
    }
}

/// Shows the window the first time, maximized if it was left so.
fn show_first(app: &AppHandle) {
    if SHOWN.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(window) = app.get_window(MAIN) {
        let _ = window.restore_state(StateFlags::MAXIMIZED);
        bring_forward(&window);
    }
}

/// Brings the window forward: back from the Dock or the taskbar, shown if
/// hidden, and focused.
pub fn show_main(app: &AppHandle) {
    if !SHOWN.load(Ordering::SeqCst) {
        return show_first(app);
    }
    if let Some(window) = app.get_window(MAIN) {
        bring_forward(&window);
    }
}

/// A Mac that hid the whole app (`capture::hide`) shows no window of it, and
/// gives none the keyboard, until the app is shown again.
pub fn wake(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.show();
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

fn bring_forward(window: &Window) {
    wake(window.app_handle());
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// The page has drawn its first frame: the window shows.
#[tauri::command]
pub fn app_ready(app: AppHandle) {
    crate::startup::mark("window");
    if OWN_FRAME && !DRAWN.swap(true, Ordering::SeqCst) {
        frame(&app, false);
    }
    show_first(&app);
}

/// The page's theme: the window's background follows it at once, and the
/// next start opens in it.
#[tauri::command(async)]
pub fn remember_theme(app: AppHandle, dark: bool) -> Result<(), String> {
    if let Some(window) = app.get_window(MAIN) {
        let _ = window.set_background_color(Some(background(dark)));
    }
    if let Some(page) = app.get_webview(MAIN) {
        let _ = page.set_background_color(Some(background(dark)));
    }
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    AppSettings::update(&dir, |settings| settings.dark = Some(dark))
        .map_err(|e| format!("Could not keep the theme: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remembers_size_place_and_maximized_only() {
        let flags = remembered();
        assert!(flags.contains(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED));
        for never in [
            StateFlags::FULLSCREEN,
            StateFlags::VISIBLE,
            StateFlags::DECORATIONS,
        ] {
            assert!(!flags.intersects(never), "{never:?}");
        }
    }

    #[test]
    fn a_development_window_keeps_its_place_apart() {
        assert_ne!(state_file(true), state_file(false));
        assert_eq!(state_file(false), ".window-state.json");
    }

    #[test]
    fn a_window_whose_screen_is_gone_comes_back_whole_on_one_that_is_there() {
        let rect = |x, y, w, h| Rect { x, y, w, h };
        let laptop = rect(0, 0, 1366, 728);
        let desk = rect(1366, 0, 2560, 1400);
        let on_desk = rect(1800, 200, 1280, 800);
        // Both screens there: exactly as it was left, over the edge between them too.
        for as_left in [
            on_desk,
            rect(900, 60, 900, 600),
            rect(-300, 40, 900, 600),
            rect(100, 100, 720, 480),
        ] {
            assert_eq!(fitted(as_left, &[laptop, desk], 40), as_left);
        }
        // The desk's screen is unplugged: on the laptop's, no larger than it.
        let now = fitted(on_desk, &[laptop], 40);
        assert_eq!(now, rect(86, 0, 1280, 688));
        // A sliver at the edge, or the title bar above the top, is nothing to hold.
        assert_eq!(
            fitted(rect(1360, 100, 900, 600), &[laptop], 40),
            rect(466, 88, 900, 600)
        );
        assert_eq!(
            fitted(rect(100, -300, 900, 600), &[laptop], 40),
            rect(100, 0, 900, 600)
        );
        // Nothing known about the screens changes nothing.
        assert_eq!(fitted(on_desk, &[], 40), on_desk);
    }

    #[test]
    fn a_window_without_a_bar_is_held_by_its_own_top() {
        let rect = |x, y, w, h| Rect { x, y, w, h };
        let screen = rect(0, 0, 1366, 728);
        // It may be as tall as the screen, and stays where enough of its top can be seen.
        for as_left in [screen, rect(200, 700, 900, 600), rect(-700, 0, 900, 600)] {
            assert_eq!(fitted(as_left, &[screen], 0), as_left);
        }
        // A sliver of its top is nothing to hold.
        assert_eq!(
            fitted(rect(200, 710, 900, 600), &[screen], 0),
            rect(200, 128, 900, 600)
        );
        assert_eq!(
            fitted(rect(100, -10, 900, 600), &[screen], 0),
            rect(100, 0, 900, 600)
        );
    }

    #[test]
    fn where_the_window_was_left_is_read_from_the_plugins_file() {
        let file = std::env::temp_dir().join(format!("kasten-window-{}.json", std::process::id()));
        std::fs::write(&file, r#"{"main":{"width":900,"height":600,"x":5,"y":6,"prev_x":1,"prev_y":2,"maximized":true,"visible":true,"decorated":true,"fullscreen":false}}"#).unwrap();
        let was = left(&file).unwrap();
        assert_eq!((was.width, was.prev_x, was.maximized), (900, 1, true));
        std::fs::write(&file, "{ \"main\": ").unwrap();
        assert_eq!(left(&file), None);
        let _ = std::fs::remove_file(&file);
        assert_eq!(left(&file), None);
    }

    #[test]
    fn the_background_matches_the_page() {
        assert_eq!(background(false), Color(255, 255, 255, 255));
        assert_eq!(background(true), Color(0x19, 0x19, 0x19, 255));
    }

    /// While a web tab lies over the main window, `get_webview_window` finds
    /// no main window: everything but its first moments asks `get_window`.
    #[test]
    fn the_main_window_is_found_while_a_web_tab_is_open() {
        fn look(dir: &Path, found: &mut Vec<String>) {
            for entry in std::fs::read_dir(dir).unwrap().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    look(&path, found);
                } else if path.extension().is_some_and(|e| e == "rs")
                    && std::fs::read_to_string(&path)
                        .unwrap()
                        .contains(&["get_webview_window", "(MAIN)"].concat())
                {
                    found.push(path.file_name().unwrap().to_string_lossy().into_owned());
                }
            }
        }
        let mut found = Vec::new();
        look(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
            &mut found,
        );
        assert_eq!(found, ["main_window.rs"], "ask `get_window(MAIN)` instead");
        let own = include_str!("main_window.rs");
        assert_eq!(
            own.matches(&["get_webview_window", "(MAIN)"].concat())
                .count(),
            1
        );
    }
}
