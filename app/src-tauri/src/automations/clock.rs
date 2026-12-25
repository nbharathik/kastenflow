//! The clock and the runs it starts. A look claims what is due and notes each
//! as a run that has begun, so nothing that was claimed can be lost without a
//! word; a second thread then carries them on, one at a time. A press of Run
//! starts at once, on a thread of its own. The clock knows the vault, the
//! ledger and who answers for an agent, not Tauri, so it is tested without a
//! window.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

use kasten_core::automation::due::{Due, claim};
use kasten_core::automation::ledger::Ledger;
use kasten_core::automation::run::{begin, carry_on};
use kasten_core::automation::{Asker, Run, RunState, Why, twice};
use kasten_core::{Instant, Kasten};

use crate::crash;

/// How often the clock looks with nothing changing.
const LOOK: Duration = Duration::from_secs(20);
/// The shortest time between two looks, however busy the vault.
const PACE: Duration = Duration::from_secs(5);
/// How often runs that another run of the app left are looked for: one that
/// was cut short a moment before this start still looks alive at first.
const LOST: Duration = Duration::from_secs(130);
/// How long closing the app waits for the runs to end.
const LEAVE: Duration = Duration::from_secs(3);

/// Why automations do nothing in a vault without a history.
pub const NO_HISTORY: &str = "Automations need the vault's history, so that every run can be undone. Turn history on in Settings.";
const CLOSED: &str = "KastenFlow was closed before it ran";

/// What the window, and a system notice, are told.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum News {
    Changed,
    /// A run left changes to look at.
    Waiting,
    Failed,
}

/// A run that has begun in this window.
struct Mine {
    path: String,
    cancel: Arc<AtomicBool>,
    /// It is at work; else it waits for its turn.
    working: bool,
}

#[derive(Default)]
struct Work {
    waiting: VecDeque<(Run, Due)>,
    /// By the run's id.
    mine: HashMap<String, Mine>,
    closing: bool,
}

impl Work {
    fn working_on(&self, path: &str) -> bool {
        self.mine.values().any(|m| m.working && m.path == path)
    }
}

pub struct Clock {
    pub kasten: Arc<Kasten>,
    pub ledger: Ledger,
    asker: Box<dyn Asker + Send + Sync>,
    tell: Box<dyn Fn(News) + Send + Sync>,
    work: Mutex<Work>,
    /// Something was added to the work, or ended.
    moved: Condvar,
}

impl Clock {
    pub fn new(
        kasten: Arc<Kasten>,
        ledger: Ledger,
        asker: Box<dyn Asker + Send + Sync>,
        tell: Box<dyn Fn(News) + Send + Sync>,
    ) -> Clock {
        Clock {
            kasten,
            ledger,
            asker,
            tell,
            work: Mutex::default(),
            moved: Condvar::new(),
        }
    }

    fn work(&self) -> MutexGuard<'_, Work> {
        self.work.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn tell(&self, news: News) {
        (self.tell)(news);
    }

    /// Claims what is due now and puts it in the queue. How many there were.
    pub fn look(&self, now: Instant) -> Result<usize, String> {
        if !self.kasten.has_history() || self.work().closing {
            return Ok(0);
        }
        self.ledger
            .follow(&self.kasten)
            .map_err(|e| e.to_string())?;
        let due = claim(&self.kasten, &self.ledger, now).map_err(|e| e.to_string())?;
        let count = due.len();
        let mut problem = None;
        for due in due {
            match begin(&self.kasten, &self.ledger, &due, now) {
                Ok(run) => {
                    let mut work = self.work();
                    work.mine.insert(run.id.clone(), mine(&due, false));
                    work.waiting.push_back((run, due));
                }
                Err(err) => problem = Some(err.to_string()),
            }
        }
        if count > 0 {
            self.moved.notify_all();
            self.tell(News::Changed);
        }
        problem.map_or(Ok(count), Err)
    }

    /// Notes that the runs in the queue are still wanted, so that no other
    /// window takes them for lost.
    fn beat(&self, now: Instant) {
        let mut work = self.work();
        let work = &mut *work;
        work.waiting.retain_mut(|(run, _)| {
            run.seen = now.millis;
            // Refused for one that was closed elsewhere: that stands.
            let still = self.ledger.save_run(run).is_ok()
                || self
                    .ledger
                    .load_run(&run.id)
                    .is_ok_and(|kept| kept.state == RunState::Running);
            if !still {
                work.mine.remove(&run.id);
            }
            still
        });
    }

