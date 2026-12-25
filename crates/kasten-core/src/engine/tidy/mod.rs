//! What the rules find to tidy in a project, as a plan (crate::plan).

use super::Kasten;
use crate::error::Result;
use crate::plan::Plan;

impl Kasten {
    /// A plan of what the rules find in the project whose folder is
    /// `project`. Reads only; no agent has a part in it.
    pub fn tidy_project(&self, project: &str) -> Result<Plan> {
        Ok(Plan {
            project: project.to_owned(),
            ..Plan::default()
        })
    }
}
