//! The steps of an automation whose file says they need no look: written as
//! one commit, approved by the person's own setting, all of them or none.

use super::Kasten;
use super::batch_apply::Guard;
use crate::agent::{AgentOp, Session};
use crate::error::Result;
use crate::history::Actor;
use crate::time::Instant;

/// Who the history says approved it.
const APPROVED_BY: &str = "the automation's own setting";

impl Kasten {
    /// Whether agents, and so automations, may not write the note at `path`:
    /// it is locked, a template, or cannot be read.
    pub(crate) fn closed_to_agents(&self, path: &str) -> bool {
        self.writable(path).is_err()
    }

    /// Runs `ops` as one batch for `session`: the notes they were about, and
    /// the commit (none when nothing needed writing). The guardrails that no
    /// approval lifts are weighed for each under the write lock.
    pub(crate) fn run_steps(
        &self,
        session: &Session,
        ops: &[AgentOp],
        label: &str,
        now: Instant,
    ) -> Result<(Vec<String>, Option<String>)> {
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let actor = Actor::Approved {
            client: session.client.clone(),
            session: session.id.clone(),
            by: APPROVED_BY.to_owned(),
        };
        let (value, commit) = self.run_batch(&actor, ops, now, Guard::Agent, Some(label))?;
        if commit.is_none() {
            return Ok((Vec::new(), None));
        }
        let mut paths: Vec<String> = value["results"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|made| made["path"].as_str())
            .map(str::to_owned)
            .collect();
        paths.sort();
        paths.dedup();
        Ok((paths, commit))
    }
}
