//! What the index finds: search
//! hits, backlinks and the notes that mention a day.

use serde::{Deserialize, Serialize};

use crate::deck::SlideHas;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub path: String,
    pub title: String,
    pub icon: Option<String>,
    /// Text around the first match in the body, or empty for title-only hits.
    pub snippet: String,
    pub score: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backlink {
    pub path: String,
    pub title: String,
    pub icon: Option<String>,
    /// The line that holds the link.
    pub snippet: String,
}

/// A note that links a day (`[[2026-10-01]]`, as `@` writes it) outside a
/// to-do: what the calendar shows as mentioned on that day.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DayMention {
    pub day: String,
    pub path: String,
    pub title: String,
    pub icon: Option<String>,
    /// `page`, `card`, `journal` or `project`, as `NoteMeta` says it.
    pub kind: String,
    /// The line that holds the link.
    pub snippet: String,
    /// The time (`HH:MM`) written directly after the link, if any.
    pub at: Option<String>,
}

/// What to look for among the slides of the vault's decks.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SlideQuery {
    /// The words, all of them wanted; the last also as the start of a word. None: the slides of the decks changed last.
    pub query: String,
    /// Only decks of this project (its folder name).
    pub project: Option<String>,
    /// Not the slides of this deck: the one they are looked for from.
    pub except: Option<String>,
    /// Only slides with all of these on them.
    pub has: Vec<SlideHas>,
    /// At most this many slides.
    pub limit: Option<usize>,
}

/// A part of a text, in UTF-16 units as the window counts: from, and up to but not with.
pub type Range = (usize, usize);

/// A slide that was found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlideHit {
    pub id: String,
    /// Its place in the deck, from 1.
    pub number: usize,
    /// Its title, else the first words on it; empty when it has none.
    pub title: String,
    /// Where the words stand in the title.
    pub title_ranges: Vec<Range>,
    /// The words around the first match, or the first words of the slide.
    pub snippet: String,
    pub ranges: Vec<Range>,
    /// The snippet is from the notes, not from the slide.
    pub in_notes: bool,
    pub has: Vec<SlideHas>,
    /// The other slides found that say and show the same, the latest changed
    /// deck's first: this one is the newest of them.
    pub copies: Vec<SlideCopy>,
}

/// Where a slide with the same content is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlideCopy {
    pub path: String,
    pub deck_title: String,
    pub modified: u64,
    pub of: usize,
    pub id: String,
    pub number: usize,
}

/// The slides found in one deck, the best first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeckHits {
    pub path: String,
    pub title: String,
    pub project: Option<String>,
    pub modified: u64,
    /// How many slides the deck has.
    pub of: usize,
    pub slides: Vec<SlideHit>,
}

/// What a search of the slides found: the deck with the best slide first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlidesFound {
    pub decks: Vec<DeckHits>,
    /// How many slides match, the ones past the limit too; slides that say
    /// and show the same count once.
    pub total: usize,
    /// Decks that are not read yet: ask again for what they hold.
    pub waiting: usize,
}
