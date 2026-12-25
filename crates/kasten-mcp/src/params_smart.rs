//! Arguments of the smart page tools, with the descriptions agents see in each
//! tool's schema.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Map, Value};

/// Arguments of `request_smart_pages`, the one smart page tool listed while smart pages are off.
#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct RequestSmartPagesArgs {
    /// Why you want smart pages, in a sentence or two: the person reads it.
    pub reason: String,
    /// The project to ask for (its folder or its title) when you need them only there; the whole vault when left out.
    pub project: Option<String>,
}

/// One text file of a new smart page.
#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct SmartFileArg {
    /// Its path inside the page's folder (`index.html`, `app.js`, `data/venues.json`).
    pub path: String,
    /// The whole text of the file.
    pub content: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartCreateArgs {
    /// The page's title.
    pub title: String,
    /// The project folder to put it in (as `list_notes` shows it); the library when left out.
    pub project: Option<String>,
    /// A page to put it inside, by id, title or vault path.
    pub parent: Option<String>,
    /// The page's files: text only (html, js, css, json, svg, txt), at most 200 KB together, with an
    /// `index.html`. `smart.yaml` is made from `title`, `queries` and `views`; send your own only
    /// if you need more in it.
    pub files: Vec<SmartFileArg>,
    /// Named queries the page reads, by name: `{"venues": {"tag": "venue", "filter": [{"key": "status",
    /// "op": "is", "value": "open"}], "sort": [{"key": "deadline", "dir": "asc"}], "limit": 50}}`.
    /// Filter ops: is, is_not, contains, empty, not_empty, before, after.
    pub queries: Option<Map<String, Value>>,
    /// Named views of the page, shown alone by `![[Page#name]]`: `{"map": {"title": "Map", "entry": "map.html"}}`.
    pub views: Option<Map<String, Value>>,
    /// What the user can change without the code, at most 12, in order: `[{"key": "goal", "label": "Books this year",
    /// "type": "number", "default": 20, "min": 1}]`. Types: text, number, color, tag, choice (with `options`), toggle, date.
    pub settings: Option<Vec<Value>>,
    /// A page to show it in at once, by id, title or vault path: a block with the new page is put there in the same change.
    pub into: Option<String>,
    /// Where in that page: a heading (the block goes under it) or the text of a block (it goes after it). The end when left out.
    pub after: Option<String>,
    /// Why, for the person reviewing it.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartReadArgs {
    /// The smart page: its id, title or vault path.
    pub page: String,
    /// One file to read whole, such as `app.js`. Left out: every file's hash and as much text as fits,
    /// the manifest, the last errors and the query data.
    pub file: Option<String>,
}

/// One step of `smart_edit`, made on the file as the steps before it left it.
#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum SmartStep {
    /// Replace one piece of text with another. `search` must be in the file exactly once.
    Replace {
        /// The text to replace, exactly as it is in the file; add some of the lines around it if it is not unique.
        search: String,
        /// What to put in its place (it may be empty to take the text out).
        replace: String,
    },
    /// Replace the whole file.
    Rewrite {
        /// The new text of the file.
        content: String,
    },
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartEditArgs {
    /// The smart page: its id, title or vault path.
    pub page: String,
    /// The file to change, relative to the page's folder (`index.html`).
    pub file: String,
    /// The `hash` `smart_read` gave for this file. If it changed since, nothing is written.
    pub base_hash: String,
    /// The steps, in order; all are made or none: `{"op": "replace", "search": "…", "replace": "…"}` or `{"op": "rewrite", "content": "…"}`.
    pub steps: Vec<SmartStep>,
    /// Why, for the person reviewing it.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartWriteFileArgs {
    /// The smart page: its id, title or vault path.
    pub page: String,
    /// The file, relative to the page's folder. Text files only (html, js, css, json, svg, txt) and `smart.yaml`.
    pub file: String,
    /// The whole text of the file, at most 200 KB.
    pub content: String,
    /// The `hash` `smart_read` gave when the file is already there. Leave it out only for a new file.
    pub base_hash: Option<String>,
    /// Why, for the person reviewing it.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartDeleteFileArgs {
    /// The smart page: its id, title or vault path.
    pub page: String,
    /// The file to take out, relative to the page's folder. It goes to the trash.
    pub file: String,
    /// Why, for the person reviewing it.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartCheckArgs {
    /// The smart page: its id, title or vault path.
    pub page: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartRenderArgs {
    /// The smart page: its id, title or vault path.
    pub page: String,
    /// A named view of the page (from its manifest); the whole page when left out.
    pub view: Option<String>,
    /// How wide to draw it, in pixels (320 to 1600; 900 when left out, 380 shows a narrow window).
    pub width: Option<u32>,
    /// How tall, in pixels (200 to 1600); as tall as the page when left out.
    pub height: Option<u32>,
    /// `light` (when left out) or `dark`.
    pub theme: Option<RenderTheme>,
}

/// The look `smart_render` draws a page in.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(rename_all = "lowercase")]
pub enum RenderTheme {
    #[default]
    Light,
    Dark,
}
