//! Taking over what an agent did in its copy: every change in one commit
//! signed with the agent's session, or none.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use super::super::{Change, Kasten};
use super::copy_changes::Found;
use super::copy_weigh::{Stand, Weighed, unusable};
use super::sessions::shown;
use crate::error::{Error, Result};
use crate::guard::{CopyPick, FileWhat, GuardSession};
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// One file to change, and what the vault has there now.
struct Step {
    found: Found,
    bytes: Option<Vec<u8>>,
    current: Option<Vec<u8>>,
    taken: Option<Vec<u8>>,
}

/// "a.md, b.md and 2 more", for a message.
fn naming(paths: &[String]) -> String {
    match paths.len() {
        0..=5 => paths.join(", "),
        n => format!("{} and {} more", paths[..5].join(", "), n - 5),
    }
}

/// The change as the person answered it: None when it is left out, an error
/// when their answer cannot be done.
fn answered(weighed: Weighed, pick: Option<CopyPick>) -> Result<Option<Step>> {
    let path = &weighed.found.path;
    let bytes = match (weighed.stand, pick) {
        (Stand::Refused | Stand::Same, _) | (_, Some(CopyPick::Mine)) => return Ok(None),
        (Stand::Clear(bytes), _) => bytes,
        (Stand::Both, _) => {
            if let Some(why) = weighed.after.as_deref().and_then(|b| unusable(path, b)) {
                return Err(Error::Invalid(format!(
                    "{path} cannot be used as the agent left it: {why}. Keep yours, or let the agent mend it first"
                )));
            }
            weighed.after
        }
    };
    Ok(Some(Step {
        bytes,
        current: weighed.current,
        taken: weighed.taken,
        found: weighed.found,
    }))
}

/// Takes the folders above `path` away as long as they are empty.
fn tidy_above(vault: &Vault, path: &str) {
    let Ok(file) = vault.tracked_file(path) else {
        return;
    };
    let mut dir = file.parent();
    while let Some(folder) = dir.filter(|d| *d != vault.root()) {
        // Only an empty folder goes.
        if fs::remove_dir(folder).is_err() {
            break;
        }
        dir = folder.parent();
    }
}

/// Makes the changes, noting each in `done`; answers the paths touched.
fn make(vault: &Vault, steps: &[Step], now: Instant, done: &mut Rollback) -> Result<Vec<String>> {
    let mut paths = Vec::new();
    let of = |what: FileWhat| steps.iter().filter(move |step| step.found.what == what);
    // What goes makes room first.
    let stamp = crate::trash::free_stamp(vault, now);
    for step in of(FileWhat::Deleted) {
        let path = &step.found.path;
        let there = format!(".trash/{stamp}/{path}");
        done.rename(&vault.tracked_file(path)?, &vault.tracked_file(&there)?)?;
        paths.extend([path.clone(), there]);
    }
    for step in of(FileWhat::Moved) {
        let (from, to) = (step.found.old_path(), &step.found.path);
        let (old, new) = (vault.tracked_file(from)?, vault.tracked_file(to)?);
        if let Some(taken) = &step.taken {
            crate::in_use::remove_file(&new)?;
            done.replaced(&new, taken.clone());
        }
        if step.current.is_some() {
            done.rename(&old, &new)?;
        }
        if let Some(bytes) = step.bytes.as_ref().filter(|_| step.bytes != step.current) {
            done.write(&new, bytes, step.current.clone())?;
        }
        paths.extend([from.to_owned(), to.clone()]);
    }
    for step in of(FileWhat::Edited).chain(of(FileWhat::Added)) {
        let path = &step.found.path;
        if let Some(bytes) = &step.bytes {
            done.write(&vault.tracked_file(path)?, bytes, step.current.clone())?;
            paths.push(path.clone());
        }
    }
    for step in of(FileWhat::Deleted).chain(of(FileWhat::Moved)) {
        tidy_above(vault, step.found.old_path());
    }
    Ok(paths)
}

/// The vault has to be able to give back every file that is replaced: history
/// holds it, and it is a file.
fn replaceable(kasten: &Kasten, steps: &[Step]) -> Result<()> {
    let mut there = Vec::new();
    for step in steps {
        let old = step.current.as_ref().map(|_| step.found.old_path());
        let new = step.taken.as_ref().map(|_| step.found.path.as_str());
        there.extend(old.into_iter().chain(new).map(str::to_owned));
    }
    let (held, mut others) = kasten.history_or_err()?.held(there)?;
    for path in held {
        if !kasten.vault.tracked_file(&path)?.is_file() {
            others.push(path);
        }
    }
    if others.is_empty() {
        return Ok(());
    }
    Err(Error::Invalid(format!(
        "History does not hold what your vault has at {}, so the agent's cannot take its place. Keep yours, or move it first",
        naming(&others)
    )))
}

impl Kasten {
    /// Takes the changes of the copy at `folder` over as `apply_copy` does;
    /// answers the commit, None when there was nothing to change.
    pub(super) fn take_over(
        &self,
        session: &GuardSession,
        folder: &Path,
        picks: &BTreeMap<String, CopyPick>,
        now: Instant,
    ) -> Result<Option<String>> {
        if self.unfinished_get_latest() {
            return Err(Error::Invalid(
                "Getting the latest from the backup is not finished. Finish that first".to_owned(),
            ));
        }
        // Anything typed or changed outside is committed first, so it stays
        // in history and is never part of this change.
        self.commit_edits()?;
        self.commit_external()?;
        let actor = if session.is_agent() {
            session.as_session().actor()
        } else {
            Actor::Human
        };
        let run = |vault: &Vault| {
            let (mut steps, mut open) = (Vec::new(), Vec::new());
            for found in self.changes_in_copy(session, folder)? {
                let weighed = self.weigh(folder, found)?;
                let pick = picks.get(&weighed.found.path).copied();
                if weighed.conflict() && pick.is_none() {
                    open.push(weighed.found.path);
                } else {
                    steps.extend(answered(weighed, pick)?);
                }
            }
            if !open.is_empty() {
                return Err(Error::Invalid(format!(
                    "You and the agent both changed {}. Pick yours or the agent's first",
                    naming(&open)
                )));
            }
            replaceable(self, &steps)?;
            let mut done = Rollback::default();
            match make(vault, &steps, now, &mut done) {
                Ok(paths) => Ok(Change {
                    value: (),
                    paths,
                    message: format!(
                        "copy: {} from {}",
                        match steps.len() {
                            1 => "1 change".to_owned(),
                            n => format!("{n} changes"),
                        },
                        shown(&session.client)
                    ),
                }),
                Err(err) => {
                    done.put_back();
                    Err(err)
                }
            }
        };
        let (_, commit) =
            self.apply_committing(&actor, "apply_copy", false, now.millis, &[], run)?;
        Ok(commit)
    }
}
