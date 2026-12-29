//! Commits that are not one op: human typing after a quiet spell and changes
//! made outside Kasten, and the clock that runs them and the pushes.

use serde::Serialize;

use super::Kasten;
use crate::error::Result;
use crate::history::{Actor, History};

/// How long a file that could not be read waits for its next try.
const RETRY_LEFT_OUT: u64 = 10 * 60 * 1000;

/// What a tick did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tick {
    /// The commit for batched human edits, if one was made.
    pub edits: Option<String>,
    /// The commit for outside changes, if one was made.
    pub external: Option<String>,
    /// An agent deleted the history, and it was brought back.
    pub history_back: bool,
    pub pushed: bool,
}

fn listing(items: &[String], max: usize) -> String {
    match items.len() {
        n if n <= max => items.join(", "),
        n => format!("{} and {} more", items[..max].join(", "), n - max),
    }
}

impl Kasten {
    /// Commits the batched human edits now, as `edit: <titles>`.
    pub fn commit_edits(&self) -> Result<Option<String>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        if self.state().edits.is_empty() {
            return Ok(None);
        }
        crate::veil::scope::lifted(|| self.lock.hold(|| self.commit_edits_held(history)))
    }

    /// `commit_edits` with the write lock held. The paths are read under
    /// it, so a save that lands meanwhile is either in this commit or
    /// still waiting with its clock running.
    pub(super) fn commit_edits_held(&self, history: &History) -> Result<Option<String>> {
        let paths: Vec<String> = self.state().edits.keys().cloned().collect();
        if paths.is_empty() {
            return Ok(None);
        }
        let mut titles: Vec<String> = paths
            .iter()
            .filter_map(|p| crate::board::file_title(&self.vault, p))
            .collect();
        // What the person arranged for themselves is no page, and has no path to show.
        let arranged = paths.iter().all(|p| p == crate::desk::DESK_PATH);
        // A diagram and its picture have one title.
        titles.dedup();
        let message = format!(
            "edit: {}",
            if arranged {
                "favourites, pins and tab sets".to_owned()
            } else if titles.is_empty() {
                listing(&paths, 3)
            } else {
                listing(&titles, 3)
            }
        );
        let id = history.commit(&paths, &message, &Actor::Human, "edit")?;
        let mut state = self.state();
        for path in &paths {
            state.edits.remove(path);
        }
        if state.edits.is_empty() {
            state.last_edit = None;
            state.edits_since = None;
        }
        if id.is_some() {
            state.last_commit = Some(crate::time::Instant::now().millis);
        }
        drop(state);
        self.keep_pending();
        // The backup worker counts its push delay from this commit.
        self.wake_workers();
        Ok(id)
    }

    /// Stops tracking Kasten's cache in a repository where an earlier
    /// version committed it; the files stay on disk.
    pub fn untrack_local_files(&self) -> Result<Option<String>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        self.lock.hold(|| history.untrack_local())
    }

    /// The watcher saw these files change; they are indexed now and
    /// committed after a quiet spell. The engine's own writes come back this
    /// way too, and are let go (engine/echoes.rs).
    pub fn outside_changes(&self, paths: &[String], now: u64) {
        // A program ended in the middle of its change writes no more: the
        // files it left are put back now, not kept as somebody's edit.
        let _ = self.lock.mend_if_free();
        let paths = &self.news_among(paths)[..];
        if paths.is_empty() {
            return;
        }
        let _ = self.index().refresh(&self.vault, paths);
        if let Some(revision) = self.follow_put_back() {
            self.announce(revision);
        }
        {
            let mut state = self.state();
            state.outside = Some(now);
            state.outside_since.get_or_insert(now);
        }
        // The quiet spell before its commit starts now.
        self.wake_workers();
        self.revised(paths);
    }

    /// Commits whatever changed outside Kasten, as `external: <paths>`.
    /// Human edits waiting for their own commit are left for it.
    pub fn commit_external(&self) -> Result<Option<String>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        let id = self.lock.hold(|| self.commit_external_held(history))?;
        self.put_back_after(history)?;
        Ok(id)
    }

    /// `commit_external` with the write lock held.
    pub(super) fn commit_external_held(&self, history: &History) -> Result<Option<String>> {
        // A Get latest stopped part way owns the folder until it is
        // finished: its files are not outside changes.
        if self.unfinished_get_latest() {
            return Ok(None);
        }
        let _ = self.follow_put_back();
        self.history_from_shelter()?;
        history.guard_mend()?;
        let waiting: Vec<String> = self.state().edits.keys().cloned().collect();
        // A file too big for GitHub that the list already names (at the size
        // it has now) has nothing to commit: it stays in `dirty`, which tells
        // a batch that History does not hold it, but this pass need not read
        // it again.
        let left_out = crate::backup::skip::read_list(self.vault.root());
        let paths: Vec<String> = history
            .dirty_and_remember()?
            .into_iter()
            .filter(|p| !waiting.contains(p))
            .filter(|p| !crate::backup::skip::already_left_out(self.vault.root(), &left_out, p))
            .collect();
        if paths.is_empty() {
            return Ok(None);
        }
        self.forget_echoes(Some(&paths));
        self.index().refresh(&self.vault, &paths)?;
        // While an agent works in the vault's terminal, the change is signed as its own.
        let by = self.who_outside();
        let id = history.commit_told(
            &paths,
            &|went| format!("{}: {}", by.op, listing(went, 5)),
            &by.actor,
            by.op,
            &by.trailers,
        )?;
        if id.is_some() {
            self.state().last_commit = Some(crate::time::Instant::now().millis);
            self.wake_workers();
        }
        Ok(id)
    }

    /// Before a person's change: what another program wrote goes into history
    /// as an entry of its own. The entry of the change would hold it
    /// otherwise, and undoing the change would take a page away that somebody
    /// else had just put there. Looked for only when something was seen, or
    /// when nobody watches. It never stands in the way of the change.
    pub(super) fn outside_goes_first(&self, history: &History) {
        let (seen, unwatched) = {
            let state = self.state();
            (state.outside, state.unwatched)
        };
        if seen.is_none() && !unwatched || self.unfinished_get_latest() {
            return;
        }
        if self.commit_external_held(history).is_ok() {
            let mut state = self.state();
            if state.outside == seen {
                state.outside = None;
                state.outside_since = None;
            }
        }
    }

    /// Runs the schedule: batched edits and outside changes are committed
    /// after `QUIET_MS` without changes, and the remote gets a push when due.
    pub fn tick(&self, now: u64) -> Result<Tick> {
        let mut tick = self.commit_tick(now)?;
        tick.pushed = self.push_if_due(now).is_some_and(|pushed| pushed.is_ok());
        Ok(tick)
    }

    /// The clock's commits alone, never a push: the app runs pushes on a
    /// thread of their own, since one can wait on the network for minutes
    /// and commits must not wait with it.
    pub fn commit_tick(&self, now: u64) -> Result<Tick> {
        let mut tick = Tick::default();
        if let Some(history) = self.history.get() {
            tick.history_back = self.guard_tick(history, now)?;
        }
        let (edits_due, outside_due, outside_seen) = {
            let state = self.state();
            (
                state.edits_due_at().is_some_and(|due| now >= due),
                state.outside_due_at().is_some_and(|due| now >= due),
                state.outside,
            )
        };
        if edits_due {
            tick.edits = self.commit_edits()?;
        }
        // While a Get latest waits to be finished, the files it wrote are
        // its own, not outside edits.
        if outside_due && !self.unfinished_get_latest() {
            tick.external = self.commit_external()?;
            // Only when no outside change was seen while it was being committed: that one's own quiet spell is
            // still running, and clearing it would leave the file it changed uncommitted until something else did.
            let mut state = self.state();
            if state.outside == outside_seen {
                state.outside = None;
                state.outside_since = None;
            } else {
                state.outside_since = state.outside;
            }
        }
        // A file that could not be read may be by now: another program has
        // closed it, or a drive is back.
        else if self.retry_left_out(now) {
            tick.external = self.commit_external()?;
        }
        // Between edits, keep the search index quick. A failed tidy only
        // leaves it a little slower, so it does not fail the tick.
        if self.state().edits.is_empty() {
            let _ = self.index().tidy();
        }
        Ok(tick)
    }

    /// Whether it is time to try again the files no entry could take in.
    fn retry_left_out(&self, now: u64) -> bool {
        let Some(history) = self.history.get() else {
            return false;
        };
        if history.left_out().is_empty() || self.unfinished_get_latest() {
            return false;
        }
        let mut state = self.state();
        let due = state
            .left_out_tried
            .is_none_or(|t| now >= t.saturating_add(RETRY_LEFT_OUT));
        if due {
            state.left_out_tried = Some(now);
        }
        due
    }

    /// Whether nothing has changed for `idle` ms: no typing waiting for its
    /// commit, and no typing or outside change that recent.
    pub(super) fn quiet_for(&self, now: u64, idle: u64) -> bool {
        let state = self.state();
        state.edits.is_empty()
            && state.typed.is_none_or(|t| now >= t + idle)
            && state.outside.is_none_or(|t| now >= t + idle)
    }
}
