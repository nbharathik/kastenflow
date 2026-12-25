//! A web view that stays hidden costs a process and does nothing. The ones
//! hidden for ten minutes are closed, the same way the one used least recently
//! is when a fifth is wanted: the tab keeps its address and loads it again when
//! it is shown. While no view is hidden there is nothing to look at, and this
//! sleeps until one is.

use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use super::{Browser, drop_view};

/// How long a view may stay hidden.
pub const IDLE: Duration = Duration::from_secs(10 * 60);

/// Starts looking, for as long as the app runs.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let browser = app.state::<Browser>();
        loop {
            match browser.reg(|r| r.hidden_longest()) {
                Some(since) => tokio::time::sleep_until((since + IDLE).into()).await,
                // A view hidden before this wait began has left its word.
                None => browser.hid.notified().await,
            }
            sweep(&app, Instant::now(), IDLE);
        }
    });
}

/// Closes the views hidden for `idle` or longer at `now`; says how many went.
fn sweep(app: &AppHandle, now: Instant, idle: Duration) -> usize {
    let browser = app.state::<Browser>();
    let stale = browser.reg(|r| r.stale(now, idle));
    for id in &stale {
        drop_view(app, &browser, id, true);
    }
    stale.len()
}
