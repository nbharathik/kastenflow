//! Restore tools: a note, or the whole vault,
//! back to how it was at a commit. Both write new commits; files made
//! since go to the trash, never away.

use std::fs;

use serde::Serialize;

use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::history::{Actor, History};
use crate::note::NoteFile;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::trash::free_stamp;

/// What a restore of the vault leaves as it is now.
pub(super) const KEPT: [&str; 3] = [
    crate::config::CONFIG_PATH,
    crate::publish::RECORD_PATH,
    crate::desk::DESK_PATH,
];

/// What a vault restore changed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultRestore {
    /// Files written back to their old text.
    pub written: Vec<String>,
    /// Where files made after the commit went, under `.trash/`.
    pub trashed: Vec<String>,
    /// The commit the restore made, which undo takes back whole.
    pub commit: Option<String>,
}

/// What a restore does, file by file.
#[derive(Debug, Default)]
pub(super) struct PutBack {
    /// Files that get the text they had then.
    pub back: Vec<String>,
    /// Files made since, which go to the trash.
    pub away: Vec<String>,
}

/// What is said of a change that history does not hold.
pub(super) fn no_change(rev: &str) -> Error {
    Error::Invalid(format!("No change {rev} in this vault's history"))
}

/// "2026-09-24 10:20" for a commit.
pub(super) fn when(history: &History, rev: &str) -> String {
    let time = history.log(None, 10_000).ok().and_then(|log| {
        log.into_iter()
            .find(|c| c.id.starts_with(rev))
            .map(|c| c.time)
    });
    match time {
        Some(ms) => {
            let at = Instant { millis: ms };
            let clock = at
                .clock()
                .unwrap_or_else(|| at.rfc3339()[11..16].to_owned());
            format!("{} {clock}", at.day())
        }
        None => rev.chars().take(8).collect(),
    }
}

impl Kasten {
    pub(super) fn history_or_err(&self) -> Result<&History> {
        self.history
            .get()
            .ok_or_else(|| Error::Invalid("This vault has no history yet".into()))
    }

    /// Writes a note's text from an earlier commit as its newest version.
    pub fn restore_version(
        &self,
        actor: &Actor,
        path: &str,
        rev: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        let history = self.history_or_err()?;
        history.commit_info(rev).map_err(|_| no_change(rev))?;
        // Anything typed or changed outside is committed first, so the
        // version it replaces stays in history.
        self.commit_edits()?;
        self.commit_external()?;
        // The very bytes it had then: a page in another encoding stays in it.
        let bytes = history
            .blob_at(rev, &history.path_then(rev, path)?)?
            .ok_or_else(|| Error::NotFound(format!("{path} at {rev}")))?;
        if crate::note_text::decode(bytes.clone()).is_none() {
            return Err(Error::Invalid(format!(
                "That version of {path} holds no text KastenFlow can read, so the page stays as it is"
            )));
        }
        let label = when(history, rev);
        let note = self.apply(actor, "restore_version", false, now.millis, |vault| {
            let file = vault.path_of(path)?;
            if let Some(dir) = file.parent() {
                fs::create_dir_all(dir)?;
            }
            write_atomic(&file, &bytes)?;
            let note = vault.read(path)?;
            Ok(Change {
                message: format!("restore: {} to {label}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })?;
        Ok(self.remembered(note))
    }

    /// Puts every tracked file back as it was at `rev`, as one new commit,
    /// which `undo_commit` takes back whole. `.kasten/config.yaml` stays as it
    /// is now: going back in time must not bring back an older agent mode,
    /// guardrail limit, plugin choice or backup address. So does the record of
    /// what is on the web, which no restore changes, and what agents proposed:
    /// what waits in Review goes on waiting, and what was decided stays so.
    pub fn restore_vault(&self, actor: &Actor, rev: &str, now: Instant) -> Result<VaultRestore> {
        self.restore_vault_keeping(actor, rev, now, &KEPT)
    }

    /// `restore_vault`, leaving the files named in `keep` as they are now.
    pub(super) fn restore_vault_keeping(
        &self,
        actor: &Actor,
        rev: &str,
        now: Instant,
        keep: &[&str],
    ) -> Result<VaultRestore> {
        let history = self.history_or_err()?;
        history.commit_info(rev).map_err(|_| no_change(rev))?;
        // Anything typed or changed outside is committed first, so it stays in history.
        self.commit_edits()?;
        self.commit_external()?;
        let then = history.files_at(rev)?;
        let current = history.files_at("HEAD")?;
        let kept = |path: &&String| {
            path.starts_with(".trash/")
                || path.starts_with(crate::agent::PROPOSALS)
                || keep.contains(&path.as_str())
        };
        let away = current.iter().filter(|path| !then.contains(path));
        let plan = PutBack {
            back: then.iter().filter(|path| !kept(path)).cloned().collect(),
            away: away.filter(|path| !kept(path)).cloned().collect(),
        };
        let message = format!("restore: vault to {}", when(history, rev));
        self.write_back(actor, "restore_vault", message, rev, &plan, now)
    }

    /// Writes the files of a plan as they were at `rev`, and moves those made
    /// since to the trash, as one commit.
    pub(super) fn write_back(
        &self,
        actor: &Actor,
        op: &str,
        message: String,
        rev: &str,
        plan: &PutBack,
        now: Instant,
    ) -> Result<VaultRestore> {
        let history = self.history_or_err()?;
        let (mut report, commit) =
            self.apply_committing(actor, op, false, now.millis, &[], |vault| {
                let mut report = VaultRestore::default();
                // A folder of its own: what went to the trash a moment ago is
                // not written over.
                let stamp = free_stamp(vault, now);
                // Every path is checked before anything is written.
                for path in plan.back.iter().chain(&plan.away) {
                    vault.tracked_file(path)?;
                }
                // A restore that fails part way is put back, whole.
                let mut done = Rollback::default();
                let restored = (|| -> Result<()> {
                    for path in &plan.back {
                        let Some(bytes) = history.blob_at(rev, path)? else {
                            continue;
                        };
                        let file = vault.tracked_file(path)?;
                        let before = crate::atomic::read_if_there(&file)?;
                        if before.as_deref() == Some(bytes.as_slice()) {
                            continue;
                        }
                        done.write(&file, &bytes, before)?;
                        report.written.push(path.clone());
                    }
                    for path in &plan.away {
                        let from = vault.tracked_file(path)?;
                        if !from.is_file() {
                            continue;
                        }
                        let to_rel = format!(".trash/{stamp}/{path}");
                        done.rename(&from, &vault.tracked_file(&to_rel)?)?;
                        report.trashed.push(to_rel);
                        report.written.push(path.clone());
                    }
                    Ok(())
                })();
                if let Err(err) = restored {
                    done.put_back();
                    return Err(err);
                }
                let mut paths = report.written.clone();
                paths.extend(report.trashed.iter().cloned());
                Ok(Change {
                    message,
                    paths,
                    value: report,
                })
            })?;
        report.commit = commit;
        Ok(report)
    }
}
