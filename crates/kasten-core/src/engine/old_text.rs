//! Search in old versions: text that was in a note once and is not any more.
//! It is the person's own search: nothing agents or smart pages can call
//! leads here.

use std::collections::HashMap;

use super::Kasten;
use crate::error::Result;
use crate::frontmatter::split;
use crate::index::{DateRange, Filters, parse_query};
use crate::note::{NoteMeta, meta_for};
use crate::old_text::{Piece, expression, marks, words_of};
use crate::search::{OldText, OldTextState};
use crate::time::Instant;

/// The most removed pieces looked at for one search, those back in their
/// notes among them.
const LOOK: usize = 1_000;

/// A note that text was taken out of, as it is now or was last.
struct Page {
    meta: NoteMeta,
    /// The words in it now; None when it is gone.
    words: Option<String>,
}

fn inside(day: &str, range: &Option<DateRange>) -> bool {
    range.as_ref().is_none_or(|range| {
        range.from.as_deref().is_none_or(|from| day >= from)
            && range.to.as_deref().is_none_or(|to| day <= to)
    })
}

/// The search's filters, where a day is the day the text was taken out.
fn fits(filters: &Filters, under: Option<&[String]>, meta: &NoteMeta, removed: u64) -> bool {
    let day = Instant { millis: removed }.day();
    let has = |tag: &String| meta.tags.iter().any(|t| t.to_lowercase() == *tag);
    let project = meta.project.as_ref().map(|p| p.to_lowercase());
    let kind = match &filters.kind {
        Some(kind) => meta.kind == *kind,
        None => meta.kind != "template" && meta.kind != crate::note::AI_ACTION,
    };
    kind && filters.tags.iter().all(has)
        && (filters.project.is_none() || filters.project == project)
        && under.is_none_or(|paths| paths.contains(&meta.path))
        && filters.before.as_ref().is_none_or(|limit| day < *limit)
        && filters.after.as_ref().is_none_or(|limit| day > *limit)
        && inside(&day, &filters.on)
        && inside(&day, &filters.updated)
        && inside(
            meta.created
                .as_deref()
                .unwrap_or("")
                .get(..10)
                .unwrap_or(""),
            &filters.created,
        )
}

impl Kasten {
    /// Text removed from notes that matches `query`, the last removed first.
    /// What is in its note again is left out.
    pub fn search_old_text(&self, query: &str, limit: usize) -> Result<Vec<OldText>> {
        let (words, filters) = parse_query(query);
        let Some(expression) = expression(&words).filter(|_| limit > 0 && self.has_history())
        else {
            return Ok(Vec::new());
        };
        let under = match &filters.under {
            Some(root) => Some(self.index().under(root)?),
            None => None,
        };
        let mut pages: HashMap<String, Page> = HashMap::new();
        let mut hits: Vec<OldText> = Vec::new();
        self.old_texts.matching(&expression, LOOK, |piece| {
            let page = pages
                .entry(piece.path.clone())
                .or_insert_with(|| self.page_of(&piece));
            let back = page
                .words
                .as_ref()
                .is_some_and(|now| now.contains(&words_of(&piece.text)));
            if !back && fits(&filters, under.as_deref(), &page.meta, piece.removed) {
                hits.push(OldText {
                    path: piece.path,
                    title: page.meta.title.clone(),
                    gone: page.words.is_none(),
                    text: piece.text,
                    marks: Vec::new(),
                    commit: piece.commit,
                    removed: piece.removed,
                    before: piece.before,
                    by: piece.by,
                });
            }
            hits.len() < limit
        })?;
        let lit = marks(hits.iter().map(|hit| hit.text.as_str()), &expression)?;
        for (hit, marks) in hits.iter_mut().zip(lit) {
            hit.marks = marks;
        }
        Ok(hits)
    }

    fn page_of(&self, piece: &Piece) -> Page {
        if self.vault.exists(&piece.path)
            && let Ok(note) = self.vault.read(&piece.path)
        {
            return Page {
                words: Some(words_of(split(&note.text).body)),
                meta: note.meta,
            };
        }
        let last = self
            .history
            .get()
            .and_then(|history| history.file_at(&piece.before, &piece.path).ok().flatten());
        Page {
            meta: meta_for(&piece.path, &last.unwrap_or_default(), piece.removed),
            words: None,
        }
    }

    /// Whether old versions are kept searchable, and how far that is.
    pub fn old_text_state(&self) -> Result<OldTextState> {
        self.old_texts.state(self.history.get())
    }

    /// Turns the search in old versions on or off; off drops its index.
    pub fn set_old_text(&self, on: bool) -> Result<OldTextState> {
        if on != self.old_texts.on() {
            self.old_texts.set(on)?;
            // What reads history while the app rests may sleep for minutes.
            self.wake_workers();
        }
        self.old_text_state()
    }

    /// Reads on in history for a short while. Whether more is left to read:
    /// the app calls this while it rests.
    pub fn read_old_text(&self) -> Result<bool> {
        match self.history.get() {
            Some(history) => self.old_texts.read(history),
            None => Ok(false),
        }
    }
}
