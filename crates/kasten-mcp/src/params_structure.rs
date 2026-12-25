//! Arguments of the structure tools, with the descriptions agents see in each
//! tool's schema.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SetParentArgs {
    /// The page to move: its id, title or vault path.
    pub note: String,
    /// The page to put it inside: its id, title or vault path. Null or left
    /// out takes it out of the page it is in.
    pub parent: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct ReorderChildrenArgs {
    /// The page whose sub-pages are put in order: its id, title or vault path.
    pub note: String,
    /// The sub-pages first to last (id, title or path). Others follow
    /// alphabetically; empty goes back to alphabetical.
    pub children: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct CreateProjectArgs {
    /// The project's title. It also names the project's folder.
    pub title: String,
    /// A way to start it, with pages and a whiteboard ready: `research`,
    /// `writing` or `presentation`. Leave out for an empty project.
    pub setup: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SaveProjectSetupArgs {
    /// The project to save: its title, its folder name under projects/, or the
    /// path of its page.
    pub project: String,
    /// The setup's name, short, on one line.
    pub name: String,
    /// Its file name (letters, digits, dashes); made from the name if left
    /// out; a taken one gets a number.
    pub slug: Option<String>,
    /// The starting pages, each by title or vault path; left out: the pages
    /// directly under the project's pages folder. A whiteboard, deck or
    /// diagram is kept only when its vault path is here too.
    pub pages: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SetProjectStateArgs {
    /// The project: its title, its folder name under projects/, or the path of
    /// its page.
    pub project: String,
    /// What to change, an object with any of: `status` (Active, Paused or
    /// Done), `health` (On track, At risk or Blocked), `nextAction` (a task
    /// note's id, title or path), `reviewed` and `reviewAfter` (days written
    /// YYYY-MM-DD). A key left out stays as it is; null takes it away.
    pub change: Value,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SetViewOrderArgs {
    /// The tag, with or without the #. It must have a schema with that view.
    pub tag: String,
    /// The view's name as `query_tag` lists it (`Table`, say).
    pub view: String,
    /// The rows first to last, each by id, title or vault path. Rows left out
    /// follow at the end; an empty list takes the order away. Used only while
    /// the view has no sort.
    pub rows: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct RenameTagArgs {
    /// The tag as it is now, with or without the #.
    pub tag: String,
    /// The name it gets: letters, digits, dashes, underscores and slashes. A
    /// tag there is already makes the two one.
    pub to: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SetTagViewsArgs {
    /// The tag, with or without the #. It must have a schema already.
    pub tag: String,
    /// The views, in order, each `{"name": "Pipeline", "type": "kanban", …}`
    /// with its type's settings (group_by, date, sort, …). They replace the
    /// views it showed; one left out is taken off, which waits for review. An
    /// unknown type is refused, naming the types there are.
    pub views: Vec<Value>,
}