    /// Takes the next run whose automation is not at work already.
    fn next(&self, work: &mut Work) -> Option<(Run, Due, Arc<AtomicBool>)> {
        let at = work
            .waiting
            .iter()
            .position(|(_, due)| !work.working_on(&due.path))?;
        let (run, due) = work.waiting.remove(at)?;
        let mine = work.mine.get_mut(&run.id)?;
        mine.working = true;
        let cancel = Arc::clone(&mine.cancel);
        Some((run, due, cancel))
    }

    /// Runs the next one in the queue to its end. False when none could.
    #[cfg(test)]
    pub fn run_next(&self) -> bool {
        let next = self.next(&mut self.work());
        let Some((run, due, cancel)) = next else {
            return false;
        };
        self.carry(run, &due, &cancel);
        true
    }

    /// Runs what is in the queue, one at a time, until the app closes.
    fn serve(&self) {
        let mut work = self.work();
        while !work.closing {
            if let Some((run, due, cancel)) = self.next(&mut work) {
                drop(work);
                self.carry(run, &due, &cancel);
                work = self.work();
            } else {
                work = self.moved.wait(work).unwrap_or_else(|p| p.into_inner());
            }
        }
    }

    /// Carries a run to its end, whatever happens in it.
    fn carry(&self, run: Run, due: &Due, cancel: &AtomicBool) {
        let id = run.id.clone();
        let ended = crash::caught(|| {
            carry_on(
                &self.kasten,
                &self.ledger,
                run,
                due,
                self.asker.as_ref(),
                cancel,
            )
            .map_err(|e| e.to_string())
        });
        let state = match ended {
            Ok(run) => self.settled(run).state,
            Err(problem) => {
                self.fail(&id, problem);
                RunState::Failed
            }
        };
        self.work().mine.remove(&id);
        self.moved.notify_all();
        self.tell(match state {
            RunState::Waiting => News::Waiting,
            RunState::Failed => News::Failed,
            _ => News::Changed,
        });
    }

    /// The run as it is once a result that is there already is let go.
    fn settled(&self, run: Run) -> Run {
        if run.state != RunState::Waiting {
            return run;
        }
        let runs = self.ledger.runs(Some(&run.path), usize::MAX);
        // What cannot be compared now waits, and is compared when it is shown.
        match runs.and_then(|runs| twice::settle(&self.kasten, &self.ledger, &runs)) {
            Ok(true) => self.ledger.load_run(&run.id).unwrap_or(run),
            _ => run,
        }
    }

    /// Closes a run that never got to work.
    pub fn give_up(&self, id: &str, problem: String) {
        self.fail(id, problem);
        self.work().mine.remove(id);
        self.moved.notify_all();
        self.tell(News::Failed);
    }

    /// Ends a run that could not end by itself, and throws away what it held.
    fn fail(&self, id: &str, problem: String) {
        let closed = self.ledger.load_run(id).and_then(|mut run| {
            if run.state != RunState::Running {
                return Ok(());
            }
            // Its change set goes by the run's own id.
            if let Ok(set) = self.kasten.load_changes(&run.id) {
                self.kasten.discard_changes(&set)?;
            }
            for proposal in self.kasten.proposals()? {
                if proposal.session == run.session {
                    self.kasten
                        .reject_proposal(&proposal.id, "KastenFlow", Instant::now())?;
                }
            }
            run.changes = None;
            run.state = RunState::Failed;
            run.ended = Some(Instant::now().millis);
            run.problem = Some(problem);
            self.ledger.save_run(&run)
        });
        if let Err(err) = closed {
            eprintln!("A failed automation could not be noted: {err}");
        }
    }

    /// Begins the automation at `path` because the person pressed Run. The
    /// run goes on by `finish`, on a thread of the caller's.
    pub fn press(&self, path: &str, now: Instant) -> Result<(Run, Due), String> {
        if !self.kasten.has_history() {
            return Err(NO_HISTORY.to_owned());
        }
        let file = self.kasten.automation(path).map_err(|e| e.to_string())?;
        let due = Due {
            path: file.path,
            draft: file.draft?,
            why: Why::Button,
            subjects: Vec::new(),
        };
        // Held while it begins, so two presses never start two.
        let mut work = self.work();
        if work.closing {
            return Err("KastenFlow is closing".to_owned());
        }
        if work.mine.values().any(|m| m.path == due.path) {
            return Err("This automation is already running".to_owned());
        }
        let run = begin(&self.kasten, &self.ledger, &due, now).map_err(|e| e.to_string())?;
        work.mine.insert(run.id.clone(), mine(&due, true));
        drop(work);
        self.tell(News::Changed);
        Ok((run, due))
    }

