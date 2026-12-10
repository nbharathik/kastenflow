//! Studios in the app: a project of kind `studio` whose page an agent wrote shows full view in a
//! sandboxed frame. The frame, the `smart` scheme that serves its files, the message host in the
//! window and the error log are the smart pages' own (`smart`); what is added here is who may run
//! (a person's "Allow to run" for this exact code, `allowed_now`), what the page may reach (the
//! manifest, `bridge`) and the window's commands (`commands`). The frame is known by
//! `studio_<folder>`, so it can never be taken for a note's id.

pub mod bridge;
pub mod commands;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_serving;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use kasten_core::Kasten;
use sha2::{Digest, Sha256};

use crate::smart::settings;

/// What a Studio's frame and its calls are known by: `studio_<folder>`, as the `smart` scheme's
/// address and the runtime know it.
pub use kasten_core::studio::{OWNER_PREFIX, owner_id};

/// The project folder of a Studio's id; none for any other id (a note's, the code pictures').
pub fn folder_of_owner(id: &str) -> Option<&str> {
    id.strip_prefix(OWNER_PREFIX)
        .filter(|folder| kasten_core::studio::is_folder_name(folder))
}

/// The hash of code (SHA-256 in hex): every file's path and bytes, in the order given, each with
/// its length so that two sets of files never make the same text.
pub fn code_hash(files: &[(String, Vec<u8>)]) -> String {
    let mut sha = Sha256::new();
    for (path, bytes) in files {
        sha.update((path.len() as u64).to_le_bytes());
        sha.update(path.as_bytes());
        sha.update((bytes.len() as u64).to_le_bytes());
        sha.update(bytes);
    }
    sha.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// One reading of a Studio's code (every file served from `app/` and `apps/`, up to 10 MB) and its
/// hash. Every file of the frame, every call of the page and every check of "Allow to run" asked for
/// both, so each read and hashed all the code again.
struct Snapshot {
    code: Vec<(String, Vec<u8>)>,
    hash: String,
}

/// The readings kept, by vault and project folder, with the changes counted when each was made. A
/// reading is used only while no change has been counted since (a change this engine makes is counted,
/// and so is one the watcher reports). A stale reading is never a way to run code nobody allowed: what
/// is served and what is hashed are always the same bytes, so an old reading is code that was checked.
static SNAPSHOTS: Mutex<Vec<Kept>> = Mutex::new(Vec::new());
/// A kept reading: its vault, project folder, the changes counted then, and the reading.
type Kept = (PathBuf, String, (u64, u64), Arc<Snapshot>);
/// The most readings kept (each may be 10 MB).
const MOST_SNAPSHOTS: usize = 3;

thread_local! {
    /// Readings made from disk by this thread (tests count them).
    static READS: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

/// How many readings of Studio code this thread has made from disk.
#[cfg(test)]
pub fn disk_reads() -> usize {
    READS.with(std::cell::Cell::get)
}

fn snapshot(kasten: &Kasten, folder: &str) -> Result<Arc<Snapshot>, String> {
    // Taken before the files are read: a change made while they are read leaves the reading old.
    let revision = kasten.revision();
    let at = (revision.epoch, revision.all);
    let root = kasten.root().to_path_buf();
    {
        let kept = SNAPSHOTS.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((_, _, _, found)) = kept
            .iter()
            .find(|(r, f, when, _)| *r == root && f == folder && *when == at)
        {
            return Ok(Arc::clone(found));
        }
    }
    let code = kasten.studio_code(folder).map_err(|e| e.to_string())?;
    READS.with(|reads| reads.set(reads.get() + 1));
    let hash = code_hash(&code);
    let fresh = Arc::new(Snapshot { code, hash });
    let mut kept = SNAPSHOTS.lock().unwrap_or_else(|p| p.into_inner());
    kept.retain(|(r, f, _, _)| !(*r == root && f == folder));
    while kept.len() >= MOST_SNAPSHOTS {
        kept.remove(0);
    }
    kept.push((root, folder.to_owned(), at, Arc::clone(&fresh)));
    Ok(fresh)
}

/// The hash of the code the Studio in `folder` has now.
pub fn current_hash(kasten: &Kasten, folder: &str) -> Result<String, String> {
    Ok(snapshot(kasten, folder)?.hash.clone())
}

/// Whether a person allowed exactly the code the Studio has now. A Studio that cannot be read, or
/// has no code, is not allowed.
pub fn allowed_now(kasten: &Kasten, data_dir: Option<&Path>, folder: &str) -> bool {
    match current_hash(kasten, folder) {
        Ok(hash) => settings::studio_allowed(data_dir, folder, &hash),
        Err(_) => false,
    }
}

/// Names this run of the app, so that a Studio left half started by an earlier run (the window froze
/// while its code loaded and the app was ended) is told from one that is loading right now.
pub fn boot() -> &'static str {
    static BOOT: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    BOOT.get_or_init(|| {
        let ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis());
        format!("{}-{ms}", std::process::id())
    })
}

/// The files of the Studio in `folder`, read once, when they are exactly the code a person allowed.
/// What is served is these bytes: reading a file again after the check could give a file an agent
/// changed in between, which nobody allowed.
pub fn approved_code(
    kasten: &Kasten,
    data_dir: Option<&Path>,
    folder: &str,
) -> Option<Vec<(String, Vec<u8>)>> {
    let found = snapshot(kasten, folder).ok()?;
    settings::studio_allowed(data_dir, folder, &found.hash).then(|| found.code.clone())
}

/// The project folder a window command names: the project page's path
/// (`projects/<folder>/_project.md`) or the folder itself.
pub fn folder_arg(project: &str) -> Result<String, String> {
    let folder = kasten_core::studio::folder_of_page(project).unwrap_or(project);
    if kasten_core::studio::is_folder_name(folder) {
        Ok(folder.to_owned())
    } else {
        Err("That is not a Studio.".to_owned())
    }
}
