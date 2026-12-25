//! Which entries of the history were made on this computer. An entry's author
//! says nothing about that: whoever may push can write any name. Git keeps a
//! record of its own beside the history, of how each entry came to be the
//! newest here. It is never sent or fetched, and it says "commit" only for an
//! entry that was made in this folder: one that was pulled, joined, restored or
//! taken over from another branch is told in other words.

use std::collections::HashSet;

use super::History;

impl History {
    /// The entries this computer's record says were made here; an entry that
    /// joins two lines is not one. Empty when the record is gone or cannot be read.
    pub(crate) fn made_here(&self) -> HashSet<String> {
        let repo = self.repo();
        let Ok(record) = repo.reflog("HEAD") else {
            return HashSet::new();
        };
        record
            .iter()
            .filter(|entry| {
                entry.message().ok().flatten().is_some_and(|said| {
                    said.starts_with("commit: ") || said.starts_with("commit (initial): ")
                })
            })
            .map(|entry| entry.id_new().to_string())
            .collect()
    }

    /// Whether only the newer part of the history is here.
    pub(crate) fn in_part(&self) -> bool {
        self.repo().is_shallow()
    }
}
