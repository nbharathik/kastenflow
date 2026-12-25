//! Safe mode: the agent works in a copy of the vault, and its changes come
//! back in one commit or not at all. Here the copy is made, looked at and
//! taken away; what the agent did in it is worked out in `copy_changes`,
//! weighed against the vault in `copy_weigh` and taken over in `copy_apply`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use super::super::Kasten;
use super::copy_weigh::shown_text;
use crate::config::{CONFIG_PATH, Config};
use crate::config_keys::AgentMode;
use crate::error::{Error, Result};
use crate::guard::files::{CONFIG, SETTINGS, for_copy};
use crate::guard::{CopyChange, CopyPick, CopyReport, GuardSession};
use crate::history::{History, is_copy};
use crate::time::Instant;

/// The vault's settings as the copy has them: without the backup's address,
/// so that nothing in the copy can send it there, and with agents' changes
/// made at once. The person looks at all of them before one comes back, and a
/// proposal would stay behind in the copy. Settings that do not read are left
/// out of the copy.
fn settings_for_copy(bytes: &[u8]) -> Option<Vec<u8>> {
    let mut config = Config::parse(bytes).ok()?;
    config.git.remote = None;
    let agents = config.agents.get_or_insert_default();
    agents.mode = Some(AgentMode::Autonomous);
    agents.until = None;
    agents.projects.clear();
    let yaml = serde_saphyr::to_string(&config).ok()?;
    let old = String::from_utf8_lossy(bytes);
    Some(crate::config_merge::merge(&old, &yaml)?.into_bytes())
}

