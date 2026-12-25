//! An agent's plan for a project: always kept for the person, who makes the
//! part of it they ticked (plan_apply.rs).

use serde_json::Value;

use super::Kasten;
use crate::agent::Session;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::plan::{Applied, Plan, Proposed};
use crate::policy::Decision;
use crate::time::Instant;

const WHY: &str = "A plan for a project always waits for you to tick what you want";

impl Kasten {
    /// Keeps `plan` for the person, in every mode. Refused only when no part
    /// of it can be made.
    pub fn propose_plan(&self, session: &Session, plan: Plan, now: Instant) -> Result<Proposed> {
        let _ = (session, plan, now);
        Err(Error::Invalid("Plans cannot be proposed yet".to_owned()))
    }

    /// Makes the ticked changes of the plan in proposal `id`, as its agent's
    /// change approved by `by`. The proposal is decided with that, unless
    /// nothing could be made: then it still waits.
    pub fn accept_plan(
        &self,
        id: &str,
        ticked: &[String],
        by: &str,
        now: Instant,
    ) -> Result<Applied> {
        let _ = (id, ticked, by, now);
        Err(Error::Invalid("Plans cannot be accepted yet".to_owned()))
    }

    pub(super) fn organise_refusals(&self, _plan: &Plan) -> Result<()> {
        Ok(())
    }

    pub(super) fn decide_organise(&self, _plan: &Plan) -> Result<Decision> {
        Ok(Decision::Propose(WHY.to_owned()))
    }

    pub(super) fn organise_words(&self, _plan: &Plan) -> String {
        String::new()
    }

    pub(super) fn organise_execute(
        &self,
        _actor: &Actor,
        _plan: &Plan,
        _now: Instant,
    ) -> Result<Value> {
        Err(Error::Invalid("Plans cannot be applied yet".to_owned()))
    }
}
