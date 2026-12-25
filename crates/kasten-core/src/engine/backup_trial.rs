//! Trying the backup: it is restored into a folder of its own, every file is
//! compared with the vault, and the folder is deleted. The weekly check
//! (backup_check.rs) reads what is new in the backup; this one shows that
//! nothing but the backup brings the files back. The vault is only read.

use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};

use git2::{ObjectType, Oid, Repository, TreeWalkMode, TreeWalkResult};
use serde::{Deserialize, Serialize};

use super::Kasten;
use super::backup_file::IDLE;
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::history::{blob_id, clone_backup, redacted, restore_from_bundle};
use crate::time::Instant;

const RECORD_PATH: &str = ".kasten/cache/backup-trial.json";
const DAY: u64 = 24 * 60 * 60 * 1000;
/// How often it is tried by itself, and how long one that did not get
/// through waits.
const EVERY: u64 = 30 * DAY;
const AGAIN: u64 = DAY;
/// The folder a trial restores into, below the one it is given.
const FOLDER: &str = "backup-trial-";
/// Problems named one by one.
const NAMED: usize = 20;

/// What was restored.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TriedFrom {
    /// The repository the vault syncs to.
    Backup,
    /// The newest backup file.
    File,
}

/// What a trial found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupTrial {
    pub at: u64,
    pub from: TriedFrom,
    /// Files that came back.
    pub files: usize,
    /// Those among them that are not in the vault as they came back: changed,
    /// moved or trashed since, here or on another computer.
    pub changed: usize,
    /// What did not come back as it went in; empty when all is there.
    pub problems: Vec<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Record {
    last: Option<BackupTrial>,
    last_try: Option<u64>,
}

/// Removes the folder of a trial, however it ended. Git makes some of its
/// files read-only, which Windows does not remove.
struct Away(PathBuf);

fn writable(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(meta) = entry.path().symlink_metadata() else {
            continue;
        };
        if meta.is_dir() {
            writable(&entry.path());
        } else if cfg!(windows) && meta.permissions().readonly() {
            let mut open = meta.permissions();
            #[allow(clippy::permissions_set_readonly_false)]
            open.set_readonly(false);
            let _ = fs::set_permissions(entry.path(), open);
        }
    }
}

fn clear(dir: &Path) {
    if dir.is_dir() {
        writable(dir);
        // Only what a trial restored, never the person's own files.
        let _ = fs::remove_dir_all(dir);
    }
}

impl Drop for Away {
    fn drop(&mut self) {
        clear(&self.0);
    }
}

/// The files of the commit `repo` has checked out, with the id of what each
/// one holds.
fn files_of(repo: &Repository) -> Result<Vec<(String, Oid)>> {
    let mut files = Vec::new();
    repo.head()?
        .peel_to_tree()?
        .walk(TreeWalkMode::PreOrder, |folder, entry| {
            if entry.kind() == Some(ObjectType::Blob) {
                let name = String::from_utf8_lossy(entry.name_bytes());
                files.push((format!("{folder}{name}"), entry.id()));
            }
            TreeWalkResult::Ok
        })?;
    Ok(files)
}

