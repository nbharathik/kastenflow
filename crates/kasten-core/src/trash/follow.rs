//! What refers to a project's files by their path, when the project or a file
//! of it comes back from the trash under another name. What came back always
//! means its own files, so every path in it follows. In the rest of the vault
//! a path follows only when nothing is at the old place any more: what is
//! there now may be just what was meant.

use std::collections::HashSet;
use std::fs;

use super::naming::Places;
use crate::companions::{COMMENTS, HIGHLIGHTS};
use crate::deck::SCRIPTS_SUFFIX;
use crate::error::{Error, Result};
use crate::import::link_path;
use crate::rollback::Rollback;
use crate::vault::{MOST_NOTE_BYTES, Vault, in_templates};

/// The files whose text names others by path.
const NAMING: [&str; 5] = [".md", ".canvas", ".deck", COMMENTS, HIGHLIGHTS];

/// Files that came back: where each was before it went to the trash, and
/// where it is now.
pub(super) type Moved = [(String, String)];

/// Whether paths in the file at `path` are the app's to rewrite: not the code
/// of a smart page or of a deck, which its own author reads and runs.
fn names_others(path: &str) -> bool {
    NAMING.iter().any(|ending| path.ends_with(ending))
        && !crate::companions::in_folder(path)
        && !path
            .rsplit_once('/')
            .is_some_and(|(dir, _)| dir.ends_with(SCRIPTS_SUFFIX))
}

/// The file's text and bytes, when it is text a note could be.
fn text_of(vault: &Vault, path: &str) -> Option<String> {
    let file = vault.tracked_file(path).ok()?;
    let size = fs::metadata(&file).ok()?.len();
    (size <= MOST_NOTE_BYTES)
        .then(|| crate::note_text::read(&file).ok())
        .flatten()
}

/// The text of the file at `path` with the new places written in; None when it
/// names nothing that moved.
fn rewritten(places: &Places, path: &str, text: &str) -> Option<String> {
    if crate::note_name::is_note(path) {
        places.in_page(text)
    } else {
        places.in_json(text)
    }
}

/// Writes the new places into what came back. `folder` is the project's
/// folder name before and now, when that changed.
pub(super) fn inside(
    vault: &Vault,
    back: &Moved,
    folder: Option<(&str, &str)>,
    done: &mut Rollback,
) -> Result<()> {
    let was_in = folder.map(|(old, _)| format!("projects/{old}/"));
    // What the folder's new name does not already say.
    let renamed = back.iter().filter(|(old, new)| {
        old != new && !was_in.as_deref().is_some_and(|dir| old.starts_with(dir))
    });
    let places = Places::new(folder, renamed);
    if places.is_empty() {
        return Ok(());
    }
    for (_, path) in back.iter().filter(|(_, new)| names_others(new)) {
        let Some(before) = text_of(vault, path) else {
            continue;
        };
        if let Some(text) = rewritten(&places, path, &before) {
            done.write(
                &vault.tracked_file(path)?,
                text.as_bytes(),
                Some(before.into_bytes()),
            )
            .map_err(|err| {
                Error::Invalid(format!(
                    "{path} names files of the project, and its new places could not be written into it: {err}"
                ))
            })?;
        }
    }
    Ok(())
}

/// Writes the new places into the notes, boards and decks of the rest of the
/// vault; returns the files changed. One that cannot be written keeps what
/// it says: it must not stop the project from coming back.
pub(super) fn elsewhere(
    vault: &Vault,
    back: &Moved,
    folder: &str,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let now: HashSet<&str> = back.iter().map(|(_, new)| new.as_str()).collect();
    let gone = back.iter().filter(|(old, new)| {
        old != new && fs::symlink_metadata(vault.root().join(old.as_str())).is_err()
    });
    let places = Places::new(None, gone);
    // Most files never name the folder: they are passed over at once.
    let plain = format!("projects/{folder}/");
    let coded = link_path(&plain);
    let mut out = Vec::new();
    for file in vault.files_among(&[".md", ".canvas", ".deck"])? {
        let path = file.path;
        if now.contains(path.as_str()) || in_templates(&path) || !names_others(&path) {
            continue;
        }
        let Some(before) = text_of(vault, &path) else {
            continue;
        };
        if !before.contains(&plain) && !before.contains(&coded) {
            continue;
        }
        // An automation runs only as the person last looked at it.
        if crate::note::is_automation(&path, &before) {
            continue;
        }
        if let Some(text) = rewritten(&places, &path, &before)
            && done
                .write(
                    &vault.tracked_file(&path)?,
                    text.as_bytes(),
                    Some(before.into_bytes()),
                )
                .is_ok()
        {
            out.push(path);
        }
    }
    Ok(out)
}
