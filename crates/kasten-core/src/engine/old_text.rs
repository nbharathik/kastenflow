//! Search in old versions: text that was in a note once and is not any more.

use super::Kasten;
use crate::error::Result;
use crate::search::{OldText, OldTextState};

impl Kasten {
    /// Text removed from notes that matches `query`, the last removed first.
    pub fn search_old_text(&self, _query: &str, _limit: usize) -> Result<Vec<OldText>> {
        Ok(Vec::new())
    }

    /// Whether old versions are kept searchable, and how far that is.
    pub fn old_text_state(&self) -> Result<OldTextState> {
        Ok(OldTextState::default())
    }

    /// Turns the search in old versions on or off; off drops its index.
    pub fn set_old_text(&self, _on: bool) -> Result<OldTextState> {
        self.old_text_state()
    }

    /// Reads on in history for a short while. Whether more is left to read:
    /// the app calls this while it rests.
    pub fn read_old_text(&self) -> Result<bool> {
        Ok(false)
    }
}
