//! Staging the ops on animations. A new one is held as the pictures of a set
//! are, and its place on a page or a slide is staged with it; a change is made
//! to the file as the set leaves it. Nothing reaches `assets/` until the set is
//! applied.

use serde_json::Value;
use slides_assets::sha256_hex;

use super::super::Kasten;
use super::super::animation_agent::{edited, name_for, new_file, placed_at, told};
use super::super::animations::{doc, title_in};
use super::plan::Planned;
use super::plan_files::held_name;
use crate::agent::{AgentOp, ChangeSet, FileKind};
use crate::animation::AnimationDoc;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::time::Instant;

impl Kasten {
    /// Stages an op on an animation, or None for an op that is not one.
    pub(super) fn plan_animation_op(
        &self,
        set: &mut ChangeSet,
        op: &AgentOp,
        now: Instant,
    ) -> Result<Option<Planned>> {
        Ok(match op {
            AgentOp::MakeAnimation { asset, place, .. } => {
                Some(self.plan_new_animation(set, op, asset, place.as_deref(), now)?)
            }
            AgentOp::EditAnimation { path, .. } => Some(self.plan_animation_edit(set, op, path)?),
            _ => None,
        })
    }

    fn plan_new_animation(
        &self,
        set: &mut ChangeSet,
        op: &AgentOp,
        asset: &str,
        place: Option<&AgentOp>,
        now: Instant,
    ) -> Result<Planned> {
        let (text, title) = new_file(op)?;
        let actor = Actor::Agent {
            client: set.client.clone(),
            session: set.session.clone(),
        };
        let (path, _) = self.hold_asset(set, &actor, &name_for(&title), text.as_bytes(), now)?;
        let mut paths = vec![path.clone()];
        let mut result = told(&path, &text)?;
        if let Some(place) = place {
            match self.plan_op(set, &placed_at(place, asset, &path), now)? {
                Planned::Staged { paths: more, .. } => {
                    result["in"] = place.path().map_or(Value::Null, Value::from);
                    paths.extend(more);
                }
                // The set is the caller's copy: what it holds so far goes with it.
                Planned::Review(reason) => return Ok(Planned::Review(reason)),
            }
        }
        Ok(Planned::Staged {
            paths,
            result,
            summary: self.animation_words(op, &title),
        })
    }

    fn plan_animation_edit(
        &self,
        set: &mut ChangeSet,
        op: &AgentOp,
        path: &str,
    ) -> Result<Planned> {
        let before = self.animation_in(set, path)?.text;
        let after = edited(&before, op)?;
        let mut result = told(path, &after)?;
        result["changed"] = Value::from(after != before);
        let summary = self.animation_words(op, &title_in(path, &before));
        if after == before {
            return Ok(Planned::Staged {
                paths: Vec::new(),
                result,
                summary,
            });
        }
        let sha = sha256_hex(after.as_bytes());
        let file = held_name(&sha, "animation.svg");
        if set.asset_at(path).is_some() {
            self.hold_bytes(set, &file, after.as_bytes())?;
            for held in set.assets.iter_mut().filter(|a| a.provisional == path) {
                held.file = file.clone();
                held.sha256 = sha.clone();
                held.bytes = after.len() as u64;
            }
        } else {
            let (_, base) = self.starting_from(set, path, FileKind::Animation)?;
            self.put_text(set, path, FileKind::Animation, base, after)?;
        }
        Ok(Planned::Staged {
            paths: vec![path.to_owned()],
            result,
            summary,
        })
    }

    /// `animation`, through the set: one it made or changed is as it leaves it.
    pub fn animation_in(&self, set: &ChangeSet, path: &str) -> Result<AnimationDoc> {
        if let Some(text) = set.text_of(path) {
            return doc(path, text.to_owned());
        }
        match self.staged_asset_bytes(set, path)? {
            Some(bytes) => {
                let text = String::from_utf8(bytes)
                    .map_err(|_| Error::Invalid(format!("{path} is not UTF-8 text")))?;
                doc(path, text)
            }
            None => self.animation(path),
        }
    }
}
