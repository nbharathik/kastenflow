//! Arguments of the tools that look over many pages, merge and split them, and
//! of the two that reach the tools an agent was not sent.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct MergeNotesArgs {
    /// The page that stays.
    pub into: String,
    /// Put at its end in this order, at most 20, then trashed.
    pub from: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SplitPageArgs {
    /// Id, title or path.
    pub note: String,
    /// Only these sections.
    #[serde(default)]
    pub headings: Vec<String>,
    /// Or all at this level, 1 to 6. With neither: the highest it has more than one of.
    pub level: Option<u8>,
    /// Or neighbouring blocks to move, each {block, hash} from read_page_blocks.
    #[serde(default)]
    pub blocks: Vec<Value>,
    /// For blocks: the title of their new page.
    pub title: Option<String>,
    /// Or the page they go to the end of.
    pub into: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct FindDuplicatesArgs {
    /// Only pages like this one.
    pub note: Option<String>,
    /// Only in this project.
    pub project: Option<String>,
    /// Most pairs: 20, up to 200.
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ProjectOutlineArgs {
    /// The project's title or folder name.
    pub project: String,
    /// Without headings.
    #[serde(default)]
    pub pages_only: bool,
    /// Only this page and those below it.
    pub page: Option<String>,
    /// Where to go on: a long outline says.
    pub from: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct OrganiseProjectArgs {
    /// Title or folder name.
    pub project: String,
    /// Leave it out first: you are told how.
    #[serde(default)]
    pub changes: Vec<Map<String, Value>>,
    /// The aim.
    pub note: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct FindToolsArgs {
    /// What you want to do ("merge two notes"), a group ("slides"), or names of tools, to see their arguments.
    /// Without it: the groups.
    pub query: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct UseToolArgs {
    /// As find_tools gave it.
    #[serde(alias = "name")]
    pub tool: String,
    #[serde(default, alias = "args", alias = "input")]
    pub arguments: Value,
}
