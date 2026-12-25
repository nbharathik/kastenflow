//! One run, from its claim to its change set. What it would write waits in
//! the set until the person applies it; a run that fails, meets a limit or
//! is stopped leaves neither a set nor a proposal behind. No lock is held
//! while an agent works.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::time::Duration;

use super::decide::decline;
pub use super::decide::{apply, discard};
use super::due::Due;
use super::ledger::Ledger;
use super::prompt::{prompt_of, told_of};
use super::steps::{Planned, notes_of, ops};
use super::{Answer, Asker, Job, Limits, Run, RunState};
use crate::agent::{AgentOp, Session};
use crate::error::{Error, Result};
use crate::note::NoteMeta;
use crate::time::Instant;
use crate::{Kasten, Outcome, ulid_at};

/// How often a run that waits for an agent says it is still there.
const SIGN_OF_LIFE: Duration = Duration::from_secs(15);
/// Commits looked through for one an agent made past its change set.
const LOOK_BACK: usize = 200;
/// What a run says that had only hidden notes to ask about.
const HIDDEN: &str = "The notes it was about are hidden from AI, so no AI was asked.";

pub use super::trial::{TrialPlan, try_out};

/// The run's session: its own, named after the automation.
fn session_of(run: &Run) -> Session {
    let named = Session::named(
        &format!("automation: {}", run.title),
        Instant {
            millis: run.started,
        },
    );
    Session {
        id: run.session.clone(),
        ..named
    }
}

fn head(kasten: &Kasten) -> Option<String> {
    let newest = kasten.log(None, 1).ok()?;
    newest.into_iter().next().map(|commit| commit.id)
}

/// Notes the run in the history as running.
pub fn begin(kasten: &Kasten, ledger: &Ledger, due: &Due, now: Instant) -> Result<Run> {
    let before = head(kasten);
    let run = Run {
        id: ulid_at(now.millis),
        path: due.path.clone(),
        title: due.draft.title.clone(),
        why: due.why,
        state: RunState::Running,
        started: now.millis,
        ended: None,
        seen: now.millis,
        subjects: due.subjects.clone(),
        engine: due.draft.asks().map(|(engine, ..)| engine),
        session: ulid_at(now.millis),
        changes: None,
        proposals: Vec::new(),
        read: Vec::new(),
        wrote: Vec::new(),
        did: Vec::new(),
        said: String::new(),
        turns: 0,
        tokens: 0,
        dollars: None,
        problem: None,
        after: before.clone(),
        before,
    };
    ledger.save_run(&run)?;
    // A history that is too long is no reason not to run.
    let _ = ledger.thin_out(&run.path);
    Ok(run)
}

pub fn perform(
    kasten: &Kasten,
    ledger: &Ledger,
    due: &Due,
    asker: &dyn Asker,
    cancel: &AtomicBool,
) -> Result<Run> {
    let run = begin(kasten, ledger, due, Instant::now())?;
    carry_on(kasten, ledger, run, due, asker, cancel)
}

/// Does what `begin` noted. A run that fails is a run too: it is given back
/// with its problem, and an error here means the history could not be kept.
pub fn carry_on(
    kasten: &Kasten,
    ledger: &Ledger,
    mut run: Run,
    due: &Due,
    asker: &dyn Asker,
    cancel: &AtomicBool,
) -> Result<Run> {
    let work = Work {
        kasten,
        ledger,
        due,
        asker,
        cancel,
        session: session_of(&run),
        now: Instant {
            millis: run.started,
        },
    };
    let mut state = match work.steps(&mut run) {
        Ok(state) => state,
        Err(_) if cancel.load(Ordering::SeqCst) => RunState::Stopped,
        Err(err) => {
            run.problem = Some(err.to_string());
            RunState::Failed
        }
    };
    if state == RunState::Stopped {
        run.problem = Some("It was stopped".to_owned());
    }
    if matches!(state, RunState::Failed | RunState::Stopped) {
        work.leave_nothing(&mut run);
    } else if run.changes.is_some() || !run.proposals.is_empty() {
        state = RunState::Waiting;
    }
    let ended = Instant::now().millis.max(run.started);
    run.ended = Some(ended);
    run.seen = ended;
    if state == RunState::Applied {
        // It is written, whatever else became of the run meanwhile.
        run.state = state;
        ledger.save_run(&run)?;
        return Ok(run);
    }
    // Settled elsewhere meanwhile (stopped, or taken for lost after a long
    // sleep): that stands, and nothing of this run is left.
    let there = ledger.load_run(&run.id)?;
    if there.state != RunState::Running {
        work.leave_nothing(&mut run);
        return Ok(there);
    }
    ledger.save_run(&run)?;
    match ledger.settle_run(&run.id, &[RunState::Running], state) {
        Ok(settled) => Ok(settled),
        Err(err) => {
            work.leave_nothing(&mut run);
            Err(err)
        }
    }
}

