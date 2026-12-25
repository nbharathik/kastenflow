//! Naming a version of a file ("Before the committee"): a commit that changes nothing and says what
//! the file is called as it stands, or as it was at an earlier commit. History only grows.

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::{Actor, CommitInfo, clean_label};
use crate::time::Instant;

impl Kasten {
    /// Names `path` as it stands now, as a new commit that holds the label in its trailers and changes no file.
    /// Anything typed or changed outside is saved first, so the name is for what the person sees. Returns the
    /// commit's id; the version is the file's text at that commit. A name given twice is two commits.
    ///
    /// With `rev`, the name is for the file as it was at that commit, which has to hold it.
    pub fn name_version(
        &self,
        actor: &Actor,
        path: &str,
        label: &str,
        rev: Option<&str>,
        now: Instant,
    ) -> Result<String> {
        let history = self.history_or_err()?;
        let label = clean_label(label);
        if label.is_empty() {
            return Err(Error::Invalid("A version needs a name".to_owned()));
        }
        if !self.vault.tracked_file(path)?.is_file() {
            return Err(Error::NotFound(path.to_owned()));
        }
        // The whole id, whatever short form was asked for: that is what the name is found by.
        let at = match rev {
            Some(rev) => {
                let no_version = || Error::NotFound(format!("{path} at {rev}"));
                let commit = history.commit_info(rev).map_err(|_| no_version())?;
                history
                    .blob_len_at(&commit.id, &history.path_then(&commit.id, path)?)?
                    .ok_or_else(no_version)?;
                Some(commit.id)
            }
            None => None,
        };
        self.commit_edits()?;
        self.commit_external()?;
        let id = self
            .lock
            .hold(|| history.version_marker(&label, actor, path, at.as_deref()))?
            .ok_or_else(|| Error::Invalid("The version could not be named".to_owned()))?;
        self.state().last_commit = Some(now.millis);
        Ok(id)
    }

    /// The versions of `path` that were given a name, newest first: all of them, however many changes came since.
    pub fn named_versions(&self, path: &str) -> Result<Vec<CommitInfo>> {
        match self.history.get() {
            Some(history) => history.named_versions(path),
            None => Ok(Vec::new()),
        }
    }
}
