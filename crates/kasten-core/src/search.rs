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

/// Something on a board or in a diagram whose words match.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThingHit {
    /// The board or the diagram.
    pub path: String,
    pub title: String,
    /// `board` or `diagram`.
    pub kind: String,
    /// The id of the thing on it; none when the file's own title matches.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node: Option<String>,
    /// The words around the match.
    pub snippet: String,
    /// Where it is in a diagram, whose editor goes to a place and not to a box.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub place: Option<ThingPlace>,
}

/// A rectangle on a page of a diagram, in the page's own units.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ThingPlace {
    /// Which page, counted from 0.
    pub page: usize,
    pub x: i64,
    pub y: i64,
    pub width: i64,
    pub height: i64,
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

/// A search from the search box: what was typed, and the pages opened
/// lately, which come a little higher.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FindRequest {
    pub query: String,
    /// The most hits to give; 0 stands for 20.
    pub limit: usize,
    /// Paths opened lately, the last one first.
    pub recent: Vec<String>,
}

/// A part of a text, in UTF-16 units as the window counts them: from, to.
pub type Span = [u32; 2];

/// A note the search box found, with what to light in its title and text.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub path: String,
    pub title: String,
    pub icon: Option<String>,
    pub kind: String,
    pub project: Option<String>,
    /// The words around the first match in the text; empty when only the
    /// title matched.
    pub snippet: String,
    pub title_marks: Vec<Span>,
    pub snippet_marks: Vec<Span>,
    /// The heading the snippet stands under, or is.
    pub heading: Option<String>,
    /// It holds most of the words, not all of them.
    pub near: bool,
}

/// What the search box gets.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundNotes {
    pub hits: Vec<Found>,
    /// The query with its misspelt words put right, when that was searched
    /// for instead: "Did you mean".
    pub meant: Option<String>,
    /// More notes match than were asked for.
    pub more: bool,
}

/// A place in a note that matches, for the list of hits inside a page.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Passage {
    /// The line of the note's body, from 0.
    pub line: usize,
    pub text: String,
    pub marks: Vec<Span>,
    pub heading: Option<String>,
}

/// A piece of text that history holds and the note no longer does.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OldText {
    /// Where the note is now, or was last.
    pub path: String,
    pub title: String,
    /// The note is gone: in the trash, or only in history.
    pub gone: bool,
    /// The removed text, as it was written.
    pub text: String,
    pub marks: Vec<Span>,
    /// The commit that took it out, and when, in milliseconds.
    pub commit: String,
    pub removed: u64,
    /// The last commit that still has it, to read or restore the page from.
    pub before: String,
    /// Who took it out: the agent's name, or none for a person.
    pub by: Option<String>,
}

/// How far the index of old versions is.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OldTextState {
    /// The person has it on.
    pub on: bool,
    /// All of history was read once. The few commits made since may wait for
    /// the app to rest; `read` and `total` count them too.
    pub ready: bool,
    pub read: usize,
    pub total: usize,
}