struct Work<'a> {
    kasten: &'a Kasten,
    ledger: &'a Ledger,
    due: &'a Due,
    asker: &'a dyn Asker,
    cancel: &'a AtomicBool,
    session: Session,
    now: Instant,
}

impl Work<'_> {
    fn go_on(&self) -> Result<()> {
        if self.cancel.load(Ordering::SeqCst) {
            return Err(Error::Invalid("It was stopped".to_owned()));
        }
        Ok(())
    }

    fn steps(&self, run: &mut Run) -> Result<RunState> {
        self.go_on()?;
        let draft = &self.due.draft;
        let subjects = notes_of(self.kasten, &self.due.subjects)?;
        if subjects.is_empty() && !self.due.subjects.is_empty() {
            run.did = vec!["The notes that started it are gone".to_owned()];
            return Ok(RunState::Nothing);
        }
        run.read = subjects.iter().map(|note| note.path.clone()).collect();
        let planned = ops(self.kasten, draft, &self.due.subjects, self.now)?;
        run.did.clone_from(&planned.words);
        self.go_on()?;
        // What a model had a part in is always looked at first, whatever the
        // file says.
        if draft.without_review && draft.asks().is_none() {
            return self.write_at_once(run, &planned);
        }

        let mut set = self.kasten.open_changes(&run.id, &self.session, self.now)?;
        // What cannot be shown among the changes waits in Review, and is put
        // there last: an agent that fails leaves none of it.
        let mut held = Vec::new();
        for op in planned.ops {
            self.go_on()?;
            if self
                .kasten
                .stage_in_memory(&mut set, &op, self.now)?
                .is_some()
            {
                held.push(op);
            }
        }
        if !set.is_empty() {
            self.kasten.save_changes(&set)?;
        }
        if draft.asks().is_some() {
            self.ask(run, &subjects)?;
            set = self.kasten.open_changes(&run.id, &self.session, self.now)?;
        }
        self.go_on()?;
        for op in &held {
            self.hold(run, op)?;
        }
        if set.is_empty() {
            self.kasten.discard_changes(&set)?;
        } else {
            run.changes = Some(set.id);
        }
        Ok(RunState::Nothing)
    }

    /// Every step as one commit, by the person's leave in the file.
    fn write_at_once(&self, run: &mut Run, planned: &Planned) -> Result<RunState> {
        if planned.ops.is_empty() {
            return Ok(RunState::Nothing);
        }
        let label = format!("automation: {}", self.due.draft.title);
        self.ledger.will_write(&self.session.id, Instant::now())?;
        let written = self
            .kasten
            .run_steps(&self.session, &planned.ops, &label, self.now);
        let paths = written.as_ref().map_or(&[][..], |(paths, _)| paths);
        // It is written: a history that cannot be kept takes nothing back.
        let _ = self.ledger.wrote(&self.session.id, paths);
        let (paths, commit) = written?;
        if commit.is_none() {
            return Ok(RunState::Nothing);
        }
        run.after = commit;
        run.wrote = paths;
        Ok(RunState::Applied)
    }

    fn hold(&self, run: &mut Run, op: &AgentOp) -> Result<()> {
        // A set of its own, never kept: the op is known to make a proposal.
        let mut aside = self.kasten.begin_changes(&self.session, self.now);
        let outcome = self.kasten.stage(&mut aside, &self.session, op, self.now)?;
        if let Outcome::PendingReview { proposal, .. } = outcome {
            run.proposals.push(proposal);
        }
        Ok(())
    }

    /// Asks the agent. What it changed is in the set by the run's id; an
    /// error means that all of it is to go.
    fn ask(&self, run: &mut Run, subjects: &[NoteMeta]) -> Result<()> {
        let draft = &self.due.draft;
        let Some((engine, provider, model)) = draft.asks() else {
            return Ok(());
        };
        let Some(subjects) = told_of(self.kasten, subjects) else {
            run.said = HIDDEN.to_owned();
            return Ok(());
        };
        let before = head(self.kasten);
        let prompt = prompt_of(draft, &subjects, &self.now.day());
        let job = Job {
            kasten: self.kasten,
            session: &self.session,
            changes: &run.id,
            engine,
            provider,
            model,
            prompt: &prompt,
            limits: draft.limits,
            cancel: self.cancel,
        };
        let answer = self.while_alive(&run.id, || self.asker.ask(&job));
        run.said.clone_from(&answer.said);
        run.turns = answer.turns;
        run.tokens = answer.tokens;
        run.dollars = answer.dollars;
        for path in &answer.read {
            if !run.read.contains(path) {
                run.read.push(path.clone());
            }
        }
        // Told or not, what this session proposed is this run's.
        run.proposals = self
            .kasten
            .proposals()?
            .into_iter()
            .filter(|p| p.session == self.session.id || answer.proposals.contains(&p.id))
            .map(|p| p.id)
            .collect();
        let wrote_itself = self.take_back(before.as_deref())?;
        self.go_on()?;
        if wrote_itself {
            return Err(Error::Invalid(
                "The agent wrote to the vault past its changes. What it wrote was taken back"
                    .to_owned(),
            ));
        }
        match answer
            .problem
            .clone()
            .or_else(|| over(&draft.limits, &answer))
        {
            Some(problem) => Err(Error::Invalid(problem)),
            None => Ok(()),
        }
    }

    /// Runs `work` while a small thread says in the history that the run is
    /// still there. A run settled elsewhere meanwhile is told to stop.
    fn while_alive<T>(&self, id: &str, work: impl FnOnce() -> T) -> T {
        let (done, wait) = channel::<()>();
        let (ledger, cancel) = (self.ledger, self.cancel);
        std::thread::scope(|scope| {
            scope.spawn(move || {
                loop {
                    // A history that cannot be read now may be the next time.
                    if let Ok(mut run) = ledger.load_run(id) {
                        if run.state != RunState::Running {
                            cancel.store(true, Ordering::SeqCst);
                            return;
                        }
                        run.seen = Instant::now().millis;
                        let _ = ledger.save_run(&run);
                    }
                    if wait.recv_timeout(SIGN_OF_LIFE) != Err(RecvTimeoutError::Timeout) {
                        return;
                    }
                }
            });
            // Dropped with the work's end, also when it panics.
            let _done = done;
            work()
        })
    }

    /// Takes back what the session committed since `before`: an asker is
    /// handed the vault, so nothing but this keeps it to its change set.
    fn take_back(&self, before: Option<&str>) -> Result<bool> {
        let wrote = self
            .kasten
            .log(None, LOOK_BACK)?
            .iter()
            .take_while(|commit| Some(commit.id.as_str()) != before)
            .any(|commit| {
                commit.agent
                    && commit.session.as_deref() == Some(&self.session.id)
                    && commit.op.as_deref() != Some("propose")
            });
        if wrote {
            self.kasten.undo_session(&self.session.id, self.now)?;
        }
        Ok(wrote)
    }

    /// Throws away the set and declines the proposals of a run that came to
    /// nothing. What cannot be declined now stays named in the run.
    fn leave_nothing(&self, run: &mut Run) {
        run.changes = None;
        if let Ok(set) = self.kasten.open_changes(&run.id, &self.session, self.now) {
            // The set is only in the cache, and no run names it any more.
            let _ = self.kasten.discard_changes(&set);
        }
        // Also what was proposed after the run last looked.
        if let Ok(all) = self.kasten.proposals() {
            for proposal in all {
                if proposal.session == self.session.id && !run.proposals.contains(&proposal.id) {
                    run.proposals.push(proposal.id);
                }
            }
        }
        decline(self.kasten, &mut run.proposals);
    }
}

/// The limit an answer went past, though its engine did not say so.
fn over(limits: &Limits, answer: &Answer) -> Option<String> {
    if answer.turns > limits.turns {
        return Some(format!("It met its limit of {} requests", limits.turns));
    }
    if answer.tokens > limits.tokens {
        return Some(format!("It met its limit of {} tokens", limits.tokens));
    }
    if answer.dollars.is_some_and(|d| d > limits.dollars) {
        return Some(format!("It met its limit of ${:.2}", limits.dollars));
    }
    None
}
