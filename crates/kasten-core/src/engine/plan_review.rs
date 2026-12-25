//! An agent's plan for a project: always kept for the person, who makes the
//! part of it they ticked (plan_apply.rs).

use super::Kasten;
use crate::agent::{AgentOp, Proposal, ProposalStatus, Session};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::plan::{Applied, Checked, Plan, Proposed};
use crate::policy::Decision;
use crate::time::Instant;

const WHY: &str = "A plan for a project always waits for you to tick what you want";

/// Why no op, accepted or not, makes a plan: only `accept_plan` and
/// `apply_plan` do, with what the person ticked.
pub(super) fn only_ticked() -> Error {
    Error::Invalid(
        "A plan is looked at and ticked in the app: open the project's plan from Review".to_owned(),
    )
}

/// Every change that stands, by id.
fn standing(checked: &Checked) -> Vec<String> {
    checked
        .stands
        .iter()
        .filter(|stand| stand.refused.is_none())
        .map(|stand| stand.id.clone())
        .collect()
}

/// The reasons, each once and only the first few, for an agent that has to
/// make another plan.
fn reasons<'a>(all: impl Iterator<Item = (&'a str, &'a str)>) -> String {
    const MOST: usize = 5;
    let all: Vec<String> = all.map(|(id, why)| format!("{id}: {why}")).collect();
    let more = all.len().saturating_sub(MOST);
    let mut text = all[..all.len().min(MOST)].join(". ");
    if more > 0 {
        text.push_str(&format!(". And {more} more"));
    }
    text
}

impl Kasten {
    /// Keeps `plan` for the person, in every mode. Refused only when no part
    /// of it can be made.
    pub fn propose_plan(&self, session: &Session, plan: Plan, now: Instant) -> Result<Proposed> {
        self.in_agent_turn(|| {
            let op = AgentOp::Organise { plan };
            self.refusals(&op)?;
            let AgentOp::Organise { plan } = op else {
                return Err(Error::Invalid("Not a plan".to_owned()));
            };
            let checked = self.worth_keeping(&plan)?;
            self.room_to_propose(session)?;
            let op = AgentOp::Organise {
                plan: checked.plan.clone(),
            };
            let proposal = self.propose(session, &op, WHY, now)?;
            Ok(Proposed { proposal, checked })
        })
    }

    /// The plan checked, when at least one change of it can be made.
    fn worth_keeping(&self, plan: &Plan) -> Result<Checked> {
        if plan.changes.is_empty() {
            return Err(Error::Invalid("The plan has no changes".to_owned()));
        }
        let checked = self.check_plan(plan)?;
        if standing(&checked).is_empty() {
            let why = checked
                .stands
                .iter()
                .filter_map(|s| Some((s.id.as_str(), s.refused.as_deref()?)));
            return Err(Error::Invalid(format!(
                "No change of this plan can be made. {}",
                reasons(why)
            )));
        }
        Ok(checked)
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
        // One decision at a time, as for any proposal.
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut proposal = Proposal::read(self.vault.root(), id)?;
        let AgentOp::Organise { plan } = &proposal.op else {
            return Err(Error::Invalid("This proposal is not a plan".to_owned()));
        };
        let actor = Actor::Approved {
            client: proposal.client.clone(),
            session: proposal.session.clone(),
            by: by.to_owned(),
        };
        let applied = self.apply_plan(&actor, plan, ticked, now)?;
        if !applied.made.is_empty() {
            proposal.status = ProposalStatus::Accepted;
            self.archive(&actor, proposal, by, "accept", now)?;
        }
        Ok(applied)
    }

    /// What no mode lifts: the project is there and the plan is not too long.
    /// What is wrong with a single change is told beside it, not here.
    pub(super) fn organise_refusals(&self, plan: &Plan) -> Result<()> {
        self.check_plan(&Plan {
            changes: Vec::new(),
            ..plan.clone()
        })?;
        Ok(())
    }

    pub(super) fn decide_organise(&self, op: &AgentOp, plan: &Plan) -> Result<Decision> {
        Ok(
            match self.refusals(op).and_then(|()| self.worth_keeping(plan)) {
                Ok(_) => Decision::Propose(WHY.to_owned()),
                Err(err) => Decision::Refuse(err),
            },
        )
    }

    /// The plan as it is kept: with the hash of every page it names, so that
    /// a page changed before the person looks is not touched.
    pub(super) fn organise_kept(&self, plan: &Plan) -> Result<AgentOp> {
        Ok(AgentOp::Organise {
            plan: self.check_plan(plan)?.plan,
        })
    }

    /// The plan in words: each change on a line, with its reason.
    pub(super) fn organise_words(&self, plan: &Plan) -> Result<String> {
        let view = self.plan_view()?;
        let titles = view.titles(self, &plan.changes);
        let mut out = format!(
            "A plan of {} changes for “{}”\n",
            plan.changes.len(),
            self.project_title(Some(&plan.project))
        );
        for change in &plan.changes {
            out.push_str(&format!("\n- {}", change.words(&titles)));
            if !change.why.trim().is_empty() {
                out.push_str(&format!(" ({})", change.why.trim()));
            }
        }
        Ok(out)
    }
}
