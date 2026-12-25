//! What this computer keeps of automations, outside the vault: which are on,
//! what has started them already, and a file for each run. A vault from
//! elsewhere brings none of it, so nothing in it starts by itself.
//!
//! Every change is made under a lock of the folder on what is on disk that
//! moment, so two windows or two programs never start the same thing twice.

use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};

use super::file::AutomationFile;
use super::state::{Entry, State, Writing, fingerprint};
use super::{Run, RunState};
use crate::atomic::{read_if_there, write_atomic};
use crate::{Error, Instant, Kasten, Result};

/// A run that has not been heard of for so long is over.
const LOST_AFTER: u64 = 2 * 60 * 1000;
/// Runs looked through for lost ones: an older one is long settled.
const RECENT: usize = 200;
/// Runs kept of each automation, besides the ones that still wait.
const KEPT_RUNS: usize = 100;
/// Files an automation that is on may have become by following renamed tags.
const MOST_FOLLOWED: usize = 20;
/// Paths of what automations wrote kept until they are found in the vault.
const MOST_WROTE: usize = 1_000;

#[derive(Debug, Clone)]
pub struct Ledger {
    dir: PathBuf,
}

/// Whether an automation is on.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Switch {
    /// It runs, as its file is now.
    pub on: bool,
    /// It was turned on and its file has changed since, so it does not run.
    pub changed: bool,
    /// When it was turned on, in milliseconds since the Unix epoch.
    pub since: Option<u64>,
}

impl Ledger {
    /// The ledger in the folder `dir`, which is made with the first change.
    pub fn open(dir: &Path) -> Ledger {
        Ledger {
            dir: dir.to_owned(),
        }
    }

    /// Turns an automation on or off. Turning on takes the hash of the file
    /// the person looked at, and is refused when that is not the file now.
    pub fn switch(
        &self,
        kasten: &Kasten,
        path: &str,
        hash: &str,
        on: bool,
        now: Instant,
    ) -> Result<()> {
        if !on {
            // Whatever became of the file, off is off.
            return self.change(|state| {
                if let Some(entry) = state.automations.get_mut(path) {
                    entry.on = false;
                }
                Ok(())
            });
        }
        self.change(|state| {
            let file = kasten.automation(path)?;
            if file.hash != hash {
                return Err(Error::Invalid(
                    "This automation changed since you looked at it. Look at it again, then turn it on"
                        .to_owned(),
                ));
            }
            let draft = file.draft.map_err(Error::Invalid)?;
            let old = state.automations.get(path);
            if old.is_some_and(|entry| entry.on && entry.is_for(hash)) {
                return Ok(());
            }
            // The day's count goes on: off and on again is no way round it.
            let (day, runs) = old.map_or_else(Default::default, |e| (e.day.clone(), e.runs));
            let entry = Entry {
                on: true,
                hash: hash.to_owned(),
                followed: Vec::new(),
                on_since: now.millis,
                last_slot: None,
                last_day: None,
                seen: super::due::there_now(kasten, &draft.when)?,
                runs: if day == now.day() { runs } else { 0 },
                day: now.day(),
            };
            state.automations.insert(path.to_owned(), entry);
            Ok(())
        })
    }

    /// Whether the automation in this file is on. A ledger that cannot be
    /// read has nothing on.
    pub fn state_of(&self, file: &AutomationFile) -> Switch {
        let state = self.look();
        let Some(entry) = state.automations.get(&file.path).filter(|entry| entry.on) else {
            return Switch::default();
        };
        let same = entry.is_for(&file.hash);
        Switch {
            on: same,
            changed: !same,
            since: Some(entry.on_since),
        }
    }

    /// When it starts by itself next; none when it is off or no clock starts
    /// it.
    pub fn next(&self, file: &AutomationFile, now: Instant) -> Option<Instant> {
        let state = self.look();
        let entry = state.automations.get(&file.path)?;
        let draft = file.draft.as_ref().ok()?;
        if !entry.on || !entry.is_for(&file.hash) {
            return None;
        }
        // A clock that was set back does not make what ran run again.
        let from = entry.last_slot.unwrap_or(0).max(entry.on_since);
        let after = Instant {
            millis: now.millis.max(from),
        };
        super::schedule::next_after(&draft.when, after)
    }

