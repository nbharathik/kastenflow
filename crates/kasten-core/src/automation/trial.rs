//! "Try it now": what an automation would do, with nothing kept of it.

use serde::Serialize;

use super::prompt::{prompt_of, told_of};
use super::steps::{notes_of, ops};
use super::{Draft, When};
use crate::Kasten;
use crate::agent::{ChangeSet, Session};
use crate::error::Result;
use crate::note::NoteMeta;
use crate::time::Instant;

/// What an automation would do now.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TrialPlan {
    pub words: Vec<String>,
    /// What the app's own steps would change: in memory alone, never kept.
    pub set: ChangeSet,
    /// What the agent would be asked; no agent was.
    pub prompt: Option<String>,
    /// The notes it was tried on.
    pub notes: Vec<String>,
}

/// What the automation would do now. No agent is asked, and nothing is kept:
/// neither a set nor a proposal.
pub fn try_out(kasten: &Kasten, draft: &Draft, now: Instant) -> Result<TrialPlan> {
    let notes = example_of(kasten, draft)?;
    let session = Session::named(&format!("automation: {}", draft.title), now);
    let mut set = kasten.begin_changes(&session, now);
    let needs_one = matches!(draft.when, When::Capture | When::Tag { .. });
    if needs_one && notes.is_empty() {
        return Ok(TrialPlan {
            words: vec!["There is no note to try it on yet".to_owned()],
            set,
            prompt: None,
            notes,
        });
    }
    let planned = ops(kasten, draft, &notes, now)?;
    let mut words = planned.words;
    let mut waits = 0;
    for op in &planned.ops {
        if kasten.stage_in_memory(&mut set, op, now)?.is_some() {
            waits += 1;
        }
    }
    if waits > 0 && !draft.without_review {
        words.push("A move is not shown here: it waits in Review by itself".to_owned());
    }
    let prompt = match draft.asks() {
        Some(_) => told_of(kasten, &notes_of(kasten, &notes)?)
            .map(|shown| prompt_of(draft, &shown, &now.day())),
        None => None,
    };
    Ok(TrialPlan {
        words,
        set,
        prompt,
        notes,
    })
}

/// The newest note that could have started it.
fn example_of(kasten: &Kasten, draft: &Draft) -> Result<Vec<String>> {
    let fits = |note: &NoteMeta| match &draft.when {
        When::Capture => note.path.starts_with("inbox/"),
        When::Tag { tag } => {
            let tag = tag.trim_start_matches('#');
            note.kind != "template" && note.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
        }
        When::Time { .. } | When::Button => false,
    };
    let newest = kasten
        .list()?
        .into_iter()
        .filter(fits)
        .max_by_key(|note| note.modified);
    Ok(newest.into_iter().map(|note| note.path).collect())
}
