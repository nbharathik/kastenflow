//! Naming a version of a file ("Before the committee"): a commit that changes nothing and says what
//! the file is called as it stands. History only grows.

use super::Kasten;
use crate::error::{Error, Result};
use crate::history::{Actor, CommitInfo, clean_label};
use crate::time::Instant;

impl Kasten {
    /// Names `path` as it stands now, as a new commit that holds the label in its trailers and changes no file.
    /// Anything typed or changed outside is saved first, so the name is for what the person sees. Returns the
    /// commit's id; the version is the file's text at that commit. A name given twice is two commits.
    pub fn name_version(
        &self,
        actor: &Actor,
        path: &str,
        label: &str,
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
        self.commit_edits()?;
        self.commit_external()?;
        let id = self
            .lock
            .hold(|| history.version_marker(&label, actor, path))?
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
