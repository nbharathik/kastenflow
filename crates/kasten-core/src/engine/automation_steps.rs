//! The steps of an automation whose file says they need no look: written as
//! one commit, approved by the person's own setting, all of them or none.

use super::Kasten;
use super::batch_apply::Guard;
use crate::agent::{AgentOp, Session};
use crate::error::Result;
use crate::history::Actor;
use crate::time::Instant;

/// Commits looked through for what a run wrote.
const LOOK_BACK: usize = 500;
/// Who the history says approved it.
const APPROVED_BY: &str = "the automation's own setting";

impl Kasten {
    /// Whether agents, and so automations, may not write the note at `path`:
    /// it is locked, a template, or cannot be read.
    pub(crate) fn closed_to_agents(&self, path: &str) -> bool {
        self.writable(path).is_err()
    }

    /// The files the runs' session `session` wrote, by the history; none when
    /// it has written nothing.
    pub(crate) fn written_by(&self, session: &str) -> Result<Option<Vec<String>>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        self.log(None, LOOK_BACK)?
            .iter()
            .find(|commit| {
                commit.session.as_deref() == Some(session)
                    && commit.op.as_deref() != Some("propose")
            })
            .map(|commit| history.changed_paths(&commit.id))
            .transpose()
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
