//! Checking a plan for a project against the vault, and making the part of it
//! the person ticked as one change (crate::plan).

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::plan::{Applied, Checked, Plan};
use crate::time::Instant;

impl Kasten {
    /// What of `plan` can be made as the vault is now. Reads only. The plan
    /// comes back with an id for every change and the hash of every page it
    /// names that it did not have yet.
    pub fn check_plan(&self, plan: &Plan) -> Result<Checked> {
        let _ = plan;
        Err(Error::Invalid("Plans cannot be checked yet".to_owned()))
    }

    /// Makes the changes of `plan` whose ids are in `ticked`, as one commit
    /// that one undo takes back: all that can be made, or none if a step
    /// fails. `plan` is one `check_plan` gave. Only a person applies one, or
    /// accepts an agent's.
    pub fn apply_plan(
        &self,
        actor: &Actor,
        plan: &Plan,
        ticked: &[String],
        now: Instant,
    ) -> Result<Applied> {
        let _ = (actor, plan, ticked, now);
        Err(Error::Invalid("Plans cannot be applied yet".to_owned()))
    }
}
