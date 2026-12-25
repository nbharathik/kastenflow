//! A person locks nodes on a board one by one, and no mode, trust or approval
//! lets an agent past such a lock: not to change or unlock a node, not by
//! throwing the board or a card's page away, and not by taking back a session (undo_refusals.rs).

use super::Kasten;
use crate::board::{self, BoardChange, Canvas};
use crate::error::{Error, Result};
use crate::time::Instant;

impl Kasten {
    /// Refuses changes an agent sends for a board when one is on a locked node.
    pub(super) fn board_lock_refusals(&self, path: &str, changes: &[BoardChange]) -> Result<()> {
        let canvas = self.board_with_locks(path)?;
        if canvas.locked_nodes().is_empty() {
            return Ok(());
        }
        canvas.refuse_on_locked(changes, Instant::now(), &self.card_titles()?)
    }

    /// Refuses to put `path` in the trash when it is a board with a locked
    /// node on it.
    pub(super) fn no_locked_nodes(&self, path: &str) -> Result<()> {
        if !path.ends_with(".canvas") {
            return Ok(());
        }
        match self.board_with_locks(path)?.locked_nodes().len() {
            0 => Ok(()),
            n => Err(Error::Invalid(format!(
                "{path} has {n} locked {}, so an agent cannot put it in the trash. Ask the person to do it, or to unlock what is on it",
                if n == 1 { "node" } else { "nodes" }
            ))),
        }
    }

    /// Refuses when a locked card shows the file at `path`: without it the card
    /// would show nothing, or another page.
    pub(super) fn no_locked_cards(&self, path: &str, doing: &str) -> Result<()> {
        for board in self.boards_with(path)? {
            if self.board_with_locks(&board.path)?.locked_card_of(path) {
                return Err(Error::Invalid(format!(
                    "A locked card on the whiteboard “{}” shows {path}, so an agent cannot {doing}. Ask the person to do it, or to unlock the card",
                    board.title
                )));
            }
        }
        Ok(())
    }

    /// A board, to look for its locks. In one that cannot be read they cannot
    /// be seen, so an agent leaves it alone, as it does a locked one.
    pub(super) fn board_with_locks(&self, path: &str) -> Result<Canvas> {
        board::read_board(&self.vault, path).map_err(|err| match err {
            Error::NotFound(path) => Error::NotFound(path),
            err => Error::Invalid(format!(
                "{path} cannot be read, so what is locked on it cannot be seen: {err}"
            )),
        })
    }
}
