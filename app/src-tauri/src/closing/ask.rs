//! Asking the page to write everything that waits, and waiting for its answer:
//! for a thread that goes on afterwards with something that should have it all,
//! such as a backup from the tray, or that ends the app, such as an update. The
//! pages in windows of their own are asked too: each window knows only what is
//! typed in itself. Before a sync by itself they are only asked whether
//! something is not saved, so that nothing is brought in under it.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard, mpsc};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use super::MAIN;
use crate::page_window;

/// The event that asks; it carries the number the answer comes back with.
const WRITE_FIRST: &str = "kasten://write-first";

/// The event that asks for the same answer without writing anything.
const UNSAVED: &str = "kasten://unsaved";

/// How long the windows have before a sync. One that does not answer is busy
/// or broken, and never keeps the backup from going on: a save on an older
/// version of a page is joined with the newer one, or kept beside it.
const BEFORE_SYNC: Duration = Duration::from_secs(4);

/// What the page answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Wrote {
    All,
    /// The titles of what could not be written. The words are still in the
    /// page, and kept on this computer.
    NotAll(Vec<String>),
    /// No answer in time: no page is loaded, or it is busy or broken.
    NoAnswer,
}

type Waiting = Vec<(u32, mpsc::Sender<Vec<String>>)>;

static WAITING: Mutex<Waiting> = Mutex::new(Vec::new());
static NEXT: AtomicU32 = AtomicU32::new(1);

fn waiting() -> MutexGuard<'static, Waiting> {
    WAITING.lock().unwrap_or_else(|e| e.into_inner())
}

/// Asks every window to write, and waits at most `limit` for the answers.
/// Never on the main thread, which is where the answers come in.
pub fn write_first(app: &AppHandle, limit: Duration) -> Wrote {
    let mut windows = page_window::labels();
    windows.push(MAIN.to_owned());
    ask_windows(app, &windows, WRITE_FIRST, limit)
}

/// Has the pages in windows of their own write, before something the main
/// window asked for once it had written itself. Answers the titles of what
/// could not be written. Never on the main thread.
pub fn page_windows_write(app: &AppHandle) -> Vec<String> {
    left(ask_windows(
        app,
        &page_window::labels(),
        WRITE_FIRST,
        BEFORE_SYNC,
    ))
}

/// Whether something typed in a page's own window is not saved yet. Never on
/// the main thread.
pub fn page_windows_unsaved(app: &AppHandle) -> bool {
    !left(ask_windows(
        app,
        &page_window::labels(),
        UNSAVED,
        BEFORE_SYNC,
    ))
    .is_empty()
}

/// Some titles in a sentence: “Plan”, “Atlas” and 2 more.
pub fn names(titles: &[String]) -> String {
    let named: Vec<String> = titles.iter().take(3).map(|t| format!("“{t}”")).collect();
    let more = match titles.len() - named.len() {
        0 => String::new(),
        more => format!(" and {more} more"),
    };
    format!("{}{more}", named.join(", "))
}

fn left(wrote: Wrote) -> Vec<String> {
    match wrote {
        Wrote::NotAll(titles) => titles,
        Wrote::All | Wrote::NoAnswer => Vec::new(),
    }
}

fn ask_windows(app: &AppHandle, windows: &[String], event: &str, limit: Duration) -> Wrote {
    ask(limit, windows, |window, id| {
        app.emit_to(window, event, id).is_ok()
    })
}

/// Asks each of `windows` at once and waits for all of them: what is not
/// written in any counts before one that does not answer.
fn ask(limit: Duration, windows: &[String], send: impl Fn(&str, u32) -> bool) -> Wrote {
    let asked: Vec<_> = windows
        .iter()
        .map(|window| {
            let id = NEXT.fetch_add(1, Ordering::Relaxed);
            let (answer, answered) = mpsc::channel();
            waiting().push((id, answer));
            (id, send(window, id).then_some(answered))
        })
        .collect();
    let since = Instant::now();
    let mut titles = Vec::new();
    let mut silent = false;
    for (id, answered) in asked {
        let rest = limit.saturating_sub(since.elapsed());
        match answered.and_then(|answered| answered.recv_timeout(rest).ok()) {
            Some(more) => titles.extend(more),
            None => silent = true,
        }
        waiting().retain(|(of, _)| *of != id);
    }
    if !titles.is_empty() {
        Wrote::NotAll(titles)
    } else if silent {
        Wrote::NoAnswer
    } else {
        Wrote::All
    }
}

/// The page's answer to request `id`: the titles of what it could not write.
#[tauri::command]
pub fn pages_saved(id: u32, unsaved: Vec<String>) {
    if let Some((_, answer)) = waiting().iter().find(|(of, _)| *of == id) {
        let _ = answer.send(unsaved);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_answer_to_this_request_is_waited_for() {
        let second = Duration::from_secs(5);
        let answer = |left: Vec<String>| {
            ask(second, &[MAIN.to_owned()], |_, id| {
                // An answer to another request, which nobody waits for, changes nothing.
                pages_saved(NEXT.fetch_add(1, Ordering::Relaxed), vec!["Earlier".into()]);
                let left = left.clone();
                std::thread::spawn(move || pages_saved(id, left));
                true
            })
        };
        assert_eq!(answer(vec![]), Wrote::All);
        assert_eq!(
            answer(vec!["Plan".into()]),
            Wrote::NotAll(vec!["Plan".into()])
        );
        let main = [MAIN.to_owned()];
        assert_eq!(
            ask(Duration::from_millis(5), &main, |_, _| true),
            Wrote::NoAnswer
        );
        assert_eq!(ask(second, &main, |_, _| false), Wrote::NoAnswer);
    }

    #[test]
    fn what_any_window_could_not_write_is_heard() {
        let windows = ["page-1", "page-2", MAIN].map(str::to_owned);
        let answer = |unsaved: &'static str, silent: &'static str, limit: u64| {
            ask(Duration::from_millis(limit), &windows, |window, id| {
                if window != silent {
                    let left = (window == unsaved).then(|| "Plan".to_owned());
                    std::thread::spawn(move || pages_saved(id, left.into_iter().collect()));
                }
                true
            })
        };
        assert_eq!(answer("", "", 5000), Wrote::All);
        assert_eq!(
            answer("page-2", "", 5000),
            Wrote::NotAll(vec!["Plan".into()])
        );
        assert_eq!(answer("", "page-1", 50), Wrote::NoAnswer);
        // With no such window open there is nothing to wait for.
        assert_eq!(ask(Duration::ZERO, &[], |_, _| false), Wrote::All);
    }
}
