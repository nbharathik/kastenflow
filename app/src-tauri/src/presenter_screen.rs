//! Which display a slide show fills, and the moves of the main window that follow. With two displays (a laptop and a projector) the
//! show goes on the external one: the main window is moved there before it goes full screen, the presenter's window goes on the
//! display the main window came from, and when the show ends everything goes back. The choosing is in `presenter_choice.rs`.

use std::sync::{Mutex, PoisonError};

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::closing::MAIN;
use crate::presenter::Rect;
use crate::presenter_choice::{
    Choice, Display, Restore, choose, is_on, labels, middle, restore_after,
};

/// How often, and how long apart, the move of the window to the show's display is looked at again while the system settles it.
const SETTLE_TRIES: u32 = 5;
const SETTLE_EVERY: std::time::Duration = std::time::Duration::from_millis(40);

/// What is true while a show has moved the window.
struct Active {
    presenter_area: Option<Rect>,
    restore: Option<Restore>,
    /// Where the main window came from, kept even when the show started on its own display: a later move of the show needs it.
    origin: Restore,
}

static ACTIVE: Mutex<Option<Active>> = Mutex::new(None);

fn active() -> std::sync::MutexGuard<'static, Option<Active>> {
    ACTIVE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The display the presenter's window goes on while a show has chosen one; none otherwise.
pub fn presenter_area() -> Option<Rect> {
    active().as_ref().and_then(|a| a.presenter_area)
}

/// The show was moved to another display while it ran (`presenter_move`): the presenter's window goes on `presenter_area`, and the main
/// window is put back where it came from when the show ends. False when no show holds the window.
pub(crate) fn note_moved(presenter_area: Option<Rect>) -> bool {
    let mut slot = active();
    let Some(held) = slot.as_mut() else {
        return false;
    };
    held.presenter_area = presenter_area;
    held.restore = Some(held.origin);
    true
}

/// Where the main window came from, while a show holds it.
pub(crate) fn origin() -> Option<Restore> {
    active().as_ref().map(|a| a.origin)
}

pub(crate) fn outer_rect(window: &WebviewWindow) -> Option<Rect> {
    let at = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    Some(Rect {
        x: at.x,
        y: at.y,
        w: size.width,
        h: size.height,
    })
}

pub(crate) fn displays_of(app: &AppHandle) -> Vec<Display> {
    let monitors = app.available_monitors().unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten();
    let names: Vec<Option<String>> = monitors.iter().map(|m| m.name().cloned()).collect();
    monitors
        .iter()
        .zip(labels(&names))
        .map(|(m, label)| Display {
            label,
            area: Rect {
                x: m.position().x,
                y: m.position().y,
                w: m.size().width,
                h: m.size().height,
            },
            primary: primary
                .as_ref()
                .is_some_and(|p| p.position() == m.position() && p.size() == m.size()),
        })
        .collect()
}

/// The labels of the displays attached now, for the "Present on" menu.
#[tauri::command]
pub fn present_displays(app: AppHandle) -> Vec<String> {
    displays_of(&app).into_iter().map(|d| d.label).collect()
}

/// A show is about to fill the screen: moves the main window to the display `choice` names (see `Choice::parse`), and notes where the
/// presenter's window goes and how to put things back. With one display it does nothing.
#[tauri::command(async)]
pub fn present_enter(app: AppHandle, choice: String) -> Result<(), String> {
    // A show that is already holding the window keeps what it noted: where the window came from is what counts. (The lock is not held
    // while the window moves: this command runs off the main thread, which the window's moves wait for.)
    if active().is_some() {
        return Ok(());
    }
    let window = app
        .get_webview_window(MAIN)
        .ok_or("The main window is not open")?;
    let displays = displays_of(&app);
    let before = outer_rect(&window).ok_or("The window has no place to be read")?;
    let maximized = window.is_maximized().unwrap_or(false);
    let Some(plan) = choose(&displays, before, &Choice::parse(&choice)) else {
        return Ok(());
    };
    if plan.moved {
        let area = displays[plan.show].area;
        // A window that is full screen (F11) stays on its display until it leaves full screen: it goes first.
        if window.is_fullscreen().unwrap_or(false) {
            let _ = window.set_fullscreen(false);
        }
        // A maximised window does not move; it is maximised again where it came from.
        if maximized {
            let _ = window.unmaximize();
        }
        let size = (before.w.min(area.w), before.h.min(area.h));
        let (x, y) = middle(area, size);
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|err| err.to_string())?;
        // A display with another scale changes the window's size when it arrives (the system sends the change after the move), so
        // the size is set on the new display and the position is looked at again until the window is on it: the full screen that
        // follows then fills this display and not the one the window came from.
        let _ = window.set_size(PhysicalSize::new(size.0, size.1));
        for _ in 0..SETTLE_TRIES {
            let landed = outer_rect(&window).is_some_and(|now| is_on(&displays, now, plan.show));
            if landed {
                break;
            }
            let _ = window.set_position(PhysicalPosition::new(x, y));
            std::thread::sleep(SETTLE_EVERY);
        }
    }
    *active() = Some(Active {
        presenter_area: plan.presenter.map(|i| displays[i].area),
        restore: restore_after(&plan, before, maximized),
        origin: Restore {
            rect: before,
            maximized,
        },
    });
    Ok(())
}

/// The show ended: the window leaves full screen and goes back to the display and place it came from.
#[tauri::command]
pub fn present_leave(app: AppHandle) {
    let noted = active().take();
    let Some(window) = app.get_webview_window(MAIN) else {
        return;
    };
    let _ = window.set_fullscreen(false);
    // A display that was unplugged during the show cannot take the window back: it comes to the main display instead.
    let restore = noted
        .and_then(|a| a.restore)
        .map(|r| crate::presenter_move::visible_restore(&displays_of(&app), r));
    if let Some(Restore { rect, maximized }) = restore {
        let _ = window.set_size(PhysicalSize::new(rect.w, rect.h));
        let _ = window.set_position(PhysicalPosition::new(rect.x, rect.y));
        if maximized {
            let _ = window.maximize();
        }
    }
}
