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
    /// Why, in a sentence: the person reads it.
    pub reason: String,
    /// The project to ask for; else the whole vault.
    pub project: Option<String>,
}

// One text file of a new smart page.
#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
pub struct SmartFileArg {
    /// Such as `index.html` or `data/venues.json`.
    pub path: String,
    pub content: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartCreateArgs {
    pub title: String,
    /// The project folder; else the library.
    pub project: Option<String>,
    /// A page to put it inside.
    pub parent: Option<String>,
    /// Html, js, css, json, svg or txt. A `smart.yaml` of your own only if you need more in it.
    pub files: Vec<SmartFileArg>,
    /// Queries the page reads, by name: `{"venues": {"tag": "venue", "filter": [{"key": "status",
    /// "op": "is", "value": "open"}], "sort": [{"key": "deadline", "dir": "asc"}], "limit": 50}}`.
    /// Filter ops: is, is_not, contains, empty, not_empty, before, after.
    pub queries: Option<Map<String, Value>>,
    /// Views shown alone by `![[Page#name]]`: `{"map": {"title": "Map", "entry": "map.html"}}`.
    pub views: Option<Map<String, Value>>,
    /// What the user can change without code, at most 12: `[{"key": "goal", "label": "Goal", "type": "number", "default": 20}]`.
    /// Types: text, number, color, tag, choice (with `options`), toggle, date.
    pub settings: Option<Vec<Value>>,
    /// A page to show it in at once, as a block.
    pub into: Option<String>,
    /// A heading or a block's text there; else its end.
    pub after: Option<String>,
    /// Why, for the reviewer.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartReadArgs {
    /// The smart page: id, title or path.
    pub page: String,
    /// One file to read whole. Left out: all of them, as much as fits.
    pub file: Option<String>,
}

// One step of `smart_edit`, made on the file as the steps before it left it.
// The tool's own description says what the two kinds do.
#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum SmartStep {
    Replace {
        /// With lines around it if it is not unique.
        search: String,
        replace: String,
    },
    Rewrite {
        content: String,
    },
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartEditArgs {
    /// The smart page: id, title or path.
    pub page: String,
    /// The file, in the page's folder.
    pub file: String,
    pub base_hash: String,
    /// All are made or none, each on what the one before left.
    pub steps: Vec<SmartStep>,
    /// Why, for the reviewer.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartWriteFileArgs {
    /// The smart page: id, title or path.
    pub page: String,
    /// The file, in the page's folder: html, js, css, json, svg, txt or `smart.yaml`.
    pub file: String,
    /// The whole text of the file, at most 200 KB.
    pub content: String,
    /// The `hash` from `smart_read`; left out only for a new file.
    pub base_hash: Option<String>,
    /// Why, for the reviewer.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartDeleteFileArgs {
    /// The smart page: id, title or path.
    pub page: String,
    /// The file, in the page's folder. It goes to the trash.
    pub file: String,
    /// Why, for the reviewer.
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartCheckArgs {
    /// The smart page: id, title or path.
    pub page: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SmartRenderArgs {
    /// The smart page: id, title or path.
    pub page: String,
    /// A named view; else the whole page.
    pub view: Option<String>,
    /// Pixels, 320 to 1600; else 900.
    pub width: Option<u32>,
    /// Pixels, 200 to 1600; else as tall as the page.
    pub height: Option<u32>,
    pub theme: Option<RenderTheme>,
}

/// Light when left out.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(rename_all = "lowercase")]
pub enum RenderTheme {
    #[default]
    Light,
    Dark,
}
