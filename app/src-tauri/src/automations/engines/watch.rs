//! The watch over a program that works for an automation: its lines are
//! counted as they come, and at the first limit it meets, the person's Stop, or
//! the first thing it does that it was never given, it is ended with all it
//! started. The program is told the same limits where it knows them; this does
//! not trust it to keep them.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use kasten_core::automation::{Answer, Limits};

use super::tally::Tally;
use super::words::failure;
use crate::chat::cli::process::{Recv, Transport};

/// How often the time and Stop are looked at.
const LOOK: Duration = Duration::from_millis(50);
/// Lines of its errors kept, to say why it ended.
const ERRORS: usize = 20;

pub const STOPPED: &str = "It was stopped.";

/// How far a run may go.
#[derive(Debug, Clone, Copy)]
pub struct Bounds {
    pub turns: u32,
    pub tokens: u64,
    pub dollars: f64,
    pub time: Duration,
    /// How long a program has to end by itself once it is done.
    pub grace: Duration,
}

impl Bounds {
    pub fn of(limits: &Limits) -> Bounds {
        Bounds {
            turns: limits.turns,
            tokens: limits.tokens,
            dollars: limits.dollars,
            time: Duration::from_secs(u64::from(limits.minutes) * 60),
            grace: Duration::from_secs(15),
        }
    }

    pub fn out_of_turns(&self) -> String {
        format!(
            "It was ended at its limit of {} requests to the model.",
            self.turns
        )
    }

    pub fn out_of_tokens(&self) -> String {
        format!("It was ended at its limit of {} tokens.", self.tokens)
    }

    pub fn out_of_money(&self) -> String {
        format!("It was ended at its limit of ${:.2}.", self.dollars)
    }

    pub fn out_of_time(&self) -> String {
        match self.time.as_secs() / 60 {
            1 => "It was ended at its limit of 1 minute.".to_owned(),
            n => format!("It was ended at its limit of {n} minutes."),
        }
    }

    /// The limit that `tally` is past, if it is past one.
    fn met(&self, tally: &Tally) -> Option<String> {
        if tally.turns > self.turns {
            Some(self.out_of_turns())
        } else if tally.tokens > self.tokens {
            Some(self.out_of_tokens())
        } else if tally.dollars.is_some_and(|spent| spent > self.dollars) {
            Some(self.out_of_money())
        } else {
            None
        }
    }
}

/// Reads a program's output, a line at a time.
pub trait Reader {
    /// The program's name.
    fn label(&self) -> &'static str;
    /// How the person signs in to it.
    fn sign_in(&self) -> &'static str;
    fn line(&mut self, line: &str, tally: &mut Tally, bounds: &Bounds);
}

/// Tells the program `prompt` and watches it to its end.
pub fn watch(
    program: &mut dyn Transport,
    prompt: &str,
    reader: &mut dyn Reader,
    bounds: &Bounds,
    cancel: &AtomicBool,
) -> Answer {
    let began = Instant::now();
    let mut tally = Tally::default();
    let mut errors: Vec<String> = Vec::new();
    // Why it was ended from here, once it was; and when it said it was done.
    let mut ended: Option<String> = None;
    let mut done_at: Option<Instant> = None;
    let mut killed = false;
    program.send_all(prompt);
    loop {
        if ended.is_none() {
            if cancel.load(Ordering::SeqCst) {
                ended = Some(STOPPED.to_owned());
            } else if done_at.is_none() && began.elapsed() >= bounds.time {
                ended = Some(bounds.out_of_time());
            }
        }
        let lingers = done_at.is_some_and(|at| at.elapsed() >= bounds.grace);
        if (ended.is_some() || lingers) && !killed {
            program.kill();
            killed = true;
        }
        match program.recv(LOOK) {
            // What it still says once it is ended, or done, counts for nothing.
            Recv::Out(line) if ended.is_none() && done_at.is_none() => {
                reader.line(&line, &mut tally, bounds);
                ended = tally.broke.take().or_else(|| bounds.met(&tally));
                if tally.done.is_some() {
                    done_at = Some(Instant::now());
                }
            }
            Recv::Err(line) => {
                errors.push(line);
                if errors.len() > ERRORS {
                    errors.remove(0);
                }
            }
            Recv::Ended(_) => break,
            Recv::Out(_) | Recv::Quiet => {}
        }
    }
    let problem = ended.or_else(|| match tally.done.take() {
        Some(Ok(())) => None,
        Some(Err(why)) => Some(why),
        None => {
            let said = tally.complaint.take().unwrap_or_else(|| errors.join("\n"));
            Some(failure(reader.label(), &said, reader.sign_in()))
        }
    });
    tally.answer(problem)
}
