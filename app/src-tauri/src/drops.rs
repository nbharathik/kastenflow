//! Files or a folder dropped on the window, made ready to import. A webview
//! hands over a dropped file's bytes but not where it lives, and the importer
//! reads a folder, so the files are copied into a folder of the app's own
//! cache, outside every vault. They come in pieces, so a large export never
//! stands in memory as a whole. The Import view then looks at that folder and
//! imports it, as one commit that can be undone, as it would a folder picked
//! by hand. The vault is not touched here.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State};

use crate::commands::assets::percent_decode;

/// A drop larger than this is better picked with Browse, which copies nothing.
const MOST_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MOST_FILES: usize = 20_000;
/// Folders deeper than this are not a notes folder.
const MOST_DEPTH: usize = 24;

/// `rel` as a path to write under the staging folder: plain names only,
/// never a way out of it.
fn clean_rel(rel: &str) -> Option<String> {
    let parts: Vec<&str> = rel.split('/').collect();
    let plain = |part: &&str| {
        !part.is_empty()
            && !matches!(*part, "." | "..")
            && !part.contains(['\\', ':', '\0'])
            && part.trim() == *part
    };
    (parts.len() <= MOST_DEPTH && parts.iter().all(plain)).then(|| parts.join("/"))
}

/// A folder name for the drop, which names the project it becomes.
fn clean_name(name: &str) -> String {
    let name: String = name
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
        .collect();
    let name = name.trim().trim_start_matches('.').trim();
    if name.is_empty() {
        "Dropped notes".to_owned()
    } else {
        name.chars().take(80).collect()
    }
}

fn failed(e: std::io::Error) -> String {
    format!("Could not get the dropped files ready: {e}")
}

/// A drop whose files are coming in.
#[derive(Debug)]
struct Dropped {
    folder: PathBuf,
    bytes: u64,
    files: usize,
}

impl Dropped {
    /// A new folder `name` under `drops`, after clearing the copies an
    /// earlier drop left there.
    fn start(drops: &Path, name: &str) -> Result<Dropped, String> {
        fs::create_dir_all(drops).map_err(failed)?;
        clear(drops);
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        let root = drops.join(format!("{stamp}-{}", std::process::id()));
        fs::create_dir(&root).map_err(failed)?;
        let folder = root.join(clean_name(name));
        fs::create_dir(&folder).map_err(failed)?;
        Ok(Dropped {
            folder,
            bytes: 0,
            files: 0,
        })
    }

    /// Writes the next piece of the file at `rel`: its first makes the file,
    /// the others go to its end.
    fn piece(&mut self, rel: &str, first: bool, bytes: &[u8]) -> Result<(), String> {
        let rel = clean_rel(rel).ok_or_else(|| {
            format!(
                "KastenFlow can't use the name “{rel}”. Rename that file, then drop it all again"
            )
        })?;
        self.bytes += bytes.len() as u64;
        self.files += usize::from(first);
        if self.files > MOST_FILES || self.bytes > MOST_BYTES {
            return Err(
                "That is a lot to drop at once. Pick it with Browse in Import instead".into(),
            );
        }
        let path = self.folder.join(rel);
        if let Some(parent) = path.parent().filter(|_| first) {
            fs::create_dir_all(parent).map_err(failed)?;
        }
        let mut options = fs::OpenOptions::new();
        if first {
            options.write(true).create_new(true);
        } else {
            options.append(true);
        }
        let mut file = options.open(path).map_err(failed)?;
        file.write_all(bytes).map_err(failed)
    }
}

/// The one drop under way; the next takes its place.
#[derive(Debug, Default)]
pub struct Drops(Mutex<Option<Dropped>>);

/// Removes the copies earlier drops left in `drops`: folders this module
/// made, never the files they were copied from.
fn clear(drops: &Path) {
    for entry in fs::read_dir(drops).into_iter().flatten().flatten() {
        let path = entry.path();
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            let _ = fs::remove_dir_all(path);
        }
    }
}

/// Makes a folder in the app's cache for what was dropped; returns it. The
/// files follow with `drop_piece`.
#[tauri::command(async)]
pub fn start_drop(
    app: AppHandle,
    drops: State<'_, Drops>,
    name: Option<String>,
) -> Result<String, String> {
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    let started = Dropped::start(&cache.join("drops"), name.as_deref().unwrap_or(""))?;
    let folder = started.folder.to_string_lossy().into_owned();
    *drops
        .0
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(started);
    Ok(folder)
}

/// Adds the request's body to a dropped file. Which drop, which file and
/// whether this is its first piece come in the headers, percent-encoded.
#[tauri::command(async)]
pub fn drop_piece(drops: State<'_, Drops>, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The file's bytes did not arrive".into());
    };
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .and_then(percent_decode)
    };
    let (Some(folder), Some(rel)) = (header("x-folder"), header("x-rel")) else {
        return Err("The file's name did not arrive".into());
    };
    let mut drops = drops
        .0
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    // Something else was dropped since: this one is of no use any more.
    let open = drops
        .as_mut()
        .filter(|d| d.folder.to_string_lossy() == folder.as_str())
        .ok_or("Another drop took the place of this one")?;
    open.piece(&rel, header("x-first").is_some(), bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kasten-drops-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn names_stay_inside_the_folder() {
        for good in ["Trip/Day one.md", ".obsidian/daily-notes.json"] {
            assert_eq!(clean_rel(good).as_deref(), Some(good));
        }
        for bad in [
            "../x.md",
            "/etc/passwd",
            "a//b.md",
            ".obsidian/../../x",
            "a/./b.md",
            "C:x.md",
            "a\\b.md",
            "",
        ] {
            assert_eq!(clean_rel(bad), None, "{bad}");
        }
        assert_eq!(clean_name(" ../Trip notes "), "Trip notes");
        assert_eq!(clean_name(""), "Dropped notes");
    }

    #[test]
    fn a_drop_is_written_in_pieces_and_the_last_one_cleared() {
        let drops = scratch("stage");
        let mut trip = Dropped::start(&drops, "Trip").unwrap();
        trip.piece("Day one.md", true, b"# Day ").unwrap();
        trip.piece("Day one.md", false, b"one\n").unwrap();
        trip.piece("img/map.png", true, b"png").unwrap();
        assert!(trip.folder.ends_with("Trip"));
        assert_eq!(
            fs::read_to_string(trip.folder.join("Day one.md")).unwrap(),
            "# Day one\n"
        );
        assert!(trip.folder.join("img/map.png").is_file());
        assert!(trip.piece("../out.md", true, b"no").is_err());
        // The one in the way is named, so that it can be found among many.
        let why = trip.piece("a/12:30.md", true, b"no").unwrap_err();
        assert!(why.contains("a/12:30.md"), "{why}");

        let next = Dropped::start(&drops, "").unwrap();
        assert!(next.folder.ends_with("Dropped notes"));
        assert!(!trip.folder.exists(), "the earlier copy is cleared");
        assert!(trip.piece("Day one.md", false, b"late").is_err());
        let _ = fs::remove_dir_all(&drops);
    }
}
