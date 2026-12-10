//! Arguments of the `studio` tool, with the descriptions agents see in its schema.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;

/// What the `studio` tool is asked to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(rename_all = "snake_case")]
pub enum StudioKind {
    /// The rules, the bridge, the style kit and how to work: read this first.
    Help,
    /// Make a new Studio (needs `title`; `starter` is optional).
    Create,
    /// List a Studio's files with their hashes, its manifest, what is wrong and the errors its page reported.
    Files,
    /// Read one file whole (needs `project` and `path`).
    Read,
    /// Write files whole (needs `project` and either `path` and `content`, or `files`).
    Write,
    /// Check a manifest without writing it (`content`), or the Studio's own.
    Manifest,
    /// Check a Studio's files and say what to fix.
    Lint,
}

/// One file to write.
#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct StudioFileArg {
    /// Its path inside the project's folder: `app/index.html`, `app/app.js`, `apps/<name>/index.html`, `data/<key>.json`.
    pub path: String,
    /// The whole text of the file.
    pub content: String,
    /// The `hash` `files` or `read` gave when the file is already there. Leave it out only for a new file.
    pub base_hash: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct StudioArgs {
    /// What to do. Start with `help`.
    pub kind: StudioKind,
    /// The Studio: its project folder, title or project page path.
    pub project: Option<String>,
    /// `create`: the Studio's title.
    pub title: Option<String>,
    /// `create`: the starter to begin from: `blank` (the default), `tasks` or `notes`.
    pub starter: Option<String>,
    /// `read`, and `write` of one file: the path inside the project's folder.
    pub path: Option<String>,
    /// `write` of one file: its whole text. `manifest`: the manifest text to check.
    pub content: Option<String>,
    /// `write` of one file: the hash of the file as you read it; leave out for a new file.
    pub base_hash: Option<String>,
    /// `write` of several files, at most 40, each made as its own change.
    pub files: Option<Vec<StudioFileArg>>,
    /// Why, for the person reviewing it.
    pub reason: Option<String>,
}
