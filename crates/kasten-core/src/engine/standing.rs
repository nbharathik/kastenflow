//! Saying how a project stands: one line under "Updates" on its page
//! (standing.rs) and the page's `health` to match, in one commit.

use serde::Serialize;

use super::projects::ProjectState;
use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::dates::is_real_day;
use crate::error::{Error, Result};
use crate::frontmatter::{join, set_key, split, still_readable};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::ops::eol_of;
use crate::props::{props_of, set_props};
use crate::standing::{self, StandingInput};
use crate::time::Instant;

/// A sentence that was just written down.
#[derive(Debug, Clone, Serialize)]
pub struct StandingSaved {
    pub note: NoteFile,
    /// The one commit, for Undo; none when nothing changed or in a vault
    /// without history.
    pub commit: Option<String>,
}

fn health_change(input: &StandingInput) -> ProjectState {
    ProjectState {
        health: Some(Some(standing::health_of(&input.state).to_owned())),
        ..ProjectState::default()
    }
}

fn checked(input: &StandingInput, day: &str) -> Result<StandingInput> {
    if !is_real_day(day) {
        return Err(Error::Invalid(format!(
            "Today is a day written YYYY-MM-DD, not “{day}”"
        )));
    }
    standing::checked(input)
}

impl Kasten {
    /// Whether `project_standing` would take this from an agent, without
    /// writing anything.
    pub(super) fn check_standing(
        &self,
        page: &str,
        input: &StandingInput,
        day: &str,
    ) -> Result<()> {
        let input = checked(input, day)?;
        self.check_project_state(page, &health_change(&input))?;
        let text = self.vault.read(page)?.text;
        standing::add(split(&text).body, &input, day, eol_of(&text)).map(|_| ())
    }

    /// Writes how the project whose page is `page` stands: a line `- <day>
    /// <state>: <sentence>` as the newest under "Updates" (made at the end of
    /// the page when there is none), and the health to match. Everything else
    /// on the page stays as it is. Saying what the newest line says already
    /// writes nothing.
    pub fn project_standing(
        &self,
        actor: &Actor,
        page: &str,
        input: &StandingInput,
        day: &str,
        now: Instant,
    ) -> Result<StandingSaved> {
        let input = checked(input, day)?;
        let changes = self
            .checked_state(actor, page, &health_change(&input), day)?
            .changes;
        let (note, commit) =
            self.apply_committing(actor, "project_standing", false, now.millis, &[], |vault| {
                let current = vault.read(page)?;
                let eol = eol_of(&current.text);
                let parts = split(&current.text);
                let said = standing::newest(parts.body).is_some_and(|newest| {
                    newest.day.as_deref() == Some(day)
                        && newest.state.as_deref() == Some(input.state.as_str())
                        && newest.text == input.text
                });
                let existing = props_of(parts.prefix);
                if said
                    && changes
                        .iter()
                        .all(|(key, value)| existing.get(key) == Some(value))
                {
                    return Ok(Change {
                        message: String::new(),
                        paths: vec![],
                        value: current,
                    });
                }
                let body = if said {
                    parts.body.to_owned()
                } else {
                    standing::add(parts.body, &input, day, eol)?
                };
                let prefix = set_props(parts.prefix, &changes, eol)?;
                let prefix = set_key(&prefix, "updated", Some(&now.stamp()), eol);
                still_readable(parts.prefix, &prefix)?;
                write_atomic(&vault.path_of(page)?, join(&prefix, &body, eol).as_bytes())?;
                Ok(Change {
                    message: format!("project: {} — {}", current.meta.title, input.state),
                    paths: vec![page.to_owned()],
                    value: vault.read(page)?,
                })
            })?;
        Ok(StandingSaved { note, commit })
    }
}
