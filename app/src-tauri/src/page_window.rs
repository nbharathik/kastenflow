//! A page in a window of its own: one page, whiteboard or deck without the sidebar and the tabs, for a second screen. It is the
//! app's own page (`index.html?window=<path>`) and reads and saves through the same core as the main window, so a file that changed
//! somewhere else is seen the same way in both. It may call what a page needs of the vault and nothing that is about the app itself
//! (`COMMANDS`, held to by `guard.rs`). What one window saves the others are told (`tell_windows`), and each window writes what is
//! waiting in it before it closes.

use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    Window, WindowEvent,
};

use crate::closing::MAIN;
use crate::presenter::{Rect, beside, centred, in_address, other_monitor, rect_of};

/// What the name of every such window begins with.
const PREFIX: &str = "page-";
/// The event a window writes its waiting typing on, before it closes.
const CLOSING: &str = "kasten://page-closing";
/// The event that says which files another window saved.
const SAVED: &str = "kasten://window-saved";
const WIDTH: f64 = 900.0;
const HEIGHT: f64 = 780.0;
/// More than anybody keeps in sight, and few enough for a small computer.
const MOST: usize = 8;
/// How long a window has to answer that it closes or stays, before closing it once more goes through.
const ANSWERS: Duration = Duration::from_secs(3);
/// How long the windows have to write when the app goes.
const WRITING: Duration = Duration::from_secs(8);

/// What a page window may ask of the core: reading the vault, and the edits a page, a whiteboard or a deck makes of itself and
/// what it holds. Settings, backups, chats, whole-vault changes and everything about the app's windows stay with the main window.
const COMMANDS: &[&str] = &[
    "page_window_close",
    "page_window_stay",
    "tell_windows",
    "pages_saved",
    "app_info",
    "vault_ready",
    "vault_status",
    "vault_revision",
    "vault_rescan",
    "commit_edits",
    "get_config",
    "open_url",
    "web_title",
    "save_download",
    "reveal_in_folder",
    "list_notes",
    "notes_at",
    "read_note",
    "create_note",
    "save_note_body",
    "set_note_task",
    "set_note_meta",
    "rename_note",
    "search_notes",
    "search_things",
    "note_backlinks",
    "note_mentions",
    "day_mentions",
    "related_notes",
    "list_tasks",
    "note_stats",
    "note_history",
    "note_version",
    "project_contents",
    "project_summaries",
    "tag_schemas",
    "tag_formulas",
    "check_formula",
    "set_tags",
    "update_props",
    "replace_section",
    "append_note",
    "apply_template",
    "missing_templates",
    "page_blocks",
    "agent_marks",
    "agent_marked",
    "accept_agent_marks",
    "list_proposals",
    "agent_policy",
    "comments",
    "add_comment",
    "resolve_comment",
    "reanchor_comment",
    "text_highlights",
    "add_text_highlight",
    "edit_text_highlight",
    "move_text_highlight",
    "remove_text_highlight",
    "collections",
    "collection",
    "captured_from",
    "bibliography",
    "references",
    "reference_uses",
    "list_sources",
    "read_source",
    "source_highlights",
    "all_highlights",
    "save_asset",
    "add_asset",
    "list_assets",
    "asset_info",
    "set_asset_meta",
    "asset_thumb",
    "asset_usage",
    "assets_usage",
    "read_asset",
    "list_boards",
    "read_board",
    "add_to_board",
    "add_sticky",
    "connect_nodes",
    "group_nodes",
    "board_apply",
    "boards_with",
    "list_diagrams",
    "read_diagram",
    "read_diagram_preview",
    "diagram_draft_svg",
    "list_animations",
    "read_animation",
    "animation_known",
    "list_decks",
    "read_deck",
    "search_slides",
    "save_deck",
    "list_deck_templates",
    "list_layout_library",
    "read_library_layout",
    "read_brand_kit",
    "math_macros",
    "voice",
    "voice_sound",
    "plugins_list",
    "smart_run_enabled",
    "smart_page_info",
    "desktop_prefs",
];

/// The open windows: the file each shows, by the window's name, and since when it owes an answer to being closed.
static OPEN: Mutex<BTreeMap<String, Shown>> = Mutex::new(BTreeMap::new());

struct Shown {
    path: String,
    asked: Option<Instant>,
}

