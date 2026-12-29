//! What the engine remembers between ops: edits waiting for a commit, recent
//! note versions for three-way merges, the backup record and the soft-limit
//! tallies. It lives in memory only.

use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};
use std::sync::MutexGuard;

use super::{BackupRecord, Kasten};
use crate::agent::Tally;

/// Recent note versions kept for three-way merges.
const BASES: usize = 64;

#[derive(Debug, Default)]
pub(super) struct State {
    /// Human edits not committed yet: path, and when it last changed.
    pub(super) edits: BTreeMap<String, u64>,
    pub(super) last_edit: Option<u64>,
    /// When the first of those edits was made.
    pub(super) edits_since: Option<u64>,
    /// When the person last typed, kept after the commit: backup files
    /// wait until the vault has been quiet a while.
    pub(super) typed: Option<u64>,
    /// When the watcher last saw a change made outside Kasten.
    pub(super) outside: Option<u64>,
    /// When the first of the outside changes that wait was seen.
    pub(super) outside_since: Option<u64>,
    /// The agents' sessions this program started and that still run (engine/guard).
    pub(super) guards: Vec<crate::guard::GuardSession>,
    /// Where the history is held while an agent works.
    pub(super) shelter: Option<super::guard::Shelter>,
    /// Recent versions by hash, so a save can merge with edits made meanwhile.
    pub(super) bases: VecDeque<(String, String)>,
    pub(super) last_commit: Option<u64>,
    pub(super) backup: BackupRecord,
    /// What the backup status counted for the newest commit and the commit
    /// last sent, and when the size of the history was last walked (engine/backup_extra.rs).
    pub(super) backup_extras: Option<(
        super::backup_extra::ExtrasKey,
        crate::backup::BackupExtras,
        u64,
    )>,
    /// Highlights taken out of PDFs lately, by PDF: putting one back gives it
    /// its place and every key it had (engine/source_marks.rs).
    pub(super) removed_highlights: VecDeque<(String, crate::sources::Removed)>,
    /// The remote the person confirmed on this computer, the only one
    /// scheduled pushes go to.
    pub(super) confirmed_remote: Option<String>,
    /// When a push was last asked for soon, as when a page is left.
    pub(super) push_soon: Option<u64>,
    /// Nothing goes to that remote yet: the app looks first at who can see it.
    pub(super) remote_on_hold: bool,
    /// The token for the remote's server, from the app's keychain; held
    /// in memory only.
    pub(super) git_token: Option<crate::history::GitToken>,
    /// What each agent session changed lately, for the soft limits.
    pub(super) tallies: HashMap<String, Tally>,
    /// The agent's op that is being made, until it is committed (engine/last_look.rs).
    pub(super) looked_at: Option<super::last_look::Looked>,
    /// Why the op just taken back waits for the person instead.
    pub(super) held_back: Option<String>,
    /// The session whose op is being committed in autonomous mode, and whether
    /// the op would have waited for review (engine/agent_policy.rs).
    pub(super) autonomous: Option<(String, bool)>,
    /// A session held to the mode of a project besides the ones its ops touch
    /// (a smart page's own project), by session id (engine/agent_policy.rs).
    pub(super) floors: HashMap<String, Option<String>>,
    /// The pages the agent op being run names (engine/agent_reads.rs).
    pub(super) named: Option<super::agent_reads::Named>,
    /// The batch being run (engine/batch_apply.rs): its ops' writes wait for
    /// the batch's one commit.
    pub(super) batch: Option<super::batch_apply::Running>,
    /// Fail the next batch after this many changes (tests).
    pub(super) fail_batch_after: Option<usize>,
    /// What to say of an import that was cut short and taken back.
    pub(super) import_taken_back: Option<String>,
    /// Paths an op wrote that the index could not take yet.
    pub(super) unindexed: BTreeSet<String>,
    /// The edits waiting for a commit, as last noted in the cache, and the
    /// entry of what changed while the app was closed (engine/away.rs).
    pub(super) pending_kept: Option<Vec<String>>,
    pub(super) away: Option<super::WhileAway>,
    /// Nothing reports changes made outside, and what the files looked like
    /// at the last look for them.
    pub(super) unwatched: bool,
    pub(super) looked_outside: Option<u64>,
    /// When files no entry could take in were last tried again.
    pub(super) left_out_tried: Option<u64>,
    /// When it was last looked whether history needs packing.
    pub(super) packing_looked: Option<u64>,
    /// Stop the next Get latest before its branch moves (tests).
    pub(super) stop_before_branch: bool,
    /// Fail the next Get latest after this many files (tests).
    pub(super) fail_writes_after: Option<usize>,
}

impl Kasten {
    /// Indexes `paths`, with any an earlier refresh could not take. The
    /// files are written by then: an index that fails now (SQLite busy)
    /// catches up with the next op rather than failing this one.
    pub(super) fn refresh_or_later(&self, paths: &[String]) {
        let mut all: BTreeSet<String> = std::mem::take(&mut self.state().unindexed);
        all.extend(paths.iter().cloned());
        let all: Vec<String> = all.into_iter().collect();
        if self.index().refresh(&self.vault, &all).is_err() {
            self.state().unindexed.extend(all);
        }
    }

    pub(super) fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub(super) fn remember(&self, hash: &str, text: &str) {
        let mut state = self.state();
        // Seen again: it counts as recent once more.
        if let Some(at) = state.bases.iter().position(|(h, _)| h == hash) {
            let again = state.bases.remove(at);
            state.bases.extend(again);
            return;
        }
        if state.bases.len() >= BASES {
            state.bases.pop_front();
        }
        state.bases.push_back((hash.to_owned(), text.to_owned()));
    }

    /// `note` as an op just left it, remembered: an editor that shows the page
    /// takes what the op answers, and its next save is based on that.
    pub(super) fn remembered(&self, note: crate::note::NoteFile) -> crate::note::NoteFile {
        self.remember(&note.hash, &note.text);
        note
    }

    /// The version of the page at `path` that has `hash`, for a save based on
    /// one that is not remembered any more (many pages read since, or the app
    /// started again): looked for among the ones history keeps. None while the
    /// page still is that version, and needs no merge.
    pub(super) fn base_in_history(&self, path: &str, hash: &str) -> Option<String> {
        if self.vault.read(path).ok()?.hash == hash {
            return None;
        }
        self.history.get()?.version_with(path, hash).ok().flatten()
    }

    pub(super) fn base(&self, hash: &str) -> Option<String> {
        self.state()
            .bases
            .iter()
            .find(|(h, _)| h == hash)
            .map(|(_, t)| t.clone())
    }
}

/// Typing that never pauses goes into history after this long all the same.
const EDITS_MOST_MS: u64 = 5 * 60_000;

impl State {
    /// An edit was made that waits for its commit.
    pub(super) fn edited(&mut self, now: u64) {
        self.last_edit = Some(now);
        self.edits_since.get_or_insert(now);
    }

    /// When the edits that wait are due in history.
    pub(super) fn edits_due_at(&self) -> Option<u64> {
        let last = self.last_edit.filter(|_| !self.edits.is_empty())?;
        let first = self.edits_since.unwrap_or(last);
        Some(
            last.saturating_add(super::QUIET_MS)
                .min(first.saturating_add(EDITS_MOST_MS)),
        )
    }
}
