//! Arguments of the `skills` tool, with the descriptions agents see in its schema.

use rmcp::schemars::JsonSchema;
use serde::Deserialize;

/// What the `skills` tool is asked to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(rename_all = "snake_case")]
pub enum SkillsKind {
    /// The active skills, styles and memory (filter with `skill_kind`, `for`).
    List,
    /// One skill's text and fields (needs `title`: its title or id).
    Read,
    /// Add a skill, or change the one with this title (needs `title`, `body`, and `skill_kind` for a new one).
    Save,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
#[serde(deny_unknown_fields)]
pub struct SkillsArgs {
    /// What to do.
    pub kind: SkillsKind,
    /// `read`, `save`: the skill's title (`read` takes its id too).
    pub title: Option<String>,
    /// `list`: only this kind. `save`: its kind (an old skill keeps its own when left out). One of skill, style, memory.
    pub skill_kind: Option<String>,
    /// What it is for, from pages, slides, boards, diagrams, any. `list`: skills for any of these (those for any come too). `save`: where it applies; an old skill keeps its own when left out, a new one is for any.
    #[serde(rename = "for")]
    pub for_: Option<Vec<String>>,
    /// Drafts are always left out.
    // Taken for the agents that learnt to send it; there is nothing left to choose.
    #[allow(dead_code)]
    pub active_only: Option<bool>,
    /// `save`: the skill's whole text, a few plain lines.
    pub body: Option<String>,
    /// `save`: active or draft (a new skill is active; an old one keeps its own).
    pub status: Option<String>,
    /// `save`: a [[link]] to a page, deck or board that shows it at work.
    pub example: Option<String>,
    /// `save`: when to use it, one line.
    pub when: Option<String>,
}
