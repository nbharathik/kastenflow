//! Taking files into git's list for the next entry. One that cannot be read
//! never keeps the others out: it is left out, kept in mind with the reason,
//! and tried again with a later entry.

use std::fs::{self, File};
use std::io::{self, ErrorKind};
use std::path::Path;

use git2::{ErrorClass, Index};
use serde::Serialize;

use super::{History, behind_link, local_only};
use crate::error::Result;

/// A file no entry could take in, and why, as the rest of a sentence.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeftOut {
    pub path: String,
    pub why: String,
    /// Whether somebody arranged it so: a submodule, or a link to a folder.
    pub chosen: bool,
}

pub(super) const SUBMODULE: &str = "it is a Git submodule, with a history of its own";
const LINKED: &str = "it is a link to another folder";

/// The mode of an entry that stands for another repository, not for a file.
pub(super) const GITLINK: u32 = 0o160_000;

/// Why a file could not be read, in plain words.
fn in_words(err: &io::Error) -> String {
    match err.kind() {
        ErrorKind::PermissionDenied => "your account may not read it".to_owned(),
        _ => format!("it could not be read ({err})"),
    }
}

/// Reads the file to its end, to know whether that works.
fn unreadable(file: &Path) -> Option<io::Error> {
    File::open(file)
        .and_then(|mut open| io::copy(&mut open, &mut io::sink()))
        .err()
}

/// Brings `index` in step with what is at `path` now. Answers why the file is
/// left out, if it is; an error is one of the history's own, such as a full
/// disk, which no other file would get past either.
fn take(root: &Path, index: &mut Index, path: &str) -> Result<Option<String>> {
    let rel = Path::new(path);
    let file = root.join(rel);
    let gone = |index: &mut Index| -> Result<Option<String>> {
        if index.get_path(rel, 0).is_some() {
            index.remove_path(rel)?;
        }
        Ok(None)
    };
    match fs::metadata(&file) {
        Ok(meta) if meta.is_file() => {}
        Err(err) if matches!(err.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
            return match fs::symlink_metadata(&file) {
                Ok(_) => Ok(Some("it is a link to a file that is not there".to_owned())),
                // Nobody deleted what a link hides.
                Err(_) if behind_link(root, path) => Ok(Some(LINKED.to_owned())),
                Err(_) => gone(index),
            };
        }
        // Not a file that went: only its folder is closed to this account.
        Err(err) => return Ok(Some(in_words(&err))),
        Ok(_) if fs::symlink_metadata(&file).is_ok_and(|meta| meta.is_symlink()) => {
            return Ok(Some(LINKED.to_owned()));
        }
        // A folder took its place: the files in it have paths of their own.
        Ok(_) => return gone(index),
    }
    // A folder that stood for a repository of its own gives way to its files.
    let folders = rel.ancestors().skip(1);
    for folder in folders.filter(|folder| !folder.as_os_str().is_empty()) {
        if index
            .get_path(folder, 0)
            .is_some_and(|entry| entry.mode == GITLINK)
        {
            index.remove_path(folder)?;
        }
    }
    let Err(err) = index.add_path(rel) else {
        return Ok(None);
    };
    if let Some(why) = unreadable(&file) {
        return Ok(Some(in_words(&why)));
    }
    // Damage in the history says nothing about this file (history/heal.rs).
    if err.message().contains("invalid object") {
        return Err(err.into());
    }
    match err.class() {
        ErrorClass::Os | ErrorClass::Odb | ErrorClass::Zlib | ErrorClass::NoMemory => {
            Err(err.into())
        }
        _ if err.message().starts_with("invalid path") => {
            Ok(Some("history cannot keep a file of this name".to_owned()))
        }
        _ => Ok(Some(format!("history cannot take it ({})", err.message()))),
    }
}

impl History {
    /// Brings `index` in step with `paths` as they are on disk: each file
    /// that can be read goes in, and one that is gone goes out.
    pub(super) fn take_in(&self, index: &mut Index, paths: &[String]) -> Result<()> {
        for path in paths.iter().filter(|p| !local_only(p)) {
            let why = take(&self.root, index, path)?;
            self.note_left_out(path, why);
        }
        Ok(())
    }

    /// Remembers why `path` is in no entry, or that nothing keeps it out.
    pub(super) fn note_left_out(&self, path: &str, why: Option<String>) {
        let mut list = self.left_out.lock().unwrap_or_else(|p| p.into_inner());
        match why {
            Some(why) => list.insert(path.to_owned(), why),
            None => list.remove(path),
        };
    }

    /// The files the last try could not take in, by path. They go in with
    /// the first entry after they can be read again.
    pub fn left_out(&self) -> Vec<LeftOut> {
        let mut list = self.left_out.lock().unwrap_or_else(|p| p.into_inner());
        list.retain(|path, _| {
            !fs::symlink_metadata(self.root.join(path))
                .is_err_and(|err| err.kind() == ErrorKind::NotFound)
        });
        list.iter()
            .map(|(path, why)| LeftOut {
                path: path.clone(),
                why: why.clone(),
                chosen: why == SUBMODULE || why == LINKED,
            })
            .collect()
    }

    /// Whether the last try could not take `path` in.
    pub(crate) fn is_left_out(&self, path: &str) -> bool {
        self.left_out
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .contains_key(path)
    }
}
