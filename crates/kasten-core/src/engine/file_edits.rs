//! The edits one op makes to many files, worked out before any is written:
//! two edits of one file add up, and they are written together or not at all.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::error::Result;
use crate::rollback::Rollback;

#[derive(Debug)]
struct Edit {
    path: String,
    file: PathBuf,
    before: String,
    after: String,
}

#[derive(Debug, Default)]
pub(super) struct FileEdits {
    list: Vec<Edit>,
    /// Where each path is in the list.
    places: HashMap<String, usize>,
}

impl FileEdits {
    fn find(&self, path: &str) -> Option<&Edit> {
        self.places.get(path).map(|at| &self.list[*at])
    }

    /// The text of `path` with the edits made so far; none when it is no text.
    pub fn text(&self, path: &str, file: &Path) -> Option<String> {
        match self.find(path) {
            Some(edit) => Some(edit.after.clone()),
            None => fs::read_to_string(file).ok(),
        }
    }

    /// Notes that `path`, read before, will hold `after`.
    pub fn set(&mut self, path: &str, file: PathBuf, after: String) {
        if let Some(at) = self.places.get(path) {
            self.list[*at].after = after;
            return;
        }
        let before = fs::read_to_string(&file).unwrap_or_default();
        if before != after {
            self.places.insert(path.to_owned(), self.list.len());
            self.list.push(Edit {
                path: path.to_owned(),
                file,
                before,
                after,
            });
        }
    }

    pub fn paths(&self) -> Vec<String> {
        self.list.iter().map(|e| e.path.clone()).collect()
    }

    /// Writes them all, each noted in `done`, which the caller puts back when
    /// this or a later step fails.
    pub fn write(&self, done: &mut Rollback) -> Result<()> {
        for edit in &self.list {
            let before = edit.file.exists().then(|| edit.before.clone().into_bytes());
            done.write(&edit.file, edit.after.as_bytes(), before)?;
        }
        Ok(())
    }
}
