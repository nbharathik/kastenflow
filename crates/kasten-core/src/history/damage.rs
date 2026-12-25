//! What is known to be damaged in a history, and what the person is told of
//! it: what was written again, what is lost, and what keeps it from going on.

use std::collections::BTreeSet;
use std::time::Instant;

use super::History;
use crate::error::{Error, Result};

/// What is known to be damaged in this history, or was.
#[derive(Debug, Default)]
pub(super) struct Damage {
    /// The files and folders a part of which was written again.
    pub(super) mended: BTreeSet<String>,
    /// The files of which one version is lost.
    pub(super) lost: BTreeSet<String>,
    /// Why no entry can be made.
    pub(super) stuck: Option<String>,
    /// Why nothing can be sent to a backup.
    pub(super) unsendable: Option<String>,
    /// A list of folders of the newest entry could not be read. The next
    /// entry may not need it, so nothing else would tell.
    pub(super) folders: bool,
    /// When a look last found nothing it could put right.
    pub(super) looked: Option<Instant>,
}

/// The first few of `names`, for a sentence.
pub(super) fn listed(names: &BTreeSet<String>) -> String {
    let first: Vec<&str> = names.iter().take(3).map(String::as_str).collect();
    match names.len() {
        0..=3 => first.join(", "),
        n => format!("{} and {} more", first.join(", "), n - 3),
    }
}

impl History {
    pub(super) fn damage(&self) -> std::sync::MutexGuard<'_, Damage> {
        self.damage.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Notes whether that is why git could not tell what changed.
    pub(super) fn note_unread_folders(&self, repo: &git2::Repository) {
        let unread = super::heal::folders_read(repo).is_err();
        self.damage().folders = unread;
    }

    /// An error, once, when a list of folders could not be read: it is put
    /// right before the entry that follows.
    pub(super) fn folders_were_read(&self) -> Result<()> {
        if std::mem::take(&mut self.damage().folders) {
            return Err(Error::Git("a list of folders cannot be read".to_owned()));
        }
        Ok(())
    }

    /// An entry was made.
    pub(super) fn goes_on(&self) {
        let mut damage = self.damage();
        damage.stuck = None;
        damage.looked = None;
    }

    pub(super) fn is_stuck(&self, why: &str) {
        let mut damage = self.damage();
        damage.stuck = Some(format!("a part of it is damaged ({why})"));
        damage.looked = Some(Instant::now());
    }

    /// A backup took everything.
    pub(crate) fn was_sent(&self) {
        self.damage().unsendable = None;
    }

    /// Why this history cannot go on, as the rest of a sentence, and whether
    /// that keeps every new entry out or only the backup.
    pub(crate) fn trouble(&self) -> Option<(String, bool)> {
        let damage = self.damage();
        let off = damage.stuck.clone().map(|why| (why, true));
        off.or_else(|| damage.unsendable.clone().map(|why| (why, false)))
    }

    /// A sentence about what was put right, if anything was.
    pub(crate) fn was_mended(&self) -> Option<String> {
        let damage = self.damage();
        let mended = (!damage.mended.is_empty()).then(|| {
            format!(
                "A part of the history was damaged ({}) and was written again. The damaged one is kept in the vault's .git folder",
                listed(&damage.mended)
            )
        });
        let lost = (!damage.lost.is_empty()).then(|| {
            format!(
                "One version of {} in the history was damaged and is lost. The history goes on with what is there now",
                listed(&damage.lost)
            )
        });
        let said: Vec<String> = [mended, lost].into_iter().flatten().collect();
        (!said.is_empty()).then(|| said.join(". "))
    }

    /// Says that damaged packed versions were written again.
    pub(super) fn note_pack_mended(&self) {
        self.damage().mended.insert("packed versions".to_owned());
    }
}