    /// Carries on what `press` began.
    pub fn finish(&self, run: Run, due: &Due) {
        let cancel = self
            .work()
            .mine
            .get(&run.id)
            .map(|m| Arc::clone(&m.cancel))
            .unwrap_or_default();
        self.carry(run, due, &cancel);
    }

    /// Stops a run: at work, it ends by itself in a moment; waiting for its
    /// turn, or left by a window that is gone, it is closed here.
    pub fn halt(&self, id: &str) -> Result<(), String> {
        let mut work = self.work();
        if let Some(mine) = work.mine.get(id)
            && mine.working
        {
            mine.cancel.store(true, Ordering::Relaxed);
            return Ok(());
        }
        work.waiting.retain(|(run, _)| run.id != id);
        work.mine.remove(id);
        drop(work);
        self.ledger
            .settle_run(id, &[RunState::Running], RunState::Stopped)
            .map_err(|e| e.to_string())?;
        self.tell(News::Changed);
        Ok(())
    }

    /// Closes runs an earlier run of the app was in the middle of.
    fn close_lost(&self) {
        // One of our own can look lost right after the computer slept.
        if !self.work().mine.is_empty() {
            return;
        }
        match self.ledger.close_lost(Instant::now()) {
            Ok(lost) if !lost.is_empty() => self.tell(News::Changed),
            Ok(_) => {}
            Err(err) => eprintln!("Automations that were cut short could not be closed: {err}"),
        }
    }

    /// Stops everything as the app closes: what waits is closed at once, what
    /// is at work is told, its programs are ended, and it gets a moment to
    /// throw away what it held.
    pub fn close(&self, end_programs: impl FnOnce()) {
        let mut work = self.work();
        work.closing = true;
        let waiting = std::mem::take(&mut work.waiting);
        for (run, _) in &waiting {
            work.mine.remove(&run.id);
        }
        for mine in work.mine.values() {
            mine.cancel.store(true, Ordering::Relaxed);
        }
        drop(work);
        self.moved.notify_all();
        for (run, _) in waiting {
            self.fail(&run.id, CLOSED.to_owned());
        }
        end_programs();
        let _ = self
            .moved
            .wait_timeout_while(self.work(), LEAVE, |work| !work.mine.is_empty());
    }
}

fn mine(due: &Due, working: bool) -> Mine {
    Mine {
        path: due.path.clone(),
        cancel: Arc::default(),
        working,
    }
}

/// Starts the clock's two threads. They live as long as the app.
pub fn start(clock: &Arc<Clock>) {
    let looking = Arc::clone(clock);
    let serving = Arc::clone(clock);
    let looks = thread("kasten-automations", move || look_on(&looking));
    let runs = thread("kasten-automation-run", move || serving.serve());
    if let Err(err) = looks.and(runs) {
        eprintln!("Automations cannot run: {err}");
    }
}

/// A thread with room for what a run plans.
pub fn thread(name: &str, work: impl FnOnce() + Send + 'static) -> std::io::Result<()> {
    std::thread::Builder::new()
        .name(name.into())
        .stack_size(crate::STACK_BYTES)
        .spawn(work)
        .map(|_| ())
}

fn look_on(clock: &Clock) {
    clock.close_lost();
    let mut lost = std::time::Instant::now();
    let mut said = None;
    while !clock.work().closing {
        let round = std::time::Instant::now();
        // Read before the look, so a change made during it ends the sleep.
        let mark = clock.kasten.work_mark();
        let now = Instant::now();
        clock.beat(now);
        // A slip in one look must not end the clock; the same one is told once.
        let problem = crash::caught(|| clock.look(now)).err();
        if problem != said {
            if let Some(problem) = &problem {
                eprintln!("Automations could not be looked at: {problem}");
            }
            said = problem;
        }
        if lost.elapsed() >= LOST {
            lost = std::time::Instant::now();
            clock.close_lost();
        }
        clock.kasten.wait_for_work(mark, LOOK);
        std::thread::sleep(PACE.saturating_sub(round.elapsed()));
    }
}
