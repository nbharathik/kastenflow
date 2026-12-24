//! Asking the page to write everything that waits, and waiting for its answer:
//! for a thread that goes on afterwards with something that should have it all,
//! such as a backup from the tray, or that ends the app, such as an update.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard, mpsc};
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use super::MAIN;

/// The event that asks; it carries the number the answer comes back with.
const WRITE_FIRST: &str = "kasten://write-first";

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

/// Asks the page to write, and waits at most `limit` for its answer. Never on
/// the main thread, which is where the answer comes in.
pub fn write_first(app: &AppHandle, limit: Duration) -> Wrote {
    ask(limit, |id| app.emit_to(MAIN, WRITE_FIRST, id).is_ok())
}

fn ask(limit: Duration, send: impl FnOnce(u32) -> bool) -> Wrote {
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let (answer, answered) = mpsc::channel();
    waiting().push((id, answer));
    let wrote = send(id)
        .then(|| answered.recv_timeout(limit).ok())
        .flatten();
    waiting().retain(|(of, _)| *of != id);
    match wrote {
        Some(left) if left.is_empty() => Wrote::All,
        Some(left) => Wrote::NotAll(left),
        None => Wrote::NoAnswer,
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
            ask(second, |id| {
                // An answer to an earlier request changes nothing.
                pages_saved(id.wrapping_sub(1), vec!["Earlier".into()]);
                std::thread::spawn(move || pages_saved(id, left));
                true
            })
        };
        assert_eq!(answer(vec![]), Wrote::All);
        assert_eq!(
            answer(vec!["Plan".into()]),
            Wrote::NotAll(vec!["Plan".into()])
        );
        assert_eq!(ask(Duration::from_millis(5), |_| true), Wrote::NoAnswer);
        assert_eq!(ask(second, |_| false), Wrote::NoAnswer);
        assert!(waiting().is_empty());
    }
}
