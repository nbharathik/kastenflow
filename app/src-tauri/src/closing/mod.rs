//! Quitting, restarting and hiding the window write the page's waiting
//! typing first. The request is held and the page is asked to write what
//! is waiting (features/workspace/page/close-writes.ts); it says through
//! `closing_answer` that it is at it, and then that all is written or that
//! something is not. In that case the page shows the person what, before the
//! app quits or restarts. A page that does not answer at all, busy or broken,
//! never keeps the app open: after a few seconds it goes ahead anyway, and
//! asking again after a moment goes ahead at once.
//!
//! `flow.rs` decides what each request does; this carries it out. Only the
//! main window takes part: any other window closes on its own. `ask.rs` is
//! for a thread that goes on after the page has written (a backup from the
//! tray, an update).

pub mod ask;
mod flow;

use std::sync::Mutex;
use std::time::Duration;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, ExitRequestApi, Manager, Window, WindowEvent};

use crate::app_settings::AppSettings;

pub use flow::Then;
use flow::{Act, Event, Flow};

/// The label of the window the flow belongs to.
pub const MAIN: &str = "main";

/// The event the page writes its waiting typing on. It carries what follows:
/// `hide`, `quit` or `restart`.
const WRITE_NOW: &str = "kasten://closing";

/// The event the page asks the person on, about what it could not write. It
/// carries what follows: `quit` or `restart`.
const ASK_PERSON: &str = "kasten://closing-asks";

/// How long the page has to say it is writing before the app goes ahead
/// anyway.
const GRACE: Duration = Duration::from_secs(5);

/// How long the page has before asking for the same again goes ahead without
/// it: longer than between two clicks.
const MOMENT: Duration = Duration::from_millis(1500);

/// How long a page that is writing has to finish. It gives up sooner itself
/// (`WAIT_MS` in before-exit.ts) and says that something is not written.
const WRITING: Duration = Duration::from_secs(30);

static FLOW: Mutex<Flow> = Mutex::new(Flow::new());

/// Feeds `event` to the flow and carries out its answer. Says whether a
/// request from the system should be held.
fn run(app: &AppHandle, event: Event) -> bool {
    // A panic inside a step cannot leave the flow half-changed: carry on.
    let step = FLOW.lock().unwrap_or_else(|e| e.into_inner()).on(event);
    match step.act {
        Act::Nothing => {}
        Act::AskPage { round, then } => ask_page(app, round, then),
        Act::GiveTime { round } => grace(app, round, WRITING),
        Act::AskPerson(then) => ask_person(app, then),
        Act::Do(then) => carry_out(app, then),
    }
    step.hold
}

/// Asks the page to write, and goes ahead after the grace time whatever it
/// does.
fn ask_page(app: &AppHandle, round: u32, then: Then) {
    if app.emit_to(MAIN, WRITE_NOW, then).is_err() {
        run(app, Event::Written);
        return;
    }
    grace(app, round, GRACE);
}

/// Tells the flow when wait `round` has lasted for `time`.
fn grace(app: &AppHandle, round: u32, time: Duration) {
    let app = app.clone();
    // Without a thread to wait on, the page's answer or a second request
    // still goes ahead.
    let _ = std::thread::Builder::new()
        .name("kasten-closing".into())
        .spawn(move || {
            std::thread::sleep(MOMENT);
            run(&app, Event::Late(round));
            std::thread::sleep(time.saturating_sub(MOMENT));
            run(&app, Event::GraceOver(round));
        });
}

/// Brings the window forward, where the page asks what to do about what it
/// could not write.
fn ask_person(app: &AppHandle, then: Then) {
    crate::main_window::show_main(app);
    if app.emit_to(MAIN, ASK_PERSON, then).is_err() {
        run(app, Event::Go);
    }
}