/// Whether closing the window goes through at once: it was asked a while ago and has not answered, so nothing is to be had from it.
fn silent(asked: Option<Instant>, now: Instant) -> bool {
    asked.is_some_and(|since| now.saturating_duration_since(since) >= ANSWERS)
}

fn open() -> std::sync::MutexGuard<'static, BTreeMap<String, Shown>> {
    OPEN.lock().unwrap_or_else(|e| e.into_inner())
}

/// Whether `label` names a window with a page of its own: only this file makes such a name.
pub fn is_page_window(label: &str) -> bool {
    label
        .strip_prefix(PREFIX)
        .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// The names of the open windows.
pub fn labels() -> Vec<String> {
    open().keys().cloned().collect()
}

pub fn may_call(command: &str) -> bool {
    COMMANDS.contains(&command)
}

/// Whether a file can have a window: a page, a whiteboard or a deck, by its path in the vault.
fn fits(path: &str) -> bool {
    path.len() < 1024
        && !path.starts_with('/')
        && !path.contains(['\\', '\0'])
        && !path.split('/').any(|part| part == "..")
        && [".md", ".canvas", ".deck"]
            .iter()
            .any(|end| path.ends_with(end))
}

/// The first number no open window has.
fn free_label(taken: &BTreeMap<String, Shown>) -> Option<String> {
    (1..=MOST)
        .map(|n| format!("{PREFIX}{n}"))
        .find(|label| !taken.contains_key(label))
}

/// Says `payload` to the main window and to every page window.
pub fn tell<P: Serialize + Clone>(app: &AppHandle, event: &str, payload: P) {
    let _ = app.emit_to(MAIN, event, payload.clone());
    for label in open().keys() {
        let _ = app.emit_to(label.as_str(), event, payload.clone());
    }
}

/// Puts the window on another monitor, if there is one, else beside the main window.
fn place(app: &AppHandle, window: &WebviewWindow, already: usize) {
    let monitors: Vec<Rect> = app
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let area = m.work_area();
            Rect {
                x: area.position.x,
                y: area.position.y,
                w: area.size.width,
                h: area.size.height,
            }
        })
        .collect();
    let (Some(main), Ok(size)) = (
        app.get_window(MAIN).as_ref().and_then(rect_of),
        window.outer_size(),
    ) else {
        return;
    };
    let size = (size.width, size.height);
    let (x, y) = match other_monitor(&monitors, main) {
        Some(area) => centred(area, size),
        None => beside(main, size, None),
    };
    // Each a little lower than the one before, so that none hides another.
    let step = 32 * already as i32;
    let (x, y) = monitors
        .iter()
        .find(|m| other_monitor(&monitors, main).map_or(m.contains(main.centre()), |o| o == **m))
        .map_or((x, y), |m| {
            let last = (
                m.x + m.w as i32 - size.0 as i32,
                m.y + m.h as i32 - size.1 as i32,
            );
            (
                (x + step).min(last.0).max(m.x),
                (y + step).min(last.1).max(m.y),
            )
        });
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

/// Opens a window for the file at `path`, or brings the one it has forward. Off the main thread, as `open_presenter` is.
#[tauri::command(async)]
pub fn open_page_window(app: AppHandle, path: String) -> Result<(), String> {
    if !fits(&path) {
        return Err("Only a page, a whiteboard or a deck can have a window of its own".into());
    }
    let has = open()
        .iter()
        .find(|(_, shown)| shown.path == path)
        .map(|(label, _)| label.clone());
    if let Some(window) = has.and_then(|label| app.get_webview_window(&label)) {
        let _ = window.unminimize();
        let _ = window.show();
        return window.set_focus().map_err(|err| err.to_string());
    }
    let (label, already) = {
        let mut taken = open();
        let label = free_label(&taken)
            .ok_or("Eight pages have a window already. Close one of them first.")?;
        let already = taken.len();
        taken.insert(
            label.clone(),
            Shown {
                path: path.clone(),
                asked: None,
            },
        );
        (label, already)
    };
    let address = format!("index.html?window={}", in_address(&path));
    let made = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(address.into()))
        .title("KastenFlow")
        .inner_size(WIDTH, HEIGHT)
        .min_inner_size(360.0, 320.0)
        .build();
    match made {
        Ok(window) => {
            place(&app, &window, already);
            let _ = window.set_focus();
            Ok(())
        }
        Err(err) => {
            open().remove(&label);
            Err(err.to_string())
        }
    }
}

