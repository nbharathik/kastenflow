//! What stands between a terminal's program and the page that shows it: a
//! small buffer that joins output into pieces, and holds the reader back while
//! the page is behind. A program that prints without end then waits, as in any
//! terminal, instead of filling memory. Once the program is over nothing here
//! waits for the page any more, so ending a terminal never hangs.

use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

/// The most output in one piece.
pub const PIECE: usize = 32 * 1024;
/// How long output is gathered before it goes out as one piece.
const GATHER: Duration = Duration::from_millis(8);
/// Output the page has not acknowledged, over which nothing more is sent.
pub const BEHIND: usize = 1024 * 1024;
/// Output read ahead of what is sent.
const AHEAD: usize = 2 * PIECE;
/// What is still taken of a program that is over: something it left running
/// may print for ever.
const LATE: usize = 1024 * 1024;
/// How often the last output of a program may keep coming.
const TURNS: usize = 8;

/// What the page gets, in this order: output, then the end, once.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Out {
    Bytes(Vec<u8>),
    /// The exit code; none when a signal ended the program.
    Exit(Option<i32>),
}

#[derive(Default)]
struct State {
    waiting: Vec<u8>,
    /// Sent and not acknowledged.
    unacked: usize,
    last_sent: Option<Instant>,
    /// The program is over, or being ended: nothing waits for the page.
    winding_up: bool,
    late: usize,
    /// No more output can come.
    drained: bool,
    /// More could come, and is not waited for.
    gave_up: bool,
    code: Option<Option<i32>>,
    told: bool,
}

impl State {
    fn may_send(&self) -> bool {
        !self.waiting.is_empty() && (self.winding_up || self.unacked < BEHIND)
    }

    fn over(&self) -> Option<Option<i32>> {
        let empty = self.waiting.is_empty() && (self.drained || self.gave_up);
        self.code.filter(|_| empty)
    }
}

#[derive(Default)]
pub struct Flow {
    state: Mutex<State>,
    moved: Condvar,
}

impl Flow {
    fn held(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn change(&self, change: impl FnOnce(&mut State)) {
        change(&mut self.held());
        self.moved.notify_all();
    }

    fn wait_until(&self, done: impl Fn(&State) -> bool) -> MutexGuard<'_, State> {
        self.moved
            .wait_while(self.held(), |s| !done(s))
            .unwrap_or_else(|e| e.into_inner())
    }

    fn wait_for(&self, most: Duration, done: impl Fn(&State) -> bool) -> bool {
        let (state, _) = self
            .moved
            .wait_timeout_while(self.held(), most, |s| !done(s))
            .unwrap_or_else(|e| e.into_inner());
        done(&state)
    }

    /// Takes in what was read, once there is room. False when the reader can stop.
    pub fn put(&self, bytes: &[u8]) -> bool {
        let mut state = self.wait_until(|s| s.winding_up || s.waiting.len() < AHEAD);
        if state.gave_up {
            return false;
        }
        let mut taken = bytes.len();
        if state.winding_up {
            taken = taken.min(LATE.saturating_sub(state.late));
            state.late += taken;
        }
        // What is over the limit is read all the same: Windows closes a
        // terminal only while somebody reads it.
        state.waiting.extend_from_slice(&bytes[..taken]);
        drop(state);
        self.moved.notify_all();
        true
    }

    /// The reader came to the end.
    pub fn drained(&self) {
        self.change(|s| s.drained = true);
    }

    /// The next thing for the page. Waits for it.
    pub fn next(&self) -> Out {
        let mut state = self.wait_until(|s| s.may_send() || s.over().is_some());
        if let Some(code) = state.over() {
            return Out::Exit(code);
        }
        // The first output after a pause goes at once, so typing is not slowed.
        let since = state.last_sent.map_or(GATHER, |at| at.elapsed());
        if let Some(rest) = GATHER.checked_sub(since).filter(|d| !d.is_zero()) {
            let (joined, _) = self
                .moved
                .wait_timeout_while(state, rest, |s| {
                    s.waiting.len() < PIECE && !s.winding_up && !s.drained
                })
                .unwrap_or_else(|e| e.into_inner());
            state = joined;
        }
        let size = state.waiting.len().min(PIECE);
        let piece = state.waiting.drain(..size).collect();
        state.unacked += size;
        state.last_sent = Some(Instant::now());
        drop(state);
        self.moved.notify_all();
        Out::Bytes(piece)
    }

    /// The page has shown `bytes` more.
    pub fn ack(&self, bytes: usize) {
        self.change(|s| s.unacked = s.unacked.saturating_sub(bytes));
    }

    pub fn wind_up(&self) {
        self.change(|s| s.winding_up = true);
    }

    /// The program ended with `code`. Its last output is waited for while some
    /// comes at least every `quiet`, so that a busy computer loses none of it,
    /// and `TURNS` times that long at most: what the program left running may
    /// keep the terminal open for ever.
    pub fn ended(&self, code: Option<i32>, quiet: Duration) {
        self.change(|s| s.winding_up = true);
        for _ in 0..TURNS {
            let late = self.held().late;
            self.wait_for(quiet, |s| s.drained || s.late > late);
            let state = self.held();
            if state.drained || state.late == late {
                break;
            }
            drop(state);
            // The rest of this turn: output that comes byte by byte takes no turn each.
            self.wait_for(quiet, |s| s.drained);
        }
        self.change(|s| s.gave_up = !s.drained);
        self.change(|s| s.code = Some(code));
    }

    /// The page was told the end.
    pub fn told(&self) {
        self.change(|s| s.told = true);
    }

    /// Waits at most `most` until the page was told the end.
    pub fn wait_told(&self, most: Duration) {
        self.wait_for(most, |s| s.told);
    }
}
