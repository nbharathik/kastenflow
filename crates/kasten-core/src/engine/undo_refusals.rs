//! What an agent may not take back with `undo_session`, in every mode: a
//! change to something a person locked since. A commit holds more files than
//! the note an op names, so each file is looked at as part of the page, the
//! LaTeX document or the Studio whose lock holds for it, and a board node by
//! node.

use std::collections::HashSet;

use super::Kasten;
use super::agent_refusals::locked_for_agents;
use super::undo::ChangedFile;
use crate::board::Canvas;
use crate::error::{Error, Result};

/// How far back history is looked at for a session's changes.
const LOOK_BACK: usize = 20_000;

fn bad(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

/// The page whose lock holds for the file at `path`: the page itself, or the
/// one its comments, highlights or code belong to, or a Studio's project page.
fn page_of(path: &str) -> Option<String> {
    if crate::note_name::is_note(path) {
        return Some(path.to_owned());
    }
    crate::companions::note_of(path)
        .or_else(|| crate::companions::page_of_member(path))
        .or_else(|| {
            let (folder, rel) = path.strip_prefix("projects/")?.split_once('/')?;
            crate::studio::check_rel(rel).ok()?;
            Some(crate::studio::page_of_folder(folder))
        })
}

impl Kasten {
    /// The commits of an agent session that are not taken back yet. Only a
    /// commit that carries the session's trailer is one of its: a person's
    /// commit never is, whatever its words say.
    pub(super) fn session_commits_left(&self, session: &str) -> Result<Vec<String>> {
        let log = self.log(None, LOOK_BACK)?;
        let undone: HashSet<&str> = log.iter().filter_map(|c| c.undoes.as_deref()).collect();
        Ok(log
            .iter()
            .filter(|c| c.session.as_deref() == Some(session) && !undone.contains(c.id.as_str()))
            .map(|c| c.id.clone())
            .collect())
    }

    /// The session has changes left to take back, and none of them is in
    /// something that is locked now.
    pub(super) fn undo_refusals(&self, session: &str) -> Result<()> {
        if !self.has_history() {
            return Err(bad(
                "This vault keeps no history, so there is nothing to undo",
            ));
        }
        let left = self.session_commits_left(session)?;
        if left.is_empty() {
            return Err(bad(
                "That session has nothing left to undo. list_sessions names the sessions",
            ));
        }
        for commit in left {
            for changed in self.commit_changes(&commit)? {
                if let Some(what) = self.locked_now(&changed)? {
                    return Err(bad(format!(
                        "{what} is locked now, so an agent cannot take back the changes made to it"
                    )));
                }
                // Taking back that a page was made takes it from a locked card.
                if changed.before.is_none() && self.vault.exists(&changed.path) {
                    self.no_locked_cards(&changed.path, "take back that it was made")?;
                }
            }
        }
        Ok(())
    }

    /// What is locked now of the things a commit changed, if anything is.
    pub(super) fn locked_now(&self, changed: &ChangedFile) -> Result<Option<String>> {
        let path = changed.path.as_str();
        if path.ends_with(".canvas") {
            return self.locked_node_now(changed);
        }
        if let Some(folder) = self.latex_locked_above(path) {
            return Ok(Some(format!("The LaTeX document in “{folder}”")));
        }
        Ok(page_of(path).filter(|page| {
            if crate::vault::in_automations(page) {
                return true;
            }
            self.vault
                .read(page)
                .is_ok_and(|note| locked_for_agents(&note))
        }))
    }

    /// The first node locked on a board now that the commit made, changed or
    /// took off.
    fn locked_node_now(&self, changed: &ChangedFile) -> Result<Option<String>> {
        let path = &changed.path;
        // Gone since, or in the trash: no board to change.
        let there = self.vault.file_of(path, &[".canvas"]);
        if !there.is_ok_and(|file| file.is_file()) {
            return Ok(None);
        }
        let locked = self.board_with_locks(path)?.locked_nodes();
        let read = |text: &Option<String>| text.as_deref().and_then(|t| Canvas::parse(t).ok());
        let (before, after) = (read(&changed.before), read(&changed.after));
        let kept = |board: &Option<Canvas>, id: &str| board.as_ref().and_then(|b| b.kept_of(id));
        Ok(locked
            .into_iter()
            .find(|id| kept(&before, id) != kept(&after, id))
            .map(|id| format!("Node {id} on {path}")))
    }
}