    /// Keeps on what was on when KastenFlow itself wrote a tag's new name in
    /// its file. Notes that have the new tag already do not start it.
    pub fn follow(&self, kasten: &Kasten) -> Result<()> {
        let followed = kasten.take_followed();
        if followed.is_empty() {
            return Ok(());
        }
        self.change(|state| {
            for one in &followed {
                let Some(entry) = state.automations.get_mut(&one.path) else {
                    continue;
                };
                if !entry.on || !entry.is_for(&one.before) {
                    continue;
                }
                entry.seen.extend(super::due::there_now(kasten, &one.when)?);
                if !entry.is_for(&one.after) {
                    entry.followed.push(one.after.clone());
                    let over = entry.followed.len().saturating_sub(MOST_FOLLOWED);
                    entry.followed.drain(..over);
                }
            }
            Ok(())
        })
    }

    /// Notes that the run of `session` is about to write. Refused when that
    /// cannot be noted, and then nothing is to be written.
    pub fn will_write(&self, session: &str, now: Instant) -> Result<()> {
        if !self.look().any_on() {
            return Ok(());
        }
        self.change(|state| {
            state.writing.push(Writing {
                session: session.to_owned(),
                at: now.millis,
            });
            Ok(())
        })
    }

    /// Notes what the run of `session` wrote, so that it starts none; nothing
    /// when it came to no write.
    pub fn wrote(&self, session: &str, paths: &[String]) -> Result<()> {
        let kept = self.look();
        if !kept.any_on() && kept.writing.is_empty() {
            return Ok(());
        }
        self.change(|state| {
            state.writing.retain(|one| one.session != session);
            for path in paths.iter().filter(|path| crate::note_name::is_note(path)) {
                if !state.wrote.contains(path) {
                    state.wrote.push(path.clone());
                }
            }
            let over = state.wrote.len().saturating_sub(MOST_WROTE);
            state.wrote.drain(..over);
            Ok(())
        })
    }

    /// Keeps a run as it is now. One that was settled meanwhile (closed as
    /// lost, stopped, thrown away) stays settled: this is then refused.
    pub fn save_run(&self, run: &Run) -> Result<()> {
        self.locked(|| {
            if let Some(kept) = self.read_run(&run.id)?
                && kept.state != RunState::Running
                && kept.state != run.state
            {
                return Err(Error::Invalid(over(&kept)));
            }
            self.put_run(run)
        })
    }

    /// Lets go of the oldest runs of an automation. One that still waits for
    /// the person, or is at work, is never among them.
    pub(super) fn thin_out(&self, path: &str) -> Result<()> {
        self.locked(|| {
            let over = self
                .runs(Some(path), usize::MAX)?
                .into_iter()
                .filter(|run| !matches!(run.state, RunState::Waiting | RunState::Running))
                .skip(KEPT_RUNS);
            for run in over {
                fs::remove_file(self.run_file(&run.id)?)?;
            }
            Ok(())
        })
    }

    pub fn load_run(&self, id: &str) -> Result<Run> {
        self.read_run(id)?
            .ok_or_else(|| Error::NotFound(format!("run {id}")))
    }

    /// The newest runs, of one automation or of all, newest first. A file
    /// that does not read is passed over.
    pub fn runs(&self, path: Option<&str>, limit: usize) -> Result<Vec<Run>> {
        Ok(self
            .run_ids()?
            .iter()
            .filter_map(|id| self.read_run(id).ok().flatten())
            .filter(|run| path.is_none_or(|path| run.path == path))
            .take(limit)
            .collect())
    }

    /// Takes a run from one of `from` to `to`, once: whoever comes second
    /// finds it no longer there and is refused.
    pub fn settle_run(&self, id: &str, from: &[RunState], to: RunState) -> Result<Run> {
        self.locked(|| {
            let mut run = self.load_run(id)?;
            if !from.contains(&run.state) {
                return Err(Error::Invalid(over(&run)));
            }
            run.state = to;
            if !matches!(to, RunState::Running) && run.ended.is_none() {
                run.ended = Some(Instant::now().millis);
            }
            self.put_run(&run)?;
            Ok(run)
        })
    }

