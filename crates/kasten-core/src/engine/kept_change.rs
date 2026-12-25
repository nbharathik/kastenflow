//! The last change of many files in a vault without history, held in memory so
//! that it can still be taken back: there is no commit to undo, and two tags
//! that became one cannot be told apart from what the files say afterwards.
//! It goes back whole, and only while every file is as the change left it.

use std::fs;

use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

pub(super) struct KeptChange {
    id: String,
    done: Rollback,
    /// What each file it touched held afterwards; none for one that went.
    left: Vec<(String, Option<Vec<u8>>)>,
}

fn held(vault: &Vault, path: &str) -> Option<Vec<u8>> {
    fs::read(vault.root().join(path)).ok()
}

impl Kasten {
    /// Keeps the steps of a change just made, in place of the one kept before,
    /// and says what it is taken back by. None with history, which has the
    /// commit, and for an agent.
    pub(super) fn keep_change(
        &self,
        actor: &Actor,
        done: Rollback,
        paths: &[String],
        now: Instant,
    ) -> Option<String> {
        if self.history.get().is_some() || actor.is_agent() {
            return None;
        }
        let id = crate::ulid_at(now.millis);
        let left = paths
            .iter()
            .map(|path| (path.clone(), held(&self.vault, path)))
            .collect();
        let kept = KeptChange {
            id: id.clone(),
            done,
            left,
        };
        *self.kept() = Some(kept);
        Some(id)
    }

    fn kept(&self) -> std::sync::MutexGuard<'_, Option<KeptChange>> {
        self.kept_change
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Takes back the change kept under `id`: all of it, or nothing when a
    /// file changed since.
    pub fn undo_kept_change(&self, id: &str, now: Instant) -> Result<()> {
        self.apply(
            &Actor::Human,
            "undo_tag_change",
            false,
            now.millis,
            |vault| {
                let mut kept = self.kept();
                let Some(change) = kept.take_if(|k| k.id == id) else {
                    return Err(Error::Invalid("It can no longer be undone".to_owned()));
                };
                let changed =
                    |(path, left): &&(String, Option<Vec<u8>>)| held(vault, path) != *left;
                if let Some((path, _)) = change.left.iter().find(changed) {
                    let why = format!("Not undone: {path} changed since");
                    *kept = Some(change);
                    return Err(Error::Invalid(why));
                }
                change.done.put_back();
                // A file another program holds open could not be written.
                let stuck = |(path, left): &&(String, Option<Vec<u8>>)| held(vault, path) == *left;
                if let Some((path, _)) = change.left.iter().find(stuck) {
                    self.refresh_or_later(
                        &change
                            .left
                            .iter()
                            .map(|(p, _)| p.clone())
                            .collect::<Vec<_>>(),
                    );
                    return Err(Error::Invalid(format!(
                        "{path} could not be put back: another program may have it open"
                    )));
                }
                Ok(Change {
                    message: "tags: undo the last change".to_owned(),
                    paths: change.left.into_iter().map(|(path, _)| path).collect(),
                    value: (),
                })
            },
        )
    }
}
