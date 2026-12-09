//! What a file held before a batch first wrote to it. A failed batch puts its
//! files back; a file the last commit does not hold (one the vault's ignore
//! list keeps out of History) can only come back from here, and a file is only
//! ever removed when this says it was not there before the batch made it.
//!
//! The recording lives on the thread that runs the batch (which holds the
//! write lock), is noted by the atomic writers and the moves, and is empty and
//! switched off at any other time.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Files above this many bytes are not kept in memory.
const KEEP_UP_TO: u64 = 8 * 1024 * 1024;

/// A file as it was before the batch's first write to it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Image {
    /// There was no file: the batch made it.
    Absent,
    /// There was a file, with these bytes.
    Bytes(Vec<u8>),
    /// There was something that could not be kept (too big, unreadable, not a
    /// plain file): it is never removed, and is said not to be put back.
    Unread,
}

thread_local! {
    static RECORDING: RefCell<Option<BTreeMap<PathBuf, Image>>> = const { RefCell::new(None) };
}

/// While it lives, the writes of this thread are noted; dropping it (even in a
/// panic) switches that off and forgets what was noted.
pub(crate) struct Recording;

impl Recording {
    pub(crate) fn start() -> Recording {
        RECORDING.with(|r| *r.borrow_mut() = Some(BTreeMap::new()));
        Recording
    }

    /// What was noted so far, handed over: later notes start afresh.
    pub(crate) fn take(&self) -> BTreeMap<PathBuf, Image> {
        RECORDING.with(|r| {
            r.borrow_mut()
                .as_mut()
                .map(std::mem::take)
                .unwrap_or_default()
        })
    }
}

impl Drop for Recording {
    fn drop(&mut self) {
        RECORDING.with(|r| *r.borrow_mut() = None);
    }
}

fn look(file: &Path) -> Image {
    match fs::symlink_metadata(file) {
        Err(err) if err.kind() == io::ErrorKind::NotFound => Image::Absent,
        Ok(meta) if meta.is_file() && meta.len() <= KEEP_UP_TO => {
            fs::read(file).map_or(Image::Unread, Image::Bytes)
        }
        _ => Image::Unread,
    }
}

/// `file` is about to be written, made or moved away: if a batch is running on
/// this thread and has not seen it yet, notes what it holds now.
pub(crate) fn note_before(file: &Path) {
    RECORDING.with(|r| {
        if let Some(images) = r.borrow_mut().as_mut()
            && !images.contains_key(file)
        {
            images.insert(file.to_owned(), look(file));
        }
    });
}

/// `from` is about to be moved to `to`: `from` holds what a rollback must
/// write back, and `to` was empty, so a rollback may take it away again.
pub(crate) fn note_move(from: &Path, to: &Path) {
    note_before(from);
    note_before(to);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atomic::{create_atomic, write_atomic};
    use crate::rollback::Rollback;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kasten-preimage-{name}-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_first_look_at_a_file_is_the_one_kept() {
        let dir = scratch("first");
        fs::write(dir.join("old.md"), "before").unwrap();
        let recording = Recording::start();
        write_atomic(&dir.join("old.md"), b"one").unwrap();
        write_atomic(&dir.join("old.md"), b"two").unwrap();
        create_atomic(&dir.join("new.md"), b"made").unwrap();
        write_atomic(&dir.join("new.md"), b"made again").unwrap();
        let images = recording.take();
        assert_eq!(
            images[&dir.join("old.md")],
            Image::Bytes(b"before".to_vec())
        );
        assert_eq!(images[&dir.join("new.md")], Image::Absent);
        drop(recording);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_move_notes_where_the_file_was_and_that_the_new_place_was_empty() {
        let dir = scratch("move");
        fs::write(dir.join("from.md"), "moving").unwrap();
        let recording = Recording::start();
        Rollback::default()
            .rename(&dir.join("from.md"), &dir.join("deep/to.md"))
            .unwrap();
        let images = recording.take();
        assert_eq!(
            images[&dir.join("from.md")],
            Image::Bytes(b"moving".to_vec())
        );
        assert_eq!(images[&dir.join("deep/to.md")], Image::Absent);
        drop(recording);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn nothing_is_noted_outside_a_recording() {
        let dir = scratch("off");
        write_atomic(&dir.join("a.md"), b"x").unwrap();
        let recording = Recording::start();
        assert!(recording.take().is_empty());
        drop(recording);
        write_atomic(&dir.join("b.md"), b"y").unwrap();
        assert!(Recording::start().take().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