impl Kasten {
    fn trial_record(&self) -> Record {
        fs::read_to_string(self.root().join(RECORD_PATH))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    fn save_trial(&self, record: &Record) {
        if let Ok(text) = serde_json::to_string_pretty(record) {
            // A lost record only tries again sooner.
            let _ = write_atomic(&self.root().join(RECORD_PATH), text.as_bytes());
        }
    }

    /// What the last trial of the backup found on this computer.
    pub fn backup_trial(&self) -> Option<BackupTrial> {
        self.trial_record().last
    }

    /// What there is to try: the backup something was sent to, else the
    /// newest backup file.
    fn to_try(&self) -> Option<(TriedFrom, String)> {
        let sent = self.confirmed_remote().filter(|url| {
            let state = self.state();
            state.backup.known_at(url).is_some() && !state.backup.lost_for(url)
        });
        match sent {
            Some(url) => Some((TriedFrom::Backup, url)),
            None => self
                .backup_file_record()
                .path
                .filter(|path| Path::new(path).is_file())
                .map(|path| (TriedFrom::File, path)),
        }
    }

    /// Whether the monthly trial is due and the vault is quiet. Whether the
    /// computer is on battery or pays for its line, the app knows.
    pub fn backup_trial_due(&self, now: u64) -> bool {
        let record = self.trial_record();
        let past = |at: Option<u64>, wait| at.is_none_or(|at| now >= at.saturating_add(wait));
        past(record.last.map(|trial| trial.at), EVERY)
            && past(record.last_try, AGAIN)
            && self.quiet_for(now, IDLE)
            && self.to_try().is_some()
    }

    /// How many bytes a trial may bring over the line: the size of the
    /// history here. Zero when it reads a file.
    pub fn backup_trial_bytes(&self) -> u64 {
        match self.to_try() {
            Some((TriedFrom::Backup, _)) => self
                .history
                .get()
                .and_then(|history| history.history_size())
                .unwrap_or(u64::MAX),
            _ => 0,
        }
    }

    /// Restores the backup into a folder of its own inside `work`, compares
    /// every file, deletes the folder, and keeps what it found. An error when
    /// there is no backup or it cannot be reached; a backup that does not
    /// bring everything back is an answer with problems.
    pub fn try_backup(&self, work: &Path, now: Instant) -> Result<BackupTrial> {
        let (from, place) = self.to_try().ok_or_else(|| {
            Error::Invalid("Nothing is backed up yet, so there is nothing to try".into())
        })?;
        let mut record = self.trial_record();
        record.last_try = Some(now.millis);
        self.save_trial(&record);
        // One that was cut short left its folder.
        for left in fs::read_dir(work).into_iter().flatten().flatten() {
            if left.file_name().to_string_lossy().starts_with(FOLDER) {
                clear(&left.path());
            }
        }
        fs::create_dir_all(work)?;
        let away = Away(work.join(format!("{FOLDER}{}", crate::ulid_at(now.millis))));
        fs::create_dir(&away.0)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            // It holds the person's notes for a moment.
            fs::set_permissions(&away.0, fs::Permissions::from_mode(0o700))?;
        }
        let target = away.0.join("vault");
        let known = match from {
            TriedFrom::Backup => {
                let token = self.git_token();
                clone_backup(&place, token.as_ref(), &target)
                    .map_err(|err| redacted(err, token.as_ref()))?;
                self.state().backup.known_at(&place).map(str::to_owned)
            }
            TriedFrom::File => {
                restore_from_bundle(Path::new(&place), &target)?;
                self.backup_file_record().head
            }
        };
        let trial = self.compared(&target, known.as_deref(), from, now.millis)?;
        record.last = Some(trial.clone());
        self.save_trial(&record);
        Ok(trial)
    }

    /// Compares the vault restored in `target` with this one. `known`: the
    /// commit this computer last sent there.
    fn compared(
        &self,
        target: &Path,
        known: Option<&str>,
        from: TriedFrom,
        at: u64,
    ) -> Result<BackupTrial> {
        let repo = Repository::open(target)?;
        let mut problems = Vec::new();
        let head = repo.head()?.peel_to_commit()?.id();
        if let Some(sent) = known.and_then(|id| Oid::from_str(id).ok())
            && sent != head
            && !repo.graph_descendant_of(head, sent).unwrap_or(false)
        {
            problems.push("The last change this computer sent is not in it".to_owned());
        }
        let files = files_of(&repo)?;
        // Two names that differ only by case are one file on some disks.
        let mut names: HashMap<String, usize> = HashMap::new();
        for (path, _) in &files {
            *names.entry(path.to_lowercase()).or_default() += 1;
        }
        let mut broken = BTreeSet::new();
        let mut changed = 0;
        for (path, id) in &files {
            if names[&path.to_lowercase()] > 1 {
                continue;
            }
            let back = fs::read(target.join(path)).ok();
            let whole = back
                .as_deref()
                .is_some_and(|bytes| blob_id(bytes).is_ok_and(|is| is == id.to_string()));
            if !whole {
                broken.insert(path.clone());
            } else if fs::read(self.root().join(path)).ok() != back {
                changed += 1;
            }
        }
        problems.extend(
            broken
                .iter()
                .take(NAMED)
                .map(|path| format!("{path} did not come back")),
        );
        if broken.len() > NAMED {
            problems.push(format!(
                "{} more files did not come back",
                broken.len() - NAMED
            ));
        }
        Ok(BackupTrial {
            at,
            from,
            files: files.len() - broken.len(),
            changed,
            problems,
        })
    }
}
