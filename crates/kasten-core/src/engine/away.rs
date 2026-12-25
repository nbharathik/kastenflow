//! Changes nobody told the engine about: the ones made while the app was
//! closed, and all of them where the folder cannot be watched (the limit of
//! the system is reached, some network drives). They are looked for when the
//! vault opens, and every few minutes without a watcher, and go into history
//! as an entry of their own, so that history and the backup miss nothing.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};

use serde::Serialize;

use super::Kasten;
use crate::error::Result;
use crate::time::Instant;

/// The pages typed in whose entry is not made yet, by path. What a crash
/// leaves here was typed in the app, and is not told as a change from outside.
const PENDING: &str = ".kasten/cache/pending-edits.json";

/// The entry of what changed while the app was closed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhileAway {
    /// The entry's id, to compare it with what was before and to undo it.
    pub commit: String,
    pub files: usize,
}

impl Kasten {
    /// Notes which edits wait for their entry. Best effort, and not flushed:
    /// it is for a program that ends, not for a power cut.
    pub(super) fn keep_pending(&self) {
        if self.history.get().is_none() {
            return;
        }
        let paths = self.pending_edits();
        let kept = self.state().pending_kept.replace(paths.clone());
        if kept.as_ref() == Some(&paths) {
            return;
        }
        let file = self.root().join(PENDING);
        if paths.is_empty() {
            // Kasten's own note in the cache.
            let _ = fs::remove_file(&file);
        } else if let Ok(json) = serde_json::to_vec(&paths) {
            let _ = fs::write(&file, json);
        }
    }

    /// Takes into history what changed while no KastenFlow was open: first
    /// what was typed before a crash, as an edit, then the rest, as one entry.
    /// For the app, once, when it has opened the vault. Answers that entry;
    /// None when nothing changed from outside.
    pub fn take_in_while_away(&self, now: Instant) -> Result<Option<WhileAway>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        // Before a file changes that still holds what is damaged.
        history.set_cut_short_aside(&self.lock)?;
        self.lock.hold(|| history.put_newest_right())?;
        let first = history.head().is_none();
        let left: Vec<String> = fs::read(self.root().join(PENDING))
            .ok()
            .and_then(|json| serde_json::from_slice(&json).ok())
            .unwrap_or_default();
        if !left.is_empty() {
            let waiting = history.dirty()?;
            let mut state = self.state();
            for path in left.into_iter().filter(|path| waiting.contains(path)) {
                state.edits.insert(path, now.millis);
                state.last_edit = Some(now.millis);
            }
        }
        self.commit_edits()?;
        self.keep_pending();
        // An entry that fails is tried again as any change from outside is.
        let made = self.commit_external().inspect_err(|_| {
            self.state().outside = Some(now.millis);
        })?;
        let Some(commit) = made.filter(|_| !first) else {
            return Ok(None);
        };
        let files = history
            .changed_paths(&commit)?
            .iter()
            .filter(|path| !path.starts_with(".kasten/"))
            .count();
        let away = (files > 0).then_some(WhileAway { commit, files });
        self.state().away.clone_from(&away);
        Ok(away)
    }

    /// The entry of what changed while the app was closed, until the app ends.
    pub fn while_away(&self) -> Option<WhileAway> {
        self.state().away.clone()
    }

    /// Says whether changes made outside are reported (`outside_changes`).
    /// Without that, `look_outside` has to be called now and then.
    pub fn set_watching(&self, watching: bool) {
        self.state().unwatched = !watching;
        if watching {
            self.memo_walks();
        }
    }

    /// Whether changes made outside show by themselves.
    pub fn watching(&self) -> bool {
        !self.state().unwatched
    }

    /// Looks whether a file was changed from outside since the last look, and
    /// takes it in as a watcher would have. Costs one walk of the vault, and
    /// the window is only told when there is something new. The first look
    /// only remembers. Returns whether there was a change.
    pub fn look_outside(&self, now: u64) -> Result<bool> {
        let mut seen = DefaultHasher::new();
        for file in self.vault.files("")? {
            (file.path, file.modified, file.size).hash(&mut seen);
        }
        let seen = seen.finish();
        let before = self.state().looked_outside.replace(seen);
        if before.is_none_or(|before| before == seen) {
            return Ok(false);
        }
        // The app's own saves are in it too: they are in the index already,
        // and reading them again changes nothing.
        self.rescan(now)?;
        Ok(true)
    }
}
