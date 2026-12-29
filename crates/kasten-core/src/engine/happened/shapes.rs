//! The shapes of the answer, as the window and agents get them.

use serde::Serialize;

/// A page, board, deck, diagram or document as it is now, with what was done
/// to it in these days.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HappenedPage {
    pub path: String,
    pub title: String,
    pub icon: Option<String>,
    /// The note's own kind, or `board`, `deck`, `diagram` or `latex`.
    pub kind: String,
    /// Its project's folder name.
    pub project: Option<String>,
    /// Its latest change in these days, in milliseconds since the Unix epoch.
    pub at: u64,
    /// The day of that change where the person is; for a journal page the
    /// day it is about.
    pub day: String,
    /// `you`, `agent` or `both`.
    pub by: &'static str,
    /// The agents that changed it, by name.
    pub agents: Vec<String>,
    /// The entry with its latest change; none while that waits to be kept.
    pub commit: Option<String>,
    /// `text`, or `properties` or `moved` when its words stayed as they were.
    pub what: &'static str,
    pub words: u32,
}

/// A to-do line ticked, or a task page marked Done.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HappenedTodo {
    pub text: String,
    /// The page it is in, or the task page itself.
    pub path: String,
    pub title: String,
    pub project: Option<String>,
    pub day: String,
    pub at: u64,
    /// The agent that did it; none for the person.
    pub agent: Option<String>,
    pub commit: Option<String>,
    /// It is a page of its own.
    pub task: bool,
}

/// A project something happened in.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct HappenedProject {
    pub folder: String,
    pub path: String,
    pub title: String,
    pub icon: Option<String>,
    pub written: usize,
    pub changed: usize,
    pub done: usize,
    /// What its own page says now and did not before.
    pub moves: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct HappenedAgent {
    /// The name it connected under.
    pub client: String,
    /// What it wrote or changed that still stands.
    pub paths: Vec<String>,
    pub done: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Happened {
    /// The first and the last day, both included.
    pub from: String,
    pub to: String,
    pub project: Option<String>,
    /// Made in these days, the newest change first.
    pub written: Vec<HappenedPage>,
    /// There before, and changed.
    pub changed: Vec<HappenedPage>,
    /// Journal pages of these days with something in them, the newest day first.
    pub journal: Vec<HappenedPage>,
    pub done: Vec<HappenedTodo>,
    pub projects: Vec<HappenedProject>,
    pub agents: Vec<HappenedAgent>,
    /// Pages of the last month with a few words at most, left for a day or more.
    pub begun: Vec<HappenedPage>,
    /// How many went to the trash.
    pub trashed: usize,
    /// The vault keeps a history. Without one only the days its notes name
    /// are known: no to-dos and no agents.
    pub history: bool,
}