fn carry_out(app: &AppHandle, then: Then) {
    // Chats that are working are saved as interrupted before the app goes.
    if matches!(then, Then::Quit | Then::Restart) {
        crate::chat::commands::interrupt_chats(app);
    }
    match then {
        Then::Hide => {
            if let Some(window) = app.get_webview_window(MAIN) {
                let _ = window.hide();
            }
            if !cfg!(target_os = "macos") {
                tell_once_it_keeps_running(app);
            }
        }
        Then::Quit => app.exit(0),
        // Unlike `restart`, this lets the exit run as usual first:
        // typing is committed and the window's place saved.
        Then::Restart => app.request_restart(),
    }
}

/// What closing the main window does: the window goes and Kasten keeps
/// running, in the Dock on a Mac, as Mac apps do, and in the tray
/// elsewhere; unless the person chose that closing quits, which a Mac's
/// Dock does not need.
pub fn closing_does(mac: bool, keep_running: bool) -> Then {
    if mac || keep_running {
        Then::Hide
    } else {
        Then::Quit
    }
}

fn settings(app: &AppHandle) -> Option<(std::path::PathBuf, AppSettings)> {
    let dir = app.path().app_config_dir().ok()?;
    let settings = AppSettings::load(&dir);
    Some((dir, settings))
}

/// The first time closing leaves Kasten running, a notice says so.
fn tell_once_it_keeps_running(app: &AppHandle) {
    let Some((dir, settings)) = settings(app) else {
        return;
    };
    if settings.told_keep_running {
        return;
    }
    crate::notify::tell(app, crate::notify::Notice::KeepsRunning);
    let _ = AppSettings::update(&dir, |s| s.told_keep_running = true);
}

/// Holds a request to close the main window until the page has written.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };
    if window.label() != MAIN {
        return;
    }
    let app = window.app_handle();
    let keep = settings(app).is_none_or(|(_, s)| s.keeps_running());
    if run(
        app,
        Event::Asked(closing_does(cfg!(target_os = "macos"), keep)),
    ) {
        api.prevent_close();
    }
}

/// The page's own Quit: the way out where a desktop shows no tray icon.
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    quit_when_written(&app);
}

/// Quits once the page has written, as from the tray's Quit.
pub fn quit_when_written(app: &AppHandle) {
    run(app, Event::Asked(Then::Quit));
}

/// Holds a request to quit that comes from the system; the app's own `exit`
/// and `request_restart` go through. A Mac asks nothing on its own Quit, so the
/// menu there has ours (`app_menu.rs`).
pub fn on_exit_requested(app: &AppHandle, api: &ExitRequestApi, code: Option<i32>) {
    if code.is_none() && run(app, Event::Asked(Then::Quit)) {
        api.prevent_exit();
    }
}

/// Restarts the app once the page has written its waiting typing: on a
/// newly chosen vault, or on a new version.
pub fn restart_when_written(app: &AppHandle) {
    run(app, Event::Asked(Then::Restart));
}

/// What the page says while the app closes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PageSays {
    /// It has the request and is writing.
    Writing,
    /// Everything is written.
    Written,
    /// Something could not be written; its words are kept on this computer.
    Unsaved,
    /// The person goes ahead all the same.
    Go,
    /// The person stays.
    Stay,
}

#[tauri::command]
pub fn closing_answer(app: AppHandle, says: PageSays) {
    let event = match says {
        PageSays::Writing => Event::Heard,
        PageSays::Written => Event::Written,
        PageSays::Unsaved => Event::Unsaved,
        PageSays::Go => Event::Go,
        PageSays::Stay => Event::Stay,
    };
    run(&app, event);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closing_keeps_kasten_running_unless_asked_to_quit() {
        assert_eq!(closing_does(true, false), Then::Hide);
        assert_eq!(closing_does(true, true), Then::Hide);
        assert_eq!(closing_does(false, true), Then::Hide);
        assert_eq!(closing_does(false, false), Then::Quit);
    }
}