    /// Closes the runs that were cut short: those that still say they run and
    /// have given no sign of life for two minutes. They do not start again.
    pub fn close_lost(&self, now: Instant) -> Result<Vec<Run>> {
        let lost = |run: &Run| {
            run.state == RunState::Running && now.millis.saturating_sub(run.seen) > LOST_AFTER
        };
        if !self.runs(None, RECENT)?.iter().any(lost) {
            return Ok(Vec::new());
        }
        self.locked(|| {
            let mut closed = Vec::new();
            for mut run in self.runs(None, RECENT)?.into_iter().filter(lost) {
                run.state = RunState::Failed;
                run.ended = Some(run.seen.max(run.started));
                run.problem = Some("KastenFlow was closed while it ran".to_owned());
                self.put_run(&run)?;
                closed.push(run);
            }
            Ok(closed)
        })
    }

    fn runs_dir(&self) -> PathBuf {
        self.dir.join("runs")
    }

    /// The file of a run. An id comes from a window or a program, so it has
    /// to be one.
    fn run_file(&self, id: &str) -> Result<PathBuf> {
        if id.len() != 26 || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err(Error::Invalid(format!("Not a run: {id}")));
        }
        Ok(self.runs_dir().join(format!("{id}.json")))
    }

    fn read_run(&self, id: &str) -> Result<Option<Run>> {
        let Some(bytes) = read_if_there(&self.run_file(id)?)? else {
            return Ok(None);
        };
        serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|_| Error::Invalid(format!("What was kept of run {id} cannot be read")))
    }

    /// With the lock held.
    fn put_run(&self, run: &Run) -> Result<()> {
        let text = serde_json::to_vec_pretty(run).map_err(std::io::Error::from)?;
        Ok(write_atomic(&self.run_file(&run.id)?, &text)?)
    }

    /// The ids of all runs, newest first: an id sorts by its time.
    fn run_ids(&self) -> Result<Vec<String>> {
        let entries = match fs::read_dir(self.runs_dir()) {
            Ok(entries) => entries,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(err) => return Err(err.into()),
        };
        let mut ids: Vec<String> = entries
            .flatten()
            .filter_map(|entry| {
                let name = entry.file_name().into_string().ok()?;
                name.strip_suffix(".json").map(str::to_owned)
            })
            .collect();
        ids.sort_unstable_by(|a, b| b.cmp(a));
        Ok(ids)
    }

    fn state_file(&self) -> PathBuf {
        self.dir.join("state.json")
    }

    /// The state as it is, without waiting for anyone; one that cannot be
    /// read is as an empty one, with nothing on.
    pub(super) fn look(&self) -> State {
        read_if_there(&self.state_file())
            .ok()
            .flatten()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    /// Changes the state as it is on disk, with nobody else at it. An error
    /// writes nothing. A damaged state is kept beside the new one, and
    /// everything in it is off: what it said cannot be known.
    pub(super) fn change<T>(&self, change: impl FnOnce(&mut State) -> Result<T>) -> Result<T> {
        self.locked(|| {
            let file = self.state_file();
            let bytes = read_if_there(&file)?;
            let read = bytes.as_deref().map(serde_json::from_slice::<State>);
            let damaged = matches!(read, Some(Err(_)));
            let mut state = read.and_then(std::result::Result::ok).unwrap_or_default();
            let before = fingerprint(&state)?;
            let value = change(&mut state)?;
            let after = fingerprint(&state)?;
            if damaged && let Some(bytes) = &bytes {
                crate::keep_aside(&file, bytes)?;
            }
            if damaged || after != before {
                write_atomic(&file, &after)?;
            }
            Ok(value)
        })
    }

    /// Runs `op` while no other window, thread or program changes the folder.
    /// Never one inside another: the second would wait for the first.
    fn locked<T>(&self, op: impl FnOnce() -> Result<T>) -> Result<T> {
        fs::create_dir_all(&self.dir)?;
        let file = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(self.dir.join("ledger.lock"))?;
        let mut lock = fd_lock::RwLock::new(file);
        let _held = lock.write()?;
        op()
    }
}

fn over(run: &Run) -> String {
    let what = match run.state {
        RunState::Running => "is still going",
        RunState::Waiting => "waits for you",
        RunState::Applied => "has been written already",
        RunState::Discarded => "was thrown away",
        RunState::Nothing => "had nothing to change",
        RunState::Failed => "failed",
        RunState::Stopped => "was stopped",
    };
    format!("This run {what}")
}
