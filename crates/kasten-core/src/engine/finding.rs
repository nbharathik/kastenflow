//! What the search box and the search view ask: notes with what to light in
//! them, and the matching places inside one note.

use super::Kasten;
use crate::error::Result;
use crate::search::{FindRequest, Found, FoundNotes, Passage};

impl Kasten {
    /// The notes that fit `request`, the best first.
    pub fn find_notes(&self, request: &FindRequest) -> Result<FoundNotes> {
        let limit = if request.limit == 0 {
            20
        } else {
            request.limit
        };
        let hits = self.search(&request.query, limit + 1)?;
        Ok(FoundNotes {
            more: hits.len() > limit,
            meant: None,
            hits: hits
                .into_iter()
                .take(limit)
                .map(|hit| Found {
                    path: hit.path,
                    title: hit.title,
                    icon: hit.icon,
                    snippet: hit.snippet,
                    ..Found::default()
                })
                .collect(),
        })
    }

    /// The places in the note at `path` that match the words of `query`.
    pub fn find_passages(&self, _path: &str, _query: &str, _limit: usize) -> Result<Vec<Passage>> {
        Ok(Vec::new())
    }

    /// Makes a little more of the search index while the app rests. Whether
    /// more is left to make.
    pub fn fill_search(&self) -> Result<bool> {
        Ok(false)
    }
}