/// What a window did to files, for the others.
#[derive(Serialize, Clone)]
struct Told {
    paths: Vec<String>,
    /// Where a file was, and where it is now.
    moves: Vec<(String, String)>,
}

/// A window saved these files, or, with none named, may have changed any: the others look at them again. A page of `moves` that
/// is open in another window goes on there at its new place.
#[tauri::command]
pub fn tell_windows(
    app: AppHandle,
    window: Window,
    paths: Vec<String>,
    moves: Vec<(String, String)>,
) {
    let mut others = labels();
    if others.is_empty() {
        return;
    }
    others.push(MAIN.to_owned());
    let told = Told { paths, moves };
    for label in others.iter().filter(|label| *label != window.label()) {
        let _ = app.emit_to(label.as_str(), SAVED, &told);
    }
}

/// The window has written what waited in it, and goes.
#[tauri::command(async)]
pub fn page_window_close(window: Window) -> Result<(), String> {
    if !is_page_window(window.label()) {
        return Err("This window is not a page's".into());
    }
    window.destroy().map_err(|err| err.to_string())
}

/// The window could not write everything and has said so: it stays, and the next request to close it writes again first.
#[tauri::command]
pub fn page_window_stay(window: Window) {
    if let Some(shown) = open().get_mut(window.label()) {
        shown.asked = None;
    }
}

/// Has every page window write and close, before the app goes. Answers the files of those that could not in time.
#[tauri::command(async)]
pub fn close_page_windows(app: AppHandle) -> Vec<String> {
    for label in &labels() {
        let _ = app.emit_to(label.as_str(), CLOSING, ());
    }
    let since = Instant::now();
    while since.elapsed() < WRITING && !open().is_empty() {
        std::thread::sleep(Duration::from_millis(40));
    }
    open().values().map(|shown| shown.path.clone()).collect()
}

/// Holds a request to close a page window until it has written. It closes itself then, or says that it stays because something is not
/// saved; one that says nothing goes when it is closed once more (what is not saved is kept on this computer).
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    let label = window.label();
    if !is_page_window(label) {
        return;
    }
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            let now = Instant::now();
            let asked = match open().get_mut(label) {
                Some(shown) => {
                    let before = shown.asked;
                    shown.asked = before.or(Some(now));
                    before
                }
                None => return,
            };
            if silent(asked, now) {
                return;
            }
            // Closed twice in a moment: it is at it already.
            if asked.is_some() || window.emit_to(label, CLOSING, ()).is_ok() {
                api.prevent_close();
            }
        }
        WindowEvent::Destroyed => {
            open().remove(label);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_is_made_for_a_file_of_the_vault_and_no_other_address() {
        for ok in ["projects/a/Plan b.md", "boards/x.canvas", "library/t.deck"] {
            assert!(fits(ok), "{ok}");
        }
        for bad in [
            "../x.md",
            "/etc/x.md",
            "a\\b.md",
            "x.html",
            "",
            "https://example.com",
        ] {
            assert!(!fits(bad), "{bad}");
        }
        assert!(is_page_window("page-3"));
        for other in ["main", "page-", "page-x", "web-1", "presenter"] {
            assert!(!is_page_window(other), "{other}");
        }
    }

    #[test]
    fn only_a_window_that_does_not_answer_is_closed_without_writing() {
        let now = Instant::now();
        assert!(!silent(None, now), "never asked, or it said that it stays");
        assert!(!silent(Some(now), now + Duration::from_millis(200)));
        assert!(silent(Some(now), now + ANSWERS));
    }

    #[test]
    fn it_may_edit_its_page_and_nothing_of_the_app() {
        let handlers = include_str!("handlers.rs");
        for command in COMMANDS {
            assert!(
                handlers.contains(&format!("::{command},")),
                "{command} is not in the handler list"
            );
            assert!(crate::guard::may_call("page-1", command), "{command}");
        }
        for command in [
            "empty_trash",
            "restore_vault",
            "restore_project_to",
            "set_config",
            "set_agent_policy",
            "allow_agents_waiting",
            "open_vault",
            "chat_send",
            "ai_write",
            "smart_call",
            "browser_open",
            "backup_now",
            "github_sign_in_start",
            "mcp_token",
            "update_install",
            "presenter_post",
            "allow_embeds",
            "closing_answer",
            "open_page_window",
        ] {
            assert!(!crate::guard::may_call("page-1", command), "{command}");
        }
    }
}
