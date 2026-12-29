//! How much of a file's text an agent takes out, for the limit on that share
//! (`max_removed_fraction`). A change is weighed by itself and together with
//! what agents took out of the same file in the last ten minutes, or a page
//! could be emptied a section at a time with no call over the limit.
//!
//! What the file held before that is read from History, which names who made
//! each change: a new session, another process or a file renamed on the way
//! changes nothing about it. It starts again where a person comes in: with an
//! edit of theirs, a proposal they accepted, and what a session did while they
//! trusted it or let it work on its own. The agent's own text (in a file it
//! made, or added to one) is its to change. A vault without history has no
//! earlier text to weigh against: there a change is weighed by itself.
//!
//! A new LaTeX document that still is its template, letter for letter, holds
//! nothing anybody wrote: filling it takes nothing out.

use std::collections::BTreeSet;

use super::Kasten;
use super::agent::WINDOW_MS;
use crate::agent::{AgentOp, Session, is_own_name};
use crate::diff::removed_fraction;
use crate::error::Result;
use crate::frontmatter::split;
use crate::history::{CommitInfo, Want};
use crate::latex::Template;
use crate::pages;
use crate::sections::{append_under, replace_section};
use crate::time::Instant;

/// The share of a file a change takes out, when it is over the limit.
pub(super) struct Removed {
    pub share: f64,
    pub limit: f64,
    /// With what agents took out before it, not by itself.
    pub together: bool,
}

pub(super) fn percent(fraction: f64) -> String {
    format!("{:.0}%", fraction * 100.0)
}

impl Removed {
    /// "Removes 58% of <what> (the limit is 40%)", or the same of all of it.
    pub(super) fn told(&self, what: &str) -> String {
        let (share, limit) = (percent(self.share), percent(self.limit));
        if self.together {
            format!(
                "With what was taken out in the last 10 minutes, this removes {share} of {what} (the limit is {limit})"
            )
        } else {
            format!("Removes {share} of {what} (the limit is {limit})")
        }
    }
}

/// The share of a page's text, by lines, that `new` no longer has. A line set
/// in a quote or a callout is still there.
pub(super) fn page_share(old: &str, new: &str) -> f64 {
    let lines = |text: &str| {
        let lines: Vec<&str> = split(text).body.lines().map(pages::plain).collect();
        lines.join("\n")
    };
    removed_fraction(&lines(old), &lines(new))
}

/// The page `text` as the changes to its text among `ops` leave it. One that
/// cannot be made is left out: the batch is refused for it as it runs.
fn after_all<'a>(text: &str, ops: impl Iterator<Item = &'a AgentOp>) -> String {
    let mut text = text.to_owned();
    for op in ops {
        let parts = split(&text);
        let body = match op {
            AgentOp::Append {
                markdown, heading, ..
            } => append_under(parts.body, markdown, heading.as_deref()),
            AgentOp::ReplaceSection {
                heading, markdown, ..
            } => replace_section(parts.body, heading, markdown),
            AgentOp::EditPage { steps, .. } => pages::edit_note(&text, steps).map(|e| e.body),
            _ => continue,
        };
        if let Ok(body) = body {
            text = format!("{}{body}", parts.prefix);
        }
    }
    text
}

impl Kasten {
    /// Whether making `after` of the file at `path`, which holds `now_holds`,
    /// takes out more of it than an agent may. `alone` is the share this
    /// change takes out by itself, and `share` says what a change from one
    /// text to another takes out.
    pub(super) fn removes_too_much(
        &self,
        session: &Session,
        path: &str,
        (now_holds, after): (&str, &str),
        alone: f64,
        share: impl Fn(&str, &str) -> f64,
        now: Instant,
    ) -> Result<Option<Removed>> {
        let limit = self.config().guardrails.max_removed_fraction;
        let over = |share: f64, together: bool| {
            (share > limit).then_some(Removed {
                share,
                limit,
                together,
            })
        };
        if alone <= 0.0 || Template::is_untouched(now_holds) {
            return Ok(None);
        }
        if alone > limit {
            return Ok(over(alone, false));
        }
        let Some(before) = self.before_agents(session, path, now_holds, now)? else {
            return Ok(None);
        };
        if Template::is_untouched(&before) {
            return Ok(None);
        }
        // Only a change that takes out more of what was there waits for it.
        let together = share(&before, after);
        Ok(if together > share(&before, now_holds) {
            over(together, true)
        } else {
            None
        })
    }

    /// The text of the file at `path` before the changes agents made to it, one
    /// after another up to now, in the last ten minutes. None when the last
    /// change to it was not an agent's, or when an agent made it.
    fn before_agents(
        &self,
        session: &Session,
        path: &str,
        now_holds: &str,
        now: Instant,
    ) -> Result<Option<String>> {
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        let since = now.millis.saturating_sub(WINDOW_MS);
        let want = [Want { path, known: None }];
        let Some(walk) = history.trails_since(&want, since)? else {
            return Ok(None);
        };
        let Some(trail) = walk.trails.first() else {
            return Ok(None);
        };
        // Typing or an outside edit that waits for its commit comes last.
        let committed = trail.head.map(|blob| history.blob_text(blob)).transpose()?;
        if committed.as_deref() != Some(now_holds) {
            return Ok(None);
        }
        let before = trail
            .steps
            .iter()
            .take_while(|step| self.goes_on(session, &step.commit, now))
            .last()
            .and_then(|step| step.before);
        before.map(|blob| history.blob_text(blob)).transpose()
    }

    /// Whether what `commit` took out counts together with what `session`
    /// takes out now. The agents from outside go on with each other's, since
    /// they name themselves; each session of the app's own counts by itself.
    fn goes_on(&self, session: &Session, commit: &CommitInfo, now: Instant) -> bool {
        let Some(client) = commit.author.strip_prefix("agent:") else {
            return false;
        };
        let a_person_allowed_it = commit.approved_by.is_some()
            || commit.mode.is_some()
            || commit
                .session
                .as_deref()
                .is_some_and(|id| self.trusted(id, now));
        let same = if is_own_name(&session.client) {
            commit.session.as_deref() == Some(session.id.as_str())
        } else {
            !is_own_name(client)
        };
        same && !a_person_allowed_it
    }

    /// Why a batch waits for what it takes out of a page: its changes to one
    /// page are weighed together, as they would be one after another.
    pub(super) fn batch_removes(
        &self,
        session: &Session,
        ops: &[AgentOp],
        now: Instant,
    ) -> Result<Option<String>> {
        if self.trusted(&session.id, now) {
            return Ok(None);
        }
        let on = |op: &AgentOp| match op {
            AgentOp::ReplaceSection { path, .. } | AgentOp::EditPage { path, .. } => {
                Some(path.clone())
            }
            _ => None,
        };
        for path in ops.iter().filter_map(on).collect::<BTreeSet<_>>() {
            let Ok(note) = self.vault.read(&path) else {
                continue;
            };
            let its = ops.iter().filter(|op| op.path() == Some(path.as_str()));
            let after = after_all(&note.text, its);
            let texts = (note.text.as_str(), after.as_str());
            let alone = page_share(texts.0, texts.1);
            if let Some(over) =
                self.removes_too_much(session, &path, texts, alone, page_share, now)?
            {
                let what = format!("the text of “{}”", note.meta.title);
                return Ok(Some(over.told(&what)));
            }
        }
        Ok(None)
    }
}
