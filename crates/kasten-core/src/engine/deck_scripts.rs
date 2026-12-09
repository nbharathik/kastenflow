//! Scripts and notes saved beside a deck, in the engine (`deck/scripts.rs`): reading the folder, and the writes of a
//! person (`deck_script_write`) and of an agent (`AgentOp::DeckScript`, through the modes, the review and the
//! refusals like every agent op). Each write is one commit that Undo takes back; the old text stays in the history.
//! Nothing here deletes a file.

use serde_json::{Value, json};

use super::review::Preview;
use super::{Change, Kasten};
use crate::agent::{AgentOp, Target};
use crate::deck::{self, ScriptFile, ScriptWritten};
use crate::diff::unified;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::time::Instant;

impl Kasten {
    /// The scripts and notes saved beside the deck at `deck`, by name; none when it has none yet.
    pub fn deck_scripts(&self, deck: &str) -> Result<Vec<ScriptFile>> {
        deck::list_scripts(&self.vault, deck)
    }

    /// Saves `text` as `file` of the deck's folder (`results.js`, `design.txt`, `resume.txt`), as a person does in
    /// the editor. `base` is the hash the file was read with: `Some("")` says it is new, `None` that the writer does
    /// not mind what is there. Agents save with `AgentOp::DeckScript` instead.
    pub fn deck_script_write(
        &self,
        actor: &Actor,
        deck: &str,
        file: &str,
        text: &str,
        base: Option<&str>,
        now: Instant,
    ) -> Result<ScriptWritten> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Agents save scripts with deck_script; this write is for a person".to_owned(),
            ));
        }
        self.deck_script_as(actor, deck, file, text, base, now)
    }

    /// Gives the deck at `to` a copy of the scripts folder of the deck at `from`, as a person does when a deck is
    /// duplicated: the copy's slides carry the marks of the scripts that made them, so it needs those scripts. Returns how
    /// many files were copied: none, and no commit, when `from` has no folder. A folder already at `to` is never written
    /// into (the copy is refused). One commit that Undo takes back; nothing is deleted. For a person: agents have no
    /// way to duplicate a deck.
    pub fn copy_deck_scripts(
        &self,
        actor: &Actor,
        from: &str,
        to: &str,
        now: Instant,
    ) -> Result<usize> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Copying a deck's scripts is a person's step of duplicating a deck".to_owned(),
            ));
        }
        self.apply(actor, "copy_deck_scripts", false, now.millis, |vault| {
            let mut done = crate::rollback::Rollback::default();
            let made = match deck::copy_scripts(vault, from, to, &mut done) {
                Ok(made) => made,
                Err(err) => {
                    done.put_back();
                    return Err(err);
                }
            };
            let title = deck::read_deck(vault, to)
                .map(|d| super::deck_agent::title_or_name(&d.text, to))
                .unwrap_or_else(|_| to.to_owned());
            Ok(Change {
                message: super::deck_agent::one_line(&format!("duplicate: scripts of {title}")),
                value: made.len(),
                paths: made,
            })
        })
    }

    /// `deck_script_write` for whoever the rules have let through.
    pub(super) fn deck_script_as(
        &self,
        actor: &Actor,
        deck: &str,
        file: &str,
        text: &str,
        base: Option<&str>,
        now: Instant,
    ) -> Result<ScriptWritten> {
        self.apply(actor, "deck_script", false, now.millis, |vault| {
            let written = deck::write_script(vault, deck, file, text, base)?;
            let title = deck::read_deck(vault, deck)
                .map(|d| super::deck_agent::title_or_name(&d.text, deck))
                .unwrap_or_else(|_| deck.to_owned());
            Ok(Change {
                message: super::deck_agent::one_line(&format!(
                    "deck script: save {file} of {title}"
                )),
                paths: if written.changed {
                    vec![written.path.clone()]
                } else {
                    Vec::new()
                },
                value: written,
            })
        })
    }

    /// What no mode or approval lifts for a saved script: a deck that is not there, a name or size the folder does
    /// not allow, a link, and a file that changed since it was read. Tried first, so an op that can never run is
    /// refused and never kept for review.
    pub(super) fn deck_script_refusals(&self, op: &AgentOp) -> Result<()> {
        let AgentOp::DeckScript {
            deck,
            file,
            content,
            base,
            ..
        } = op
        else {
            return Ok(());
        };
        deck::check_script_write(&self.vault, deck, file, content, Some(base.as_str()))?;
        Ok(())
    }

    /// What a reviewer sees of a saved script: the file before and after.
    pub(super) fn deck_script_preview(&self, op: &AgentOp) -> Result<Option<Preview>> {
        let AgentOp::DeckScript {
            deck,
            file,
            content,
            ..
        } = op
        else {
            return Ok(None);
        };
        let title = deck::read_deck(&self.vault, deck)
            .map(|d| super::deck_agent::title_or_name(&d.text, deck))
            .unwrap_or_else(|_| deck.clone());
        let before = deck::list_scripts(&self.vault, deck)
            .ok()
            .and_then(|all| all.into_iter().find(|f| f.name == *file))
            .map(|f| f.text);
        let words = match &before {
            None => format!("Save the new file {file} beside “{title}”"),
            Some(_) => format!("Rewrite the file {file} beside “{title}”"),
        };
        let name = format!("{deck}:{file}");
        let diff = format!(
            "{words}\n\n{}",
            unified(&name, before.as_deref().unwrap_or(""), content, 3)
        );
        Ok(Some(Preview {
            target: Some(Target {
                path: deck.clone(),
                title,
            }),
            before,
            after: Some(content.clone()),
            diff,
        }))
    }

    /// Runs a saved-script op as `actor`; what the agent is told comes back.
    pub(super) fn deck_script_execute(
        &self,
        actor: &Actor,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Value> {
        let AgentOp::DeckScript {
            deck,
            file,
            content,
            base,
            ..
        } = op
        else {
            return Err(Error::Invalid(format!(
                "{} is not a saved-script op",
                op.name()
            )));
        };
        let written = self.deck_script_as(actor, deck, file, content, Some(base.as_str()), now)?;
        let status = if !written.changed {
            "unchanged"
        } else if written.created {
            "created"
        } else {
            "saved"
        };
        Ok(json!({ "deck": deck, "file": file, "status": status, "hash": written.hash }))
    }
}
