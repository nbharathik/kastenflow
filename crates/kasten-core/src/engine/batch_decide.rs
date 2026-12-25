//! Deciding a batch: every change is checked against the vault as it is
//! now (nothing is written), the way a single change is. One refusal refuses
//! the whole batch, naming the change; the worst class among the changes, and
//! the strictest mode among the projects they touch, decide whether the batch
//! is made at once or waits, as a whole, for review.

use std::collections::BTreeSet;

use super::Kasten;
use super::agent::WINDOW_MS;
use super::review::Preview;
use crate::agent::{AgentOp, Session};
use crate::batch::{self, refused};
use crate::error::Result;
use crate::policy::{self, Decision, OpClass};
use crate::time::Instant;

impl Kasten {
    /// What to do with a batch: refuse it, keep it for review, or make it.
    pub(super) fn decide_batch(
        &self,
        session: &Session,
        ops: &[AgentOp],
        now: Instant,
    ) -> Result<Decision> {
        if let Err(err) = batch::check_shape(ops) {
            return Ok(Decision::Refuse(err));
        }
        let total = ops.len();
        let mut classes = Vec::with_capacity(total + 1);
        let mut projects = Vec::new();
        for (index, op) in ops.iter().enumerate() {
            let class = self
                .refusals(op)
                .and_then(|()| self.batch_rules(op))
                .and_then(|()| self.op_class(session, op, now));
            match class {
                Ok(class) => classes.push(class),
                Err(err) => return Ok(Decision::Refuse(refused(index, total, op, &err))),
            }
            match self.touched_projects(op) {
                Ok(more) => projects.extend(more),
                Err(err) => return Ok(Decision::Refuse(refused(index, total, op, &err))),
            }
        }
        // Each change was weighed alone; together they may be more than a
        // session is let change in ten minutes, or take out of one page.
        match self.batch_notes_limit(session, ops, now) {
            Ok(Some(why)) => classes.push(OpClass::Soft(why)),
            Ok(None) => {}
            Err(err) => return Ok(Decision::Refuse(err)),
        }
        match self.batch_trash_limit(session, ops, now) {
            Ok(Some(why)) => classes.push(OpClass::Soft(why)),
            Ok(None) => {}
            Err(err) => return Ok(Decision::Refuse(err)),
        }
        match self.batch_removes(session, ops, now) {
            Ok(Some(why)) => classes.push(OpClass::Soft(why)),
            Ok(None) => {}
            Err(err) => return Ok(Decision::Refuse(err)),
        }
        projects.extend(self.floor_of(session));
        let mode = self.mode_for(session, &projects, now);
        Ok(policy::decide(mode, batch::worst(classes)))
    }

    /// What a reviewer sees of a batch: each change in turn, as it would be
    /// shown alone, under what the batch is.
    pub(super) fn batch_preview(&self, ops: &[AgentOp]) -> Preview {
        let total = ops.len();
        let mut diff = format!("A batch of {total} changes: {}\n", batch::describe(ops));
        for (index, op) in ops.iter().enumerate() {
            let shown = match self.preview(op) {
                Ok(preview) if preview.diff.is_empty() => String::new(),
                Ok(preview) => preview.diff,
                Err(err) => format!("(not shown: {err})"),
            };
            diff.push_str(&format!(
                "\n{}\n{shown}\n",
                batch::position(index, total, op)
            ));
        }
        Preview {
            target: None,
            before: None,
            after: None,
            diff,
        }
    }

    /// The limit on notes sent to the trash, counted over the whole batch:
    /// what its merges send there together.
    fn batch_trash_limit(
        &self,
        session: &Session,
        ops: &[AgentOp],
        now: Instant,
    ) -> Result<Option<String>> {
        let going = ops.iter().map(|op| match op {
            AgentOp::MergeNotes { from, .. } => from.len(),
            _ => 0,
        });
        let going: usize = going.sum();
        if going == 0 || self.trusted(&session.id, now) {
            return Ok(None);
        }
        self.trash_limit(session, going, "This batch moves", now)
    }

    /// The limit on notes changed in ten minutes, counted over the whole
    /// batch: the notes it touches that the session has not changed lately,
    /// and the ones it makes.
    fn batch_notes_limit(
        &self,
        session: &Session,
        ops: &[AgentOp],
        now: Instant,
    ) -> Result<Option<String>> {
        if self.trusted(&session.id, now) {
            return Ok(None);
        }
        let mut touched: BTreeSet<String> = BTreeSet::new();
        let mut new = 0;
        for op in ops {
            let (paths, made) = self.touches(op)?;
            touched.extend(paths);
            new += made;
        }
        let max = self.config().guardrails.max_notes_per_session_10min;
        let over = self.over(session, max, now, |_, tally| {
            let recent = tally.recent(now.millis, WINDOW_MS);
            let fresh = touched.iter().filter(|p| !recent.contains(p.as_str()));
            (recent.len(), fresh.count() + new)
        });
        Ok(over.map(|over| {
            format!(
                "This batch changes {} notes at once, after {} in the last 10 minutes{} (the limit is {})",
                over.going,
                over.earlier,
                over.whose.by(),
                over.limit
            )
        }))
    }
}
