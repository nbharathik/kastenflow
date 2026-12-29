//! The app's side: a loop that takes up the requests in the mailbox and gives
//! each to a handler, and keeps saying the app is there. It runs on threads of
//! its own inside the app, asleep until its bell rings; `stop` ends it.

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::thread::JoinHandle;
use std::time::{Duration, Instant as Clock};

use serde_json::Value;

use super::ALIVE_EVERY_MS;
use super::alive::Hold;
use super::bell::{Bell, Heard};
use super::call::{Call, Reply, Request};
use super::files::{Mailbox, Taken};
use crate::error::{Error, Result};
use crate::time::Instant;

/// How often the mailbox is looked at while nothing is known to ring.
const QUICK: Duration = Duration::from_millis(100);
/// How often it is looked at all the same with a bell that works.
const SLOW: Duration = Duration::from_secs(10);
/// How often the sign of life is written, and old files are swept with it.
const SAY_EVERY: Duration = Duration::from_millis(ALIVE_EVERY_MS);
/// The most requests being worked on at once; the rest wait their turn.
const MAX_PARALLEL: usize = 4;

/// What the app does with a request: the answer's result, or one plain
/// sentence for why not. The call is checked already (it names a place inside
/// the vault); the handler checks the document again.
pub type Handler = Arc<dyn Fn(Request, Call) -> std::result::Result<Value, String> + Send + Sync>;

/// A running server. Dropping it stops it.
pub struct Server {
    stop: Arc<AtomicBool>,
    bell: Bell,
    thread: Option<JoinHandle<()>>,
}

impl Server {
    /// Ends the loop and says the app is gone. Requests being worked on
    /// finish and answer.
    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        self.bell.nudge();
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Starts answering requests in `mailbox`, telling `version` as the app's.
/// Nothing rings, so the mailbox is looked at often.
pub fn serve(mailbox: Mailbox, version: &str, handler: Handler) -> Result<Server> {
    serve_with(mailbox, version, handler, Bell::new())
}

/// `serve`, asleep until `bell` rings: the same bell is given to the vault's
/// watcher (`watch::watch_with`), before or after.
pub fn serve_with(mailbox: Mailbox, version: &str, handler: Handler, bell: Bell) -> Result<Server> {
    let mut hold = None;
    mailbox.stay_alive(version, Instant::now().millis, &mut hold)?;
    let stop = Arc::new(AtomicBool::new(false));
    let (flag, version, heard) = (Arc::clone(&stop), version.to_owned(), bell.clone());
    let thread = std::thread::Builder::new()
        .name("kasten-bridge".into())
        .spawn(move || run(&mailbox, &version, &handler, &flag, &heard, hold))
        .map_err(Error::Io)?;
    Ok(Server {
        stop,
        bell,
        thread: Some(thread),
    })
}

/// Whether the bell can be trusted. Each sign of life the server writes is a
/// change the watcher has to ring for: once it has, the server sleeps, and if
/// it has not by the next one, the server looks by itself again.
#[derive(Default)]
struct Trust {
    works: bool,
    /// The rings heard when the last sign of life was written.
    said_at: u64,
}

impl Trust {
    fn heard(&mut self, now: Heard) {
        self.works |= now.rings > self.said_at;
    }

    /// A new sign of life is about to be written.
    fn saying(&mut self, now: Heard) {
        self.works = now.rings > self.said_at;
        self.said_at = now.rings;
    }

    fn sleep(&self) -> Duration {
        if self.works { SLOW } else { QUICK }
    }
}

fn run(
    mailbox: &Mailbox,
    version: &str,
    handler: &Handler,
    stop: &AtomicBool,
    bell: &Bell,
    mut hold: Option<Hold>,
) {
    let busy = Arc::new(AtomicUsize::new(0));
    let mut trust = Trust::default();
    let (mut said, mut watchers) = (Clock::now(), 0);
    while !stop.load(Ordering::SeqCst) {
        // Read before the look, so a ring while it runs ends the sleep at once.
        let heard = bell.heard();
        trust.heard(heard);
        let now = Instant::now().millis;
        // A watcher that has just begun is tried at once.
        if said.elapsed() >= SAY_EVERY || heard.watchers != watchers {
            watchers = heard.watchers;
            trust.saying(heard);
            // A folder that went is made again; one that is now a link stays refused.
            let _ = mailbox.stay_alive(version, now, &mut hold);
            mailbox.sweep(now);
            said = Clock::now();
        }
        for id in mailbox.waiting() {
            // The rest wait until one is done, which rings too.
            if busy.load(Ordering::SeqCst) >= MAX_PARALLEL {
                break;
            }
            match mailbox.take_request(&id, now) {
                Taken::Nothing => {}
                Taken::Reply(reply) => {
                    let _ = mailbox.put_reply(&reply);
                }
                Taken::Request(request) => work(mailbox, handler, &busy, bell, request),
            }
        }
        let due = SAY_EVERY.saturating_sub(said.elapsed());
        bell.wait(heard, trust.sleep().min(due));
    }
    // What the person had selected is not left behind for the next reader.
    mailbox.clear_selection();
    mailbox.clear_alive();
}

/// Works on one request on a thread of its own, so a long build never holds
/// up the next request.
fn work(
    mailbox: &Mailbox,
    handler: &Handler,
    busy: &Arc<AtomicUsize>,
    bell: &Bell,
    request: Request,
) {
    busy.fetch_add(1, Ordering::SeqCst);
    let id = request.id.clone();
    let (mailbox_for, handler_for, busy_for, bell) = (
        mailbox.clone(),
        Arc::clone(handler),
        Arc::clone(busy),
        bell.clone(),
    );
    let started = std::thread::Builder::new()
        .name("kasten-bridge-job".into())
        .spawn(move || {
            answer(&mailbox_for, &handler_for, request);
            busy_for.fetch_sub(1, Ordering::SeqCst);
            bell.nudge();
        });
    if started.is_err() {
        busy.fetch_sub(1, Ordering::SeqCst);
        let _ = mailbox.put_reply(&Reply::failed(&id, "The app could not start that just now"));
    }
}

fn answer(mailbox: &Mailbox, handler: &Handler, request: Request) {
    let id = request.id.clone();
    let reply = match request.call() {
        Err(why) => Reply::failed(&id, why),
        Ok(call) => match catch_unwind(AssertUnwindSafe(|| handler(request, call))) {
            Ok(Ok(value)) => Reply::ok(&id, value),
            Ok(Err(why)) => Reply::failed(&id, why),
            Err(_) => Reply::failed(&id, "The app stopped while doing that: try again"),
        },
    };
    if mailbox.put_reply(&reply).is_err() {
        let _ = mailbox.put_reply(&Reply::failed(&id, "The answer was too big to send back"));
    }
}
