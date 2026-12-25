//! Arguments of the `animation` tool, with the descriptions agents see in its schema. They are short on purpose: how a
//! program is written is what `help` answers.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
#[serde(rename_all = "snake_case")]
pub enum AnimationAction {
    Help,
    Make,
    Change,
    Look,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
#[serde(deny_unknown_fields)]
pub struct CodeEdit {
    /// In the code once.
    pub old: String,
    pub new: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct AnimationArgs {
    pub action: AnimationAction,
    /// Its file.
    pub path: Option<String>,
    pub title: Option<String>,
    /// For people who cannot see it.
    pub description: Option<String>,
    pub code: Option<String>,
    #[serde(default)]
    pub edits: Vec<CodeEdit>,
    /// To replace `code`: the `hash` you read.
    pub base: Option<String>,
    /// All: {name, kind: text|number|table|picture, value|asset}.
    pub inputs: Option<Vec<Map<String, Value>>>,
    /// Where it goes: a page.
    pub page: Option<String>,
    /// A heading of it.
    pub under: Option<String>,
    /// Or a deck.
    pub deck: Option<String>,
    /// Id or number.
    pub slide: Option<String>,
    /// Box, start, steps...: see help.
    pub on_slide: Option<Map<String, Value>>,
    /// look: one step, from 1.
    pub step: Option<u32>,
    /// Seconds.
    pub time: Option<f64>,
    /// help: its name.
    pub example: Option<String>,
    pub reason: Option<String>,
}
