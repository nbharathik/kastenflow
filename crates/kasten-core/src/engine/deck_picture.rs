//! A change to a deck that brings a file of its own: an animation an agent
//! wrote goes to `assets/` and onto a slide. The two are one commit, so one
//! undo takes both back, and the change is weighed (the agent's mode, the
//! limits, the review) before the file is written: a refused one leaves
//! nothing behind. A change that waits for review keeps the file at once, as
//! every agent's picture is, since the proposal names it.

use serde_json::json;

use super::agent::Outcome;
use super::asset_add::{keep, prepare};
use super::deck_agent::{applied, one_line, op_name, text_to_write, title_or_name};
use super::deck_limits::slides_taken_out;
use super::{Change, Kasten};
use crate::agent::{AgentOp, Session};
use crate::assets::NewAsset;
use crate::deck;
use crate::error::{Error, Result};
use crate::policy::Decision;
use crate::time::Instant;

impl Kasten {
    /// Runs the deck edit `edit` makes for a new file of `assets/`, `picture`
    /// (its name and bytes). `edit` is given where the file is kept, and is
    /// asked again if that is not where it was going to be.
    pub fn agent_edit_deck_with(
        &self,
        session: &Session,
        picture: (&str, &[u8]),
        edit: impl Fn(&str) -> AgentOp,
        now: Instant,
    ) -> Result<Outcome> {
        self.in_agent_turn(|| self.edit_deck_with(session, picture, &edit, now))
    }

    /// `agent_edit_deck_with`, in the agent's turn.
    fn edit_deck_with(
        &self,
        session: &Session,
        (name, bytes): (&str, &[u8]),
        edit: &dyn Fn(&str) -> AgentOp,
        now: Instant,
    ) -> Result<Outcome> {
        let actor = session.actor();
        let meta = NewAsset::default();
        let picture = prepare(&actor, name, bytes, &meta)?;
        let planned = match picture.already_in(&self.vault) {
            Some(path) => path,
            None => picture.planned_path(&self.vault, &Default::default())?,
        };
        let how = match self.decide(session, &edit(&planned), now)? {
            Decision::Refuse(err) => return Err(err),
            Decision::Propose(reason) => {
                self.room_to_propose(session)?;
                let kept = self.add_asset(&actor, name, bytes, &meta, now)?;
                return self.hold_for_review(session, &edit(&kept.path), reason, now);
            }
            Decision::Commit(how) => how,
        };
        let _autonomous = self.autonomous_scope(session, how, now)?;
        let AgentOp::EditDeck { tool, .. } = edit(&planned) else {
            return Err(Error::Invalid(
                "Only an edit of a deck can bring a file".into(),
            ));
        };
        let op = op_name(&tool, "edit_deck");
        let result = self.apply(&actor, &op, false, now.millis, |vault| {
            let mut allowance = self.allowance(&actor, now);
            let kept = keep(vault, &picture, now, &mut |name, len| {
                allowance
                    .as_mut()
                    .map_or(Ok(()), |room| room.take(name, len))
            })?;
            let mut undo = kept.undo;
            let made = (|| {
                let AgentOp::EditDeck {
                    path,
                    summary,
                    base,
                    text,
                    marked,
                    ..
                } = edit(&kept.added.path)
                else {
                    return Err(Error::Invalid("Only an edit of a deck can bring a file".into()));
                };
                let before = deck::read_deck(vault, &path)?.text;
                let written = text_to_write(&actor, &text, marked.as_deref());
                let after = applied(&base, written, &before)?;
                deck::check_structure(&after)?;
                let file = vault.file_of(&path, &[".deck"])?;
                undo.write(&file, after.as_bytes(), Some(before.clone().into_bytes()))?;
                let took = slides_taken_out(&op, &before, &after);
                let title = title_or_name(&after, &path);
                let what = one_line(&summary);
                let message = if what.is_empty() {
                    format!("deck: edit {title}")
                } else {
                    format!("deck: edit {title} § {what}")
                };
                Ok((deck::read_deck(vault, &path)?, took, message))
            })();
            let (deck, took, message) = match made {
                Ok(made) => made,
                Err(err) => {
                    undo.put_back();
                    return Err(err);
                }
            };
            self.count_slides_taken_out(&actor, took, now);
            if let Some(room) = &allowance {
                self.count_pictures(&actor, room, now);
            }
            let mut paths = kept.paths;
            paths.push(deck.path.clone());
            Ok(Change {
                message,
                paths,
                value: json!({ "path": deck.path, "hash": deck.hash, "changed": true, "picture": kept.added.path }),
            })
        })?;
        Ok(Outcome::Done { result })
    }
}