/// Files by path with their bytes; None: not there.
type Files = Vec<(&'static str, Option<Vec<u8>>)>;

/// The files a copy has other bytes in than the commit `rev`, with those bytes
/// (None: the copy goes without the file): the vault's settings, and what the
/// files for agents say about editing, which in a copy an agent may.
pub(super) fn own_files(history: &History, rev: &str) -> Result<Files> {
    let mut out = Vec::new();
    for path in [CONFIG_PATH, SETTINGS, CONFIG] {
        let Some(held) = history.blob_at(rev, path)? else {
            continue;
        };
        let own = if path == CONFIG_PATH {
            settings_for_copy(&held)
        } else {
            let text = std::str::from_utf8(&held).ok();
            text.and_then(|text| for_copy(path, text))
                .map(String::into_bytes)
                .or_else(|| Some(held.clone()))
        };
        if own.as_ref() != Some(&held) {
            out.push((path, own));
        }
    }
    Ok(out)
}

/// The folder a session's copy is in, checked to be one the app made.
fn copy_folder(root: &Path, session: &GuardSession) -> Result<PathBuf> {
    let named = session
        .copy
        .as_deref()
        .ok_or_else(|| Error::Invalid("This session did not work in a copy".to_owned()))?;
    let folder = outside(root, Path::new(named))?;
    if !folder.is_dir() {
        return Err(Error::Invalid(
            "The copy the agent worked in is no longer there. The vault is as it was".to_owned(),
        ));
    }
    if !is_copy(&folder) {
        return Err(Error::Invalid(
            "The folder the agent worked in is not a copy KastenFlow made any more, so it was left alone"
                .to_owned(),
        ));
    }
    Ok(folder)
}

/// The real place of `folder`, when it is apart from the vault.
fn outside(root: &Path, folder: &Path) -> Result<PathBuf> {
    let root = crate::local_paths::resolve_root(root)?;
    let folder = crate::local_paths::resolve_root(folder)?;
    if folder.starts_with(&root) || root.starts_with(&folder) {
        return Err(Error::Invalid(
            "The copy has to be in a folder outside the vault".to_owned(),
        ));
    }
    Ok(folder)
}

/// Whether `folder` is there. It has to be empty then.
fn there_and_empty(folder: &Path) -> Result<bool> {
    if fs::symlink_metadata(folder).is_err() {
        return Ok(false);
    }
    if fs::read_dir(folder)?.next().is_some() {
        return Err(Error::Invalid(
            "The folder for the copy has files in it. The copy needs an empty one".to_owned(),
        ));
    }
    Ok(true)
}

impl Kasten {
    /// Makes a copy of the vault as it is now in `folder` (new or empty, outside the vault) for a session.
    /// Not while something is hidden from AI: the copy is the whole vault with its history, as plain files.
    pub(crate) fn make_copy(&self, folder: &Path) -> Result<()> {
        let history = self.history_or_err()?;
        if !self.veil().is_empty() {
            return Err(Error::Invalid(
                "Some of this vault is hidden from AI, and a copy would hand it to the agent. Show it to AI first, or let the agent work without a copy, through KastenFlow's tools".to_owned(),
            ));
        }
        let folder = outside(self.root(), folder)?;
        // The lock keeps history from being packed while its files are read.
        self.lock.hold(|| {
            let was_there = there_and_empty(&folder)?;
            let own = own_files(history, "HEAD")?;
            let made = history.copy_to(&folder, &own);
            if made.is_err() {
                // It was empty or not there, so all that is in it is ours.
                let _ = fs::remove_dir_all(&folder);
                if was_there {
                    let _ = fs::create_dir(&folder);
                }
            }
            made
        })
    }

    /// The session, when its copy waits for an answer, and the copy's folder.
    pub(super) fn waiting_copy(&self, session: &str) -> Result<(GuardSession, PathBuf)> {
        let session = self.guard_session(session)?;
        if session.copy_settled {
            return Err(Error::Invalid(
                "The changes in this copy were already taken over or let go".to_owned(),
            ));
        }
        let folder = copy_folder(self.root(), &session)?;
        Ok((session, folder))
    }

    /// What the agent changed in its copy so far.
    pub fn copy_report(&self, session: &str) -> Result<CopyReport> {
        let (session, folder) = self.waiting_copy(session)?;
        let mut changes = Vec::new();
        for found in self.changes_in_copy(&session, &folder)? {
            let weighed = self.weigh(&folder, found)?;
            let found = &weighed.found;
            changes.push(CopyChange {
                title: weighed.title(),
                before: shown_text(&found.path, weighed.base.as_deref()),
                after: shown_text(&found.path, weighed.after.as_deref()),
                conflict: weighed.conflict(),
                refused: weighed.refused(),
                what: found.what,
                path: found.path.clone(),
            });
        }
        Ok(CopyReport { session, changes })
    }

    /// Brings the copy's changes into the vault in one commit of the session's, or none of them.
    /// `picks` answers for the files both sides changed on the same lines; "mine" for any other
    /// file leaves the agent's change to it out.
    pub fn apply_copy(
        &self,
        session: &str,
        picks: &BTreeMap<String, CopyPick>,
        now: Instant,
    ) -> Result<Option<String>> {
        let (session, folder) = self.waiting_copy(session)?;
        let commit = self.take_over(&session, &folder, picks, now)?;
        self.copy_answered(&session, &folder)?;
        Ok(commit)
    }

    /// Lets the copy's changes go: the vault never had them. The folder is removed.
    pub fn discard_copy(&self, session: &str, _now: Instant) -> Result<GuardSession> {
        let session = self.guard_session(session)?;
        if session.copy.is_none() {
            return Err(Error::Invalid(
                "This session did not work in a copy".to_owned(),
            ));
        }
        if session.copy_settled {
            return Ok(session);
        }
        match copy_folder(self.root(), &session) {
            Ok(folder) => self.copy_answered(&session, &folder),
            // Gone already, or no longer ours to remove: left as it is.
            Err(_) => self.change_guard_session(&session.id, |s| s.copy_settled = true),
        }
    }

    /// The copy had its answer: it is noted, and the folder goes.
    fn copy_answered(&self, session: &GuardSession, folder: &Path) -> Result<GuardSession> {
        let settled = self.change_guard_session(&session.id, |s| s.copy_settled = true)?;
        // A file another program has open can keep the folder: it is only room on the disk.
        let _ = fs::remove_dir_all(folder);
        Ok(settled)
    }
}
