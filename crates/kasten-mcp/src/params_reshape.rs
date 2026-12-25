//! Arguments of the tools that look over many pages, merge and split them, and
//! of the two that reach the tools an agent was not sent.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct MergeNotesArgs {
    /// The page that stays: its id, title or path.
    pub into: String,
    /// The pages to put at its end, in this order (at most 20). They go to the trash.
    pub from: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SplitPageArgs {
    /// The page's id, title or path.
    pub note: String,
    /// Only the sections under these headings.
    #[serde(default)]
    pub headings: Vec<String>,
    /// Or every section at this heading level, 1 to 6. With neither: the highest level the page has more than one of.
    pub level: Option<u8>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct FindDuplicatesArgs {
    /// Only pages like this one: its id, title or path.
    pub note: Option<String>,
    /// Only in this project (its folder name or title).
    pub project: Option<String>,
    /// At most this many pairs (default 20, at most 200).
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ProjectOutlineArgs {
    /// The project's title or folder name.
    pub project: String,
    /// Leave the headings out and list only the pages.
    #[serde(default)]
    pub pages_only: bool,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct OrganiseProjectArgs {
    /// The project's title or folder name.
    pub project: String,
    /// The plan, at most 300. Each has `do`, a short `why`, and its fields (? may be left out): new_page title parent?
    /// body?; move path project? (none: the library); rename path title; nest path parent? (none: the top); tag path
    /// add? remove?; merge into from[]; split path headings[]? level?; trash path; link path to words?; fix_link path
    /// target to; lift_tasks path tasks[] into; layout path layout?. Name pages as they are now, or `new:<id>` for
    /// one that the new_page with that `id` makes.
    #[serde(default)]
    pub changes: Vec<Map<String, Value>>,
    /// What the plan is after, in a sentence.
    pub note: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct FindToolsArgs {
    /// What you want to do in a few words ("merge two notes"), a group's name ("slides"), or names of tools, to
    /// see their arguments. Leave it out for the list of groups.
    pub query: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct UseToolArgs {
    /// The tool's name, as find_tools gave it.
    #[serde(alias = "name")]
    pub tool: String,
    /// Its arguments.
    #[serde(default, alias = "args", alias = "input")]
    pub arguments: Value,
}
