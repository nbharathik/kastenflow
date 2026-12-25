//! Arguments of the `widget` tool, with the descriptions agents see in its schema.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Map, Value};

/// What the `widget` tool is asked to do. `list` and `help` only read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(rename_all = "snake_case")]
pub enum WidgetAction {
    List,
    Add,
    Change,
    Remove,
    Help,
}

impl WidgetAction {
    /// Whether it leaves the page as it is.
    pub(crate) fn reads(self) -> bool {
        matches!(self, WidgetAction::List | WidgetAction::Help)
    }

    pub(crate) fn name(self) -> &'static str {
        match self {
            WidgetAction::List => "list",
            WidgetAction::Add => "add",
            WidgetAction::Change => "change",
            WidgetAction::Remove => "remove",
            WidgetAction::Help => "help",
        }
    }
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct WidgetArgs {
    pub action: WidgetAction,
    /// The page's id, title or path (not for `help`).
    pub note: Option<String>,
    /// `add`, or `change` of the whole: its lines, no fence.
    pub widget: Option<String>,
    /// `add`: at the end of this heading's section; else the page's end.
    pub under: Option<String>,
    /// `add`: after this block, {block, hash}.
    pub after: Option<Value>,
    /// Which widget: its title, id, or {block, hash} from `list`. Not needed when the page has one.
    pub block: Option<Value>,
    /// `change`: {setting: value}; null takes one out, a list makes several lines.
    pub set: Option<Map<String, Value>>,
    /// `set` on a part inside: its title, or its path such as [0, 1].
    pub part: Option<Value>,
    /// Why, for the person reviewing it.
    pub reason: Option<String>,
}
