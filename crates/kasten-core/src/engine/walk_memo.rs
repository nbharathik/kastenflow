//! The lists of files a walk of the vault finds (boards, decks, diagrams,
//! LaTeX sources, smart pages' `index.html`), kept while nothing is counted
//! as changed. Search, the link graph, the LaTeX document lookup and the
//! asset scan each wanted such a list on every call, and a walk reads every
//! folder of the vault. A change this engine makes is counted (`bump`), and
//! so is one the app's file watcher reports, so the count is what says a list
//! is old. An engine that is not told it has a watcher (`memo_walks`) walks
//! every time, as before: nothing else would tell it of a file changed or
//! made by another program. Everything here is derived: a fresh `Kasten` walks
//! the same folders.
//!
//! The lists have a counter of their own, apart from the vault's change counters
//! (engine/revision.rs): no list holds a note, so saving a note, the commonest
//! change by far, leaves them as they were. A file of another kind, a folder, a
//! path the engine knows nothing of, or a rescan (`forget_walks`) makes them old.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard};

use super::{Kasten, RevisionArea, area_of};
use crate::error::Result;
use crate::latex::LatexDoc;
use crate::vault::FileStat;

/// The documents, and every `.tex` file the walk found (path and size).
pub(super) type Listing = (Vec<LatexDoc>, Vec<(String, u64)>);

#[derive(Default)]
pub(super) struct WalkMemo {
    /// Whether lists may be kept: the engine is told changes made outside.
    on: AtomicBool,
    /// Walks of the vault made so far (tests read it).
    walks: AtomicUsize,
    /// Changes that may have made a list old (not a note's, nor a file beside a page).
    changes: AtomicU64,
    /// The lists by the endings walked for, with the count of changes they were found at.
    lists: Mutex<HashMap<String, (u64, Vec<FileStat>)>>,
    /// The LaTeX documents, found at that count.
    latex: Mutex<Option<(u64, Listing)>>,
}

impl Kasten {
    fn memo_lists(&self) -> MutexGuard<'_, HashMap<String, (u64, Vec<FileStat>)>> {
        self.walk_memo
            .lists
            .lock()
            .unwrap_or_else(|p| p.into_inner())
    }

    /// Says that every change made outside the engine is reported to it
    /// (`outside_changes`), as the app's watcher does, so the lists of files a
    /// walk finds are kept until a change is counted.
    pub fn memo_walks(&self) {
        self.walk_memo.on.store(true, Ordering::Relaxed);
    }

    /// Whether the engine is told of changes made outside it (`memo_walks`).
    pub(super) fn keeps_walks(&self) -> bool {
        self.walk_memo.on.load(Ordering::Relaxed)
    }

    /// How many walks of the vault for files have been made (tests and benches).
    #[doc(hidden)]
    pub fn vault_walks(&self) -> usize {
        self.walk_memo.walks.load(Ordering::Relaxed)
    }

    /// Counts a walk of the vault that is not one of the kept lists (`has_any_deck`).
    pub(super) fn count_walk(&self) {
        self.walk_memo.walks.fetch_add(1, Ordering::Relaxed);
    }

    /// The count of changes the lists are kept against.
    pub(super) fn walk_changes(&self) -> u64 {
        self.walk_memo.changes.load(Ordering::Acquire)
    }

    /// Counts a change to `paths` against the lists, unless every path is a
    /// kind of file no list holds: a note, or what a comment or a highlight
    /// keeps beside a page.
    pub(super) fn count_walk_changes(&self, paths: &[String]) {
        let outside_lists = |p: &String| {
            matches!(
                area_of(p),
                Some(RevisionArea::Notes | RevisionArea::Annotations)
            )
        };
        if !paths.iter().all(outside_lists) {
            self.forget_walks();
        }
    }

    /// Makes every list old: the next ask walks.
    pub(super) fn forget_walks(&self) {
        self.walk_memo.changes.fetch_add(1, Ordering::AcqRel);
    }

    /// The files of the vault ending in `endings`, by path: from the last walk
    /// when nothing has been counted as changed since (and the engine is told
    /// of outside changes), else from a walk.
    pub(super) fn walked_files(&self, endings: &[&str]) -> Result<Vec<FileStat>> {
        // The list is kept whole, whoever asked for it first.
        let mut found = crate::veil::scope::lifted(|| self.all_walked_files(endings))?;
        crate::veil::scope::sift(&mut found, |file| &file.path);
        Ok(found)
    }

    fn all_walked_files(&self, endings: &[&str]) -> Result<Vec<FileStat>> {
        let on = self.walk_memo.on.load(Ordering::Relaxed);
        let key = endings.join("\u{1}");
        let at = self.walk_changes();
        if on
            && let Some((was, list)) = self.memo_lists().get(&key)
            && *was == at
        {
            return Ok(list.clone());
        }
        let found = self.vault.files_among(endings)?;
        self.walk_memo.walks.fetch_add(1, Ordering::Relaxed);
        // A change counted while the folders were read may have made the list old.
        if on && self.walk_changes() == at {
            self.memo_lists().insert(key, (at, found.clone()));
        }
        Ok(found)
    }

    /// The LaTeX documents kept at the count of changes `at`, if they are.
    pub(super) fn memo_latex(&self) -> Option<Listing> {
        if !self.walk_memo.on.load(Ordering::Relaxed) {
            return None;
        }
        let kept = self
            .walk_memo
            .latex
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        kept.as_ref()
            .filter(|(was, _)| *was == self.walk_changes())
            .map(|(_, listing)| listing.clone())
    }

    /// Keeps the documents found when the count of changes was `at`
    /// (`walk_changes`).
    pub(super) fn keep_latex(&self, at: u64, listing: &Listing) {
        if self.walk_memo.on.load(Ordering::Relaxed) && self.walk_changes() == at {
            *self
                .walk_memo
                .latex
                .lock()
                .unwrap_or_else(|p| p.into_inner()) = Some((at, listing.clone()));
        }
    }
}
