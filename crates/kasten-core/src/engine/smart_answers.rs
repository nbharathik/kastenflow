//! What a smart page or a Studio is told of one note, a search and a journal
//! day. The shapes stay as they are: pages people made count on every field,
//! empty ones too, and on the whole text of a note, while the tools agents read
//! with leave things out and give long notes in parts.

use serde_json::{Value, json};

use super::Kasten;
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::note::NoteFile;

/// Hits a search gives when it names no limit, and at most.
const HITS: usize = 20;
const MOST_HITS: usize = 100;

/// A note with its whole text and its frontmatter as it is written.
fn whole(note: &NoteFile) -> Value {
    let parts = split(&note.text);
    let yaml = parts
        .prefix
        .trim_start_matches('\u{feff}')
        .trim_start_matches("---")
        .trim_end()
        .trim_end_matches("---")
        .trim_matches(['\r', '\n']);
    json!({
        "path": note.meta.path,
        "id": note.meta.id,
        "title": note.meta.title,
        "type": note.meta.kind,
        "tags": note.meta.tags,
        "props": note.meta.props,
        "locked": note.meta.locked,
        "hash": note.hash,
        "created": note.meta.created,
        "updated": note.meta.updated,
        "frontmatter": yaml,
        "body": parts.body,
    })
}

impl Kasten {
    /// One note, by its id, path or title.
    pub fn smart_note(&self, reference: &str) -> Result<Value> {
        Ok(whole(&self.read(&self.resolve(reference)?)?))
    }

    /// The notes a search finds, the best first.
    pub fn smart_search(&self, query: &str, limit: Option<usize>) -> Result<Value> {
        let hits = self.search(query, limit.unwrap_or(HITS).clamp(1, MOST_HITS))?;
        serde_json::to_value(hits).map_err(|e| Error::Invalid(e.to_string()))
    }

    /// The journal page of a day.
    pub fn smart_journal(&self, date: &str) -> Result<Value> {
        let path = crate::journal_path_in(self.vault(), None, date)?;
        if !self.vault().exists(&path) {
            return Ok(json!({ "date": date, "exists": false }));
        }
        Ok(whole(&self.read(&path)?))
    }
}
