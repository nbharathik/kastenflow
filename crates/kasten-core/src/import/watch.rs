//! How far an import is, or taking one back, told to whoever waits, who may
//! stop it. Until the last file is written, stopping it leaves everything as it was.

use crate::error::{Error, Result};

/// What an import is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportStage {
    /// Reading the folder's files.
    Reading,
    /// Working out the pages.
    Preparing,
    /// Writing the files into the vault.
    Writing,
    /// Listing them and keeping the change in history; it can no longer be stopped.
    Saving,
}

impl ImportStage {
    /// The stage as the app's windows know it.
    pub fn name(self) -> &'static str {
        match self {
            ImportStage::Reading => "reading",
            ImportStage::Preparing => "preparing",
            ImportStage::Writing => "writing",
            ImportStage::Saving => "saving",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ImportProgress {
    pub stage: ImportStage,
    pub done: usize,
    pub total: usize,
}

/// Hears the steps and says whether to go on.
pub(crate) struct Watch<'a> {
    /// What is stopped, for the sentence that says so: "import".
    pub what: &'static str,
    pub go_on: &'a dyn Fn(ImportProgress) -> bool,
}

impl Watch<'_> {
    /// Says how far it is; an error when it was told to stop.
    pub fn step(&self, stage: ImportStage, done: usize, total: usize) -> Result<()> {
        if (self.go_on)(ImportProgress { stage, done, total }) || stage == ImportStage::Saving {
            return Ok(());
        }
        Err(Error::Invalid(format!(
            "The {} was stopped, and nothing was changed",
            self.what
        )))
    }
}
