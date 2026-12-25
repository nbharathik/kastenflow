//! Arguments of the parity tools (notes, journal, to-dos, comments, saved
//! searches, references, whiteboard steps, diagram files, history), with the
//! descriptions agents see in each tool's schema.

use std::collections::BTreeMap;

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct DuplicateNoteArgs {
    /// The note to copy: its id, title or vault path.
    pub note: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct RestoreNoteArgs {
    /// What to bring back: the path list_trash gives, the path the note had,
    /// or its title.
    pub note: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SetNoteMetaArgs {
    /// The note: its id, title or vault path.
    pub note: String,
    /// What to change: `icon` (an emoji or icon name), `cover` (a picture's
    /// path in the vault), `font` (sans, serif or mono), `width` (normal, wide
    /// or full), `text` (small, normal, large or xl), `opens` (where the
    /// page, the pages inside it and its links open: here, tab, right,
    /// peek-side, peek-center or stack), `layout` (sections, or talk: its
    /// slides stand beside it) or `slides-theme` (the look of a talk's
    /// slides: a built-in theme's name or a template deck's path).
    pub key: String,
    /// The new value; null or left out takes the setting off the page.
    pub value: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ApplyTemplateArgs {
    /// The empty page to fill: its id, title or vault path.
    pub note: String,
    /// The template's name, as list_templates gives it.
    pub template: String,
    /// The day its date words mean, YYYY-MM-DD. Defaults to today.
    pub date: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct JournalDayArgs {
    /// The day, YYYY-MM-DD. Defaults to today.
    pub date: Option<String>,
    /// A project's folder name or title: its own journal, not the vault's.
    pub project: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ListTasksArgs {
    /// `open` (default), `done` or `all`.
    pub status: Option<String>,
    /// `any` (default), `none` (no day), or a word such as `overdue`, `today`,
    /// `tomorrow`, `this-week`, `next-7-days`, `this-month`.
    pub due: Option<String>,
    /// `all` (default), `journal`, `other` (pages in no project) or
    /// `project:<folder name>`.
    #[serde(rename = "where")]
    pub place: Option<String>,
    /// Words that must all be in the to-do or its page's title.
    pub text: Option<String>,
    /// Today, YYYY-MM-DD, for `overdue`, `today` and `week`. Defaults to today.
    pub today: Option<String>,
    /// At most this many (default 100, at most 500).
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SetTaskArgs {
    /// The note the to-do is in: its id, title or vault path.
    pub note: String,
    /// The to-do's line in the note's body, from 0, as list_tasks tells it.
    pub line: u32,
    /// True to tick it, false to untick it.
    pub done: bool,
    /// The note's hash as list_tasks or read_note gave it. A note that
    /// changed since is refused.
    pub hash: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ListProjectsArgs {
    /// Today, YYYY-MM-DD, for what is overdue. Defaults to today.
    pub today: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct AddCommentArgs {
    /// The page: its id, title or vault path.
    pub note: String,
    /// The comment.
    pub text: String,
    /// The heading the comment is about; left out for the page as a whole.
    pub section: Option<String>,
    /// Which section of that title, from 1 (default 1).
    pub nth: Option<u32>,
    /// The words in that section the comment is about.
    pub quote: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ResolveCommentArgs {
    /// The page: its id, title or vault path.
    pub note: String,
    /// The comment's id, from list_comments.
    pub id: String,
    /// True (default) resolves it; false opens it again.
    pub resolved: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ListCommentsArgs {
    /// The page: its id, title or vault path.
    pub note: String,
    /// Leave out the resolved ones (default false).
    pub open_only: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct CreateCollectionArgs {
    /// The saved search's name.
    pub name: String,
    /// Its settings, an object with any of: `query` (the search box's words,
    /// such as "#paper project:thesis"), `when` (such as {"updated":
    /// "last-30-days"}), `filter` and `sort` (as a tag's views have them),
    /// `display` (such as {"type": "table", "columns": ["title"]}) and `icon`.
    pub settings: Map<String, Value>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct UpdateCollectionArgs {
    /// The saved search: its name or its path (views/<name>.yaml).
    pub collection: String,
    /// Its hash as list_collections gave it. A search that changed since is refused.
    pub hash: String,
    /// The settings to change, as for create_collection; a setting set to
    /// null is taken away, one left out stays as it is.
    pub settings: Map<String, Value>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ListReferencesArgs {
    /// Words that must all be in the reference's key or fields.
    pub query: Option<String>,
    /// At most this many (default 50, at most 200).
    pub limit: Option<usize>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ListHighlightsArgs {
    /// Words that must all be in it, its comment or its source's title.
    pub query: Option<String>,
    /// One PDF or page: its path, title or id.
    pub source: Option<String>,
    /// yellow, green, blue, pink or purple.
    pub color: Option<String>,
    /// At most this many (default 50, at most 200).
    pub limit: Option<usize>,
    /// Leave out the first ones: `next` of the last answer.
    pub skip: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct AddReferenceArgs {
    /// The entry type: article, book, inproceedings, misc...
    #[serde(rename = "type")]
    pub kind: String,
    /// The citation key, letters and digits such as `rivera2026saved`. Pages and
    /// slides cite it as [@key].
    pub key: String,
    /// The fields by lower-case name: author, title, year, journal, doi, url...
    #[serde(default)]
    pub fields: BTreeMap<String, String>,
    /// Add it although the key, DOI or arXiv number is in the bibliography
    /// already (only when it is another work).
    #[serde(default)]
    pub allow_duplicate: bool,
}

/// One step on a whiteboard.
#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(tag = "step", rename_all = "snake_case")]
pub enum BoardStep {
    /// A sticky (260 by 120) at x, y (0 if left out: use `arrange`). Later
    /// steps may name it by its words.
    AddSticky {
        text: String,
        #[serde(default)]
        x: i64,
        #[serde(default)]
        y: i64,
    },
    /// Moves a node's top-left corner to x, y. A node is named by its id or
    /// its words (a card's title, a section's label, a sticky's text).
    Move { id: String, x: i64, y: i64 },
    /// Sizes a node; x and y, if given, are its new top-left corner.
    Resize {
        id: String,
        x: Option<i64>,
        y: Option<i64>,
        width: i64,
        height: i64,
    },
    /// An arrow between two nodes (ids or words), from the facing sides unless
    /// sides are given. Joined nodes keep their arrow.
    Connect {
        from: String,
        to: String,
        label: Option<String>,
        from_side: Option<String>,
        to_side: Option<String>,
    },
    /// A titled section around nodes (ids or words), as group_on_board does.
    Group { ids: Vec<String>, label: String },
    /// Lines nodes up: `how` is left, centre, right, top, middle or bottom.
    Align { ids: Vec<String>, how: String },
    /// Even gaps between three or more nodes: `axis` horizontal or vertical.
    Distribute { ids: Vec<String>, axis: String },
    /// Lays nodes out: `mode` grid, columns (`columns` of them) or tree
    /// (along the arrows, `direction` down or right). No `ids`: every node
    /// but sections and locked ones; `gap` in px (default 40).
    Arrange {
        #[serde(default)]
        ids: Vec<String>,
        mode: String,
        columns: Option<i64>,
        gap: Option<i64>,
        direction: Option<String>,
    },
    /// Sets stickies and shapes to the height their words need (no `ids`: all).
    Fit {
        #[serde(default)]
        ids: Vec<String>,
    },
    /// Locks nodes so later steps leave them alone. Only the person unlocks
    /// one.
    Lock { ids: Vec<String>, locked: bool },
    /// Takes nodes off the board with their arrows; their notes stay. Many at
    /// once waits for the user.
    Remove { ids: Vec<String> },
    /// Colours nodes or arrows: `1` to `6` or `#rrggbb`; null is the default.
    Restyle {
        ids: Vec<String>,
        color: Option<String>,
    },
    /// Styles an arrow: label, colour, ends (`none` or `arrow`), `line`
    /// (straight, curve or elbow) and `dashed`. Leave out what stays.
    EdgeStyle {
        id: String,
        label: Option<String>,
        color: Option<String>,
        from_end: Option<String>,
        to_end: Option<String>,
        line: Option<String>,
        dashed: Option<bool>,
    },
    /// Rewords a sticky, shape, section label or web link card (an http or
    /// https address). A note's card shows the note: change the note instead.
    SetText { id: String, text: String },
    /// A card for a web address (http or https) at x, y.
    AddLink {
        url: String,
        #[serde(default)]
        x: i64,
        #[serde(default)]
        y: i64,
    },
    /// An empty section (titled frame) at x, y with a size. To wrap existing
    /// nodes use `group`.
    AddSection {
        label: String,
        #[serde(default)]
        x: i64,
        #[serde(default)]
        y: i64,
        width: i64,
        height: i64,
    },
    /// A shape with words in it: `rect`, `rounded`, `ellipse`, `diamond`,
    /// `parallelogram`, `cylinder`, `hexagon`, `document` or `triangle`.
    AddShape {
        shape: String,
        text: String,
        #[serde(default)]
        x: i64,
        #[serde(default)]
        y: i64,
        width: i64,
        height: i64,
    },
    /// Gives a sticky or shape another outline (as add_shape); empty makes it
    /// a plain sticky.
    Reshape { id: String, shape: String },
    /// Takes arrows off by id; cards stay. Many at once waits for the user.
    Unlink { ids: Vec<String> },
    /// A note card's look: `title` only or `expanded`; null is title and
    /// first lines.
    CardSize { id: String, size: Option<String> },
    /// Folds a section to its label (true) or opens it again (false).
    Collapse { id: String, collapsed: bool },
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct BoardEditArgs {
    /// The board's title or vault path (`.canvas`).
    pub board: String,
    /// The steps, in order (at most 200), all made or none. Name a node by its
    /// id (from read_board) or its words, also one a step above made. Layout
    /// rules: `read_board` with kind `help`.
    pub steps: Vec<BoardStep>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct RenameBoardArgs {
    /// The whiteboard: its title or vault path (`.canvas`).
    pub board: String,
    /// The new title. Its file, and the links, embeds and cards that name it, follow.
    pub title: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct MoveBoardArgs {
    /// The whiteboard: its title or vault path (`.canvas`).
    pub board: String,
    /// The project's folder name under projects/; left out moves it to the library.
    pub project: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct DuplicateBoardArgs {
    /// The whiteboard: its title or vault path (`.canvas`).
    pub board: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct RenameDiagramArgs {
    /// The diagram: its title or vault path (`.drawio`).
    pub diagram: String,
    /// The new title. Links and embeds that name it follow.
    pub title: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct MoveDiagramArgs {
    /// The diagram: its title or vault path (`.drawio`).
    pub diagram: String,
    /// The project's folder name under projects/; left out moves it to the library.
    pub project: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct DuplicateDiagramArgs {
    /// The diagram: its title or vault path (`.drawio`).
    pub diagram: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ListSessionsArgs {
    /// At most this many sessions, newest first (default 20).
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ActivityDigestArgs {
    /// How far back to look: a span like `24h` or `3d`, `today`, a day like
    /// `2026-10-23`, or a time like `2026-10-23T08:00:00Z` (a day as on this computer).
    /// Left out, the last 24 hours.
    pub since: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct UndoSessionArgs {
    /// The session to take back, from list_sessions. Left out takes back
    /// your own. Another session's changes wait for the user's review unless
    /// the user lets you work on your own.
    pub session: Option<String>,
}
