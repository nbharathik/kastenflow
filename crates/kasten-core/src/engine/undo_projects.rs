//! Undoing a change that moved a whole project, to the trash or back. History
//! puts the files it holds where they were. The project's other files (ignored
//! ones, ones too big for the backup) went along on the disk only, and go
//! along here again. What was added to the project since stops the undo: its
//! page would go and leave those files without a project.

use super::Kasten;
use super::undo::Write;
use crate::companions;
use crate::error::Result;
use crate::rollback::Rollback;
use crate::studio::folder_of_page;
use crate::trash::{self, Taken, original_of};
use crate::vault::Vault;

/// The folders of the projects whose page `writes` take away, or put there.
fn folders(writes: &[Write], goes: bool) -> Vec<&str> {
    writes
        .iter()
        .filter(|(path, bytes, _)| {
            bytes.is_none() == goes && folder_of_page(original_of(path)).is_some()
        })
        .filter_map(|(path, _, _)| path.strip_suffix("/_project.md"))
        .collect()
}

/// From which folder to which `writes` move a project, one of the two being
/// in the trash; None when they do not move one.
pub(super) fn project_moved(writes: &[Write]) -> Option<(String, String)> {
    let (goes, comes) = (folders(writes, true), folders(writes, false));
    let ([from], [to]) = (goes.as_slice(), comes.as_slice()) else {
        return None;
    };
    (from.starts_with(".trash/") != to.starts_with(".trash/"))
        .then(|| ((*from).to_owned(), (*to).to_owned()))
}

impl Kasten {
    /// A file `writes` would leave in the folder of a project whose page they
    /// take away. In one they move, only what History holds: the rest goes
    /// along.
    pub(super) fn left_alone(&self, vault: &Vault, writes: &[Write]) -> Result<Option<String>> {
        let moved = project_moved(writes);
        for folder in folders(writes, true) {
            if folder.starts_with(".trash/") {
                continue;
            }
            let mut stay: Vec<String> = companions::members(vault, folder)
                .into_iter()
                .filter(|path| !path.split('/').any(|part| part.starts_with('.')))
                .filter(|path| {
                    !writes
                        .iter()
                        .any(|(gone, bytes, _)| gone == path && bytes.is_none())
                })
                .collect();
            if moved.as_ref().is_some_and(|(from, _)| from == folder) {
                stay = self.in_history(stay)?.0;
            }
            if let Some(path) = stay.into_iter().next() {
                return Ok(Some(path));
            }
        }
        Ok(None)
    }
}

/// Moves what is still in the folder `from` of a project that `writes` moved
/// after it, to `to`; returns both ends of every file. What has a file in its
/// place stays.
pub(super) fn rest_goes_along(
    vault: &Vault,
    (from, to): (&str, &str),
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let folder = vault.tracked_file(from)?;
    if !folder.is_dir() {
        return Ok(Vec::new());
    }
    let moves = trash::merge_into(vault, from, to, Taken::Stays, done)?;
    Ok(moves
        .into_iter()
        .flat_map(|(was, now)| [was, now])
        .collect())
}
