//! A plan: many changes to the pages of a project, proposed together, for a
//! person to look through and tick. An agent proposes one (`organise_project`),
//! the rules of "Tidy this project" make one without any agent, and an
//! automation may hand one over: they all have this one shape.
//!
//! A plan changes nothing by itself. It is checked against the vault part by
//! part (what cannot be done is refused with the reason, the rest stands), and
//! what the person ticked is applied as one change that one undo takes back
//! (engine/plan_apply.rs).

mod names;
mod text;
pub(crate) mod together;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

pub(crate) use text::{Target, at_end, fix_links, lift_tasks, link_at_end, link_words};

/// The most changes one plan holds.
pub const MAX_CHANGES: usize = 300;
/// How a change names a page that an earlier change of the plan makes:
/// `new:<id of that change>`. A path never holds a colon.
pub const NEW: &str = "new:";

/// Several changes to a project, proposed together.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    /// The project's folder name.
    pub project: String,
    /// What the plan is after, in a sentence.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub changes: Vec<PlanChange>,
    /// The hash of each page the changes name, as it was when the plan was
    /// made: a page that changed since is not touched.
    #[serde(default)]
    pub seen: BTreeMap<String, String>,
}

/// One change of a plan, with a tick of its own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanChange {
    /// Names the change within its plan, such as `c3`.
    #[serde(default)]
    pub id: String,
    /// The reason, in a few words.
    #[serde(default)]
    pub why: String,
    /// The changes this one cannot do without, by id. What follows from the
    /// change itself (a page put inside a page the plan makes) is found, and
    /// need not be said.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub needs: Vec<String>,
    #[serde(flatten)]
    pub what: What,
}

/// What a change does. Pages are named by the path they have when the plan is
/// made, also after another change of the plan moved or renamed them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "snake_case")]
pub enum What {
    /// A new page, to gather others under.
    NewPage {
        title: String,
        /// The page it goes inside; none for the top of the project.
        #[serde(default)]
        parent: Option<String>,
        #[serde(default)]
        body: String,
    },
    /// To another project (its folder name), or to the library.
    Move {
        path: String,
        #[serde(default)]
        project: Option<String>,
    },
    Rename {
        path: String,
        title: String,
    },
    /// Inside another page, or, with no parent, to the top of the project.
    Nest {
        path: String,
        #[serde(default)]
        parent: Option<String>,
    },
    Tag {
        path: String,
        #[serde(default)]
        add: Vec<String>,
        #[serde(default)]
        remove: Vec<String>,
    },
    /// The text of `from` at the end of `into`; the pages at `from` go to the trash.
    Merge {
        into: String,
        from: Vec<String>,
    },
    /// Sections made sub-pages: those under `headings`, or every one at `level`.
    Split {
        path: String,
        #[serde(default)]
        headings: Vec<String>,
        #[serde(default)]
        level: Option<u8>,
    },
    /// To the trash: an empty page, or a second copy of a text.
    Trash {
        path: String,
    },
    /// A link from one page to another. Where `words` stand in the page they
    /// become the link; without them it is put at the end of the page.
    Link {
        path: String,
        to: String,
        #[serde(default)]
        words: Option<String>,
    },
    /// Every link in the page to `target`, which leads nowhere, goes to `to`.
    FixLink {
        path: String,
        target: String,
        to: String,
    },
    /// Open tasks (their words, as they stand) moved from one page to the end
    /// of another; a link to where they went stays.
    LiftTasks {
        path: String,
        tasks: Vec<String>,
        into: String,
    },
    /// How a page is laid out: the `layout` of its header, none for the usual one.
    Layout {
        path: String,
        #[serde(default)]
        layout: Option<String>,
    },
}

/// A plan as it stands against the vault now.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Checked {
    pub plan: Plan,
    /// One for each change of the plan, in its order.
    pub stands: Vec<Stand>,
    /// Pages of the project that are locked, and so left alone.
    pub locked: usize,
    /// Pages of the project that are kept from agents. Counted, never named.
    pub hidden: usize,
}

/// Whether one change can be made.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stand {
    pub id: String,
    /// Why it cannot be made, in a sentence; none when it can.
    pub refused: Option<String>,
    /// Every change this one needs, said or found, by id.
    pub needs: Vec<String>,
    /// The pages of this change that changed since the plan was made.
    pub changed: Vec<String>,
}

/// What applying a plan did.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Applied {
    /// The changes made, by id.
    pub made: Vec<String>,
    /// The ticked changes that were not made, and why.
    pub left: Vec<Left>,
    /// What went to the trash, by the title and the path each had.
    pub trashed: Vec<Trashed>,
    /// The one commit; `undo_commit` takes it back. None when nothing was made.
    pub commit: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Left {
    pub id: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Trashed {
    pub title: String,
    pub path: String,
}

/// A plan kept for the person to look through.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proposed {
    /// The proposal's id.
    pub proposal: String,
    /// The plan as it was kept, and what of it cannot be made.
    pub checked: Checked,
}

impl Plan {
    /// How much text an agent sends with a plan, for the size limit.
    pub fn bytes(&self) -> usize {
        self.changes
            .iter()
            .map(|change| serde_json::to_string(change).map_or(0, |text| text.len()))
            .sum::<usize>()
            + self.note.as_ref().map_or(0, String::len)
    }
}
