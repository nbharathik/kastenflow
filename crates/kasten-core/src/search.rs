//! What the index finds: search
//! hits, backlinks and the notes that mention a day.

use serde::{Deserialize, Serialize};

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
