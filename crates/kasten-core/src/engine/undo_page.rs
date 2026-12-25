//! Undoing what a session did to one page, and leaving the rest of its work.
//! A commit is undone whole or not at all, so only those that changed nothing
//! but the page (and the files that belong to it) are taken back; the ones
//! that changed other pages too are counted and left for the person.

use std::collections::{BTreeSet, HashSet};

use serde::Serialize;

use super::Kasten;
use super::undo::{LOOK_BACK, UndoConflict};
use crate::companions::{note_of, page_of_member};
use crate::error::Result;
use crate::history::History;
use crate::time::Instant;
use crate::trash::original_of;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UndonePage {
    /// The commits now reverted, newest first.
    pub reverted: Vec<String>,
    pub conflict: Option<UndoConflict>,
    /// Commits that changed the page together with others, and were left.
    pub together: usize,
}

/// The page a file belongs to, in the trash or not.
fn page_of(path: &str) -> String {
    let path = original_of(path);
    page_of_member(path)
        .or_else(|| note_of(path))
        .unwrap_or_else(|| path.to_owned())
}

/// Whether the commit gave one page another path: of its two, one went and
/// the other came.
fn moved_one(history: &History, commit: &str, pages: &BTreeSet<String>) -> Result<bool> {
    if pages.len() != 2 {
        return Ok(false);
    }
    let changes = history.changes(commit)?;
    let went = |page: &String| {
        changes
            .iter()
            .any(|c| c.path == *page && c.before.is_some() && c.after.is_none())
    };
    let came = |page: &String| {
        changes
            .iter()
            .any(|c| c.path == *page && c.before.is_none() && c.after.is_some())
    };
    Ok(pages.iter().any(went) && pages.iter().any(came))
}

impl Kasten {
    /// Takes back what `session` did to the page at `path`, newest first, one
    /// new commit each. A later edit to the same lines stops it, as it stops
    /// `undo_session`.
    pub fn undo_session_page(&self, session: &str, path: &str, now: Instant) -> Result<UndonePage> {
        let history = self.history_for_undo()?;
        let log = self.log(None, LOOK_BACK)?;
        let undone: HashSet<&str> = log.iter().filter_map(|c| c.undoes.as_deref()).collect();
        let mut names = BTreeSet::from([page_of(path)]);
        let mut out = UndonePage {
            reverted: Vec::new(),
            conflict: None,
            together: 0,
        };
        for commit in log.iter().filter(|c| {
            c.agent && c.session.as_deref() == Some(session) && !undone.contains(c.id.as_str())
        }) {
            let changed = history.changed_paths(&commit.id)?;
            let pages: BTreeSet<String> = changed.iter().map(|path| page_of(path)).collect();
            if pages.is_disjoint(&names) {
                continue;
            }
            if !pages.is_subset(&names) {
                if !moved_one(history, &commit.id, &pages)? {
                    out.together += 1;
                    continue;
                }
                // Before this it was the same page under its other path.
                names.extend(pages);
            }
            if let Some(conflict) = self.revert(history, commit, now, &[])? {
                out.conflict = Some(conflict);
                break;
            }
            out.reverted.push(commit.id.clone());
        }
        Ok(out)
    }
}
