//! What the search box and the search view ask: notes with what to light in
//! them, and the matching places inside one note.

use std::collections::HashSet;

use super::Kasten;
use crate::error::Result;
use crate::index::{Asked, Index, Match, notes};
use crate::search::{FindRequest, Found, FoundNotes, Hit, Passage};

/// Hits and passages when no number is asked for.
const USUAL: usize = 20;

impl Kasten {
    /// The notes that fit `request`, the best first.
    pub fn find_notes(&self, request: &FindRequest) -> Result<FoundNotes> {
        let limit = match request.limit {
            0 => USUAL,
            limit => limit,
        };
        let (found, meant) = self.find(&Asked {
            query: &request.query,
            // One more than is shown tells whether there is more.
            limit: limit.saturating_add(1),
            recent: &request.recent,
            typing: true,
        })?;
        Ok(notes(found, meant, limit))
    }

    /// The places in the note at `path` that match the words of `query`.
    /// A `limit` of 0 stands for 20.
    pub fn find_passages(&self, path: &str, query: &str, limit: usize) -> Result<Vec<Passage>> {
        // Documents of plugins are found too, and have no lines of a body.
        if !self.vault.is_note_path(path) {
            return Ok(Vec::new());
        }
        let limit = if limit == 0 { USUAL } else { limit };
        let note = self.vault.read(path)?;
        let body = crate::frontmatter::split(&note.text).body;
        self.with_index(|index| index.passages(body, &note.meta.title, query, limit))
    }

    /// Reads a little more of what searches inside words need into the index,
    /// for when the app rests. Returns whether more is left. Searches work
    /// before it is done, and find a little less.
    pub fn fill_search(&self) -> Result<bool> {
        self.with_index(Index::fill_step)
    }

    /// The notes, and then what else a search finds: the words of LaTeX
    /// documents and of smart pages. Notes with only most of the words are last.
    pub(super) fn find(&self, asked: &Asked) -> Result<(Vec<Match>, Option<String>)> {
        let (mut found, meant) = self.with_index(|index| index.find(asked))?;
        let sure = found.partition_point(|m| !m.found.near);
        if sure >= asked.limit {
            return Ok((found, meant));
        }
        let query = meant.as_deref().unwrap_or(asked.query);
        let mut more: Vec<Hit> = Vec::new();
        // With the LaTeX plugin on, the words of documents' .tex files are found too,
        // after the notes. A document that cannot be read only goes unfound.
        if self.config().plugin_enabled("latex") {
            more = self
                .latex_hits(query, asked.limit - sure)
                .unwrap_or_default();
        }
        // The words a smart page's index.html shows lead to the page, after the rest.
        if sure + more.len() < asked.limit {
            let seen: HashSet<String> = found[..sure]
                .iter()
                .map(|m| m.found.path.clone())
                .chain(more.iter().map(|hit| hit.path.clone()))
                .collect();
            let left = asked.limit - sure - more.len();
            more.extend(self.smart_hits(query, left, &seen).unwrap_or_default());
        }
        if more.is_empty() {
            return Ok((found, meant));
        }
        let near = found.split_off(sure);
        let again: HashSet<String> = more.iter().map(|hit| hit.path.clone()).collect();
        let more = self.with_index(|index| {
            let lit = |hit: &Hit| lit(index, query, hit.clone());
            more.iter().map(lit).collect::<Result<Vec<Match>>>()
        })?;
        found.extend(more);
        found.extend(near.into_iter().filter(|m| !again.contains(&m.found.path)));
        found.truncate(asked.limit);
        Ok((found, meant))
    }
}

/// A hit from beside the index, with what the index knows of its page and
/// what to light in it.
fn lit(index: &Index, query: &str, hit: Hit) -> Result<Match> {
    let note = index.note(&hit.path)?;
    let (kind, project) = match note {
        Some(note) => (note.kind, note.project),
        None => ("latex".to_owned(), project_of(&hit.path)),
    };
    Ok(Match {
        excerpt: String::new(),
        found: Found {
            title_marks: crate::index::marks_in(&hit.title, query),
            snippet_marks: crate::index::marks_in(&hit.snippet, query),
            path: hit.path,
            title: hit.title,
            icon: hit.icon,
            snippet: hit.snippet,
            kind,
            project,
            ..Found::default()
        },
    })
}

/// The project a file is in, by its folder.
fn project_of(path: &str) -> Option<String> {
    let folder = path.strip_prefix("projects/")?.split_once('/')?.0;
    Some(folder.to_owned())
}
