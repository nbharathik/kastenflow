//! The Studio ops of agents: a Studio made from a starter (`AgentOp::StudioCreate`) and a text file
//! of one written whole (`AgentOp::StudioWrite`). They go through `decide` like every agent op: the
//! project page's lock keeps agents out, Review holds them for the person, Balanced and Autonomous
//! let them through as ordinary writes that Undo takes back. The path, size and content rules are
//! those of the file ops (`studio`), tried first so an op that can never run is refused and never
//! kept for review. Nothing here deletes a file.

use serde_json::{Value, json};

use super::Kasten;
use super::agent_refusals::locked_for_agents;
use super::review::Preview;
use super::structure::project_title;
use crate::agent::{AgentOp, Session, Target};
use crate::diff::unified;
use crate::error::{Error, Result};
use crate::frontmatter::{split, yaml_ok};
use crate::history::Actor;
use crate::studio::{self, STARTERS};
use crate::time::Instant;

/// The project folder of the Studio page an op names.
fn folder_of(page: &str) -> Result<&str> {
    studio::folder_of_page(page).ok_or_else(|| {
        Error::Invalid(format!(
            "{page} is not a project page (projects/<name>/_project.md)"
        ))
    })
}

impl Kasten {
    /// What no mode or approval lifts for a Studio op: a project that is not a Studio, a locked
    /// page (a header that cannot be read counts as locked), and everything the file ops refuse.
    pub(super) fn studio_refusals(&self, op: &AgentOp) -> Result<()> {
        match op {
            AgentOp::StudioCreate { title, starter, .. } => {
                project_title(title)?;
                let id = starter
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("blank");
                if !STARTERS.iter().any(|(known, _, _)| *known == id) {
                    return Err(Error::Invalid(format!(
                        "There is no starter called “{id}”. The starters are: {}",
                        super::studio::starter_names()
                    )));
                }
                Ok(())
            }
            AgentOp::StudioWrite {
                page,
                path,
                content,
                base,
                ..
            } => {
                let folder = folder_of(page)?;
                let note = self.require_studio(folder)?;
                if locked_for_agents(&note) || !yaml_ok(split(&note.text).prefix) {
                    return Err(Error::Invalid(format!(
                        "“{}” is locked (or its header cannot be read): its files are read-only for agents. Ask the owner to unlock it",
                        note.meta.title
                    )));
                }
                studio::check_write(&self.vault, folder, path, content.as_bytes(), Some(base))?;
                Ok(())
            }
            _ => Ok(()),
        }
    }

    /// Keeps `value` under `key` in the Studio's own data (`data/<key>.json`), for the page of an
    /// approved Studio. It is the one Studio write no mode holds: the data is the page's own state,
    /// so a page in a Review project would otherwise answer "saved" and keep nothing, and each
    /// save would be a second proposal against the first one's hash. What stays: the manifest
    /// must say `"data": true`, a locked page is closed to it, the path and size rules of the file
    /// ops, one commit of the session that Undo takes back, and nothing is deleted.
    pub fn studio_data_set(
        &self,
        session: &Session,
        folder: &str,
        key: &str,
        value: &Value,
        now: Instant,
    ) -> Result<studio::StudioWritten> {
        let rel = studio::data_rel(key)?;
        let note = self.require_studio(folder)?;
        if locked_for_agents(&note) || !yaml_ok(split(&note.text).prefix) {
            return Err(Error::Invalid(format!(
                "“{}” is locked (or its header cannot be read): its data is read-only for agents. Ask the owner to unlock it",
                note.meta.title
            )));
        }
        let manifest = self.studio_manifest(folder)?;
        if !manifest.is_some_and(|m| m.data && m.validate().is_empty()) {
            return Err(Error::Invalid(
                "This Studio's manifest does not say \"data\": true, so it keeps no data."
                    .to_owned(),
            ));
        }
        let text = serde_json::to_string_pretty(value)
            .map_err(|e| Error::Invalid(format!("The value is not JSON: {e}")))?;
        let _turn = self
            .agent_turn
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        // A save replaces what is there: it is the page's whole value for the key.
        self.studio_write_as(&session.actor(), folder, &rel, text.as_bytes(), None, now)
    }

    /// What a reviewer sees of a Studio op: the file before and after, or the Studio to be made.
    pub(super) fn studio_op_preview(&self, op: &AgentOp) -> Result<Option<Preview>> {
        match op {
            AgentOp::StudioCreate { title, starter, .. } => {
                let id = starter.as_deref().unwrap_or("blank");
                Ok(Some(Preview {
                    target: None,
                    before: None,
                    after: None,
                    diff: format!(
                        "Make the Studio “{}” from the {id} starter: a project whose page an agent writes as web files, shown in KastenFlow as an app",
                        title.trim()
                    ),
                }))
            }
            AgentOp::StudioWrite {
                page,
                path,
                content,
                ..
            } => {
                let folder = folder_of(page)?;
                let title = self.vault.read(page)?.meta.title;
                let before = studio::read_bytes(&self.vault, folder, path)
                    .ok()
                    .and_then(|file| file.text().map(str::to_owned));
                let words = if before.is_some() {
                    format!("Rewrite the file {path} of the Studio “{title}”")
                } else {
                    format!("Make the file {path} of the Studio “{title}”")
                };
                let diff = format!(
                    "{words}\n\n{}",
                    unified(
                        &format!("{page}:{path}"),
                        before.as_deref().unwrap_or(""),
                        content,
                        3
                    )
                );
                Ok(Some(Preview {
                    target: Some(Target {
                        path: page.clone(),
                        title,
                    }),
                    before,
                    after: Some(content.clone()),
                    diff,
                }))
            }
            _ => Ok(None),
        }
    }

    /// Runs a Studio op as `actor`; what the agent is told comes back.
    pub(super) fn studio_execute(
        &self,
        actor: &Actor,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Value> {
        match op {
            AgentOp::StudioCreate { title, starter, .. } => {
                let made = self.studio_create_as(actor, title, starter.as_deref(), now)?;
                Ok(json!({
                    "status": "created",
                    "project": made.path,
                    "folder": made.folder,
                    "title": made.title,
                    "files": made
                        .files
                        .iter()
                        .map(|f| json!({ "path": f.rel, "hash": f.hash }))
                        .collect::<Vec<_>>(),
                }))
            }
            AgentOp::StudioWrite {
                page,
                path,
                content,
                base,
                ..
            } => {
                let folder = folder_of(page)?;
                let written = self.studio_write_as(
                    actor,
                    folder,
                    path,
                    content.as_bytes(),
                    Some(base.as_str()),
                    now,
                )?;
                let status = if !written.changed {
                    "unchanged"
                } else if written.created {
                    "created"
                } else {
                    "saved"
                };
                Ok(json!({
                    "page": page,
                    "path": path,
                    "status": status,
                    "hash": written.hash,
                }))
            }
            _ => Err(Error::Invalid(format!("{} is not a Studio op", op.name()))),
        }
    }
}
