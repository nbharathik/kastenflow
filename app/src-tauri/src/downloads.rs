//! Files the app hands to the person: an exported page or deck goes to their
//! Downloads folder. This is not the vault, so no vault op is involved; what
//! it owes is the vault's manners: a file that is already there is never
//! replaced, a file appears whole or not at all, the name is made safe, and
//! the size is bounded. An export of several files is a folder, filled under
//! a name of its own (`folder.rs`). What was saved can be opened and shown,
//! and nothing else can: the paths of this run are kept.

mod folder;

use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State};

use crate::commands::assets::percent_decode;
use crate::reveal::reveal;
use crate::web::{opener, run_detached};
use folder::Folder;

/// The largest file handed over this way.
const MAX_BYTES: usize = 512 * 1024 * 1024;

/// The kinds of file an export writes that open in a viewer or an editor.
/// Nothing else is opened, so a program never is.
const OPENS: [&str; 13] = [
    "pdf", "docx", "pptx", "html", "md", "txt", "csv", "png", "jpg", "jpeg", "svg", "webp", "zip",
];

/// What this run of the app has saved, and the folder it is filling.
#[derive(Default)]
pub struct Downloads {
    saved: Mutex<HashSet<PathBuf>>,
    filling: Mutex<Option<Folder>>,
}

impl Downloads {
    fn keep(&self, path: PathBuf) -> String {
        let shown = path.to_string_lossy().into_owned();
        self.saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(path);
        shown
    }

    /// `path` when this run saved it and it is still there.
    fn known(&self, path: &str) -> Result<PathBuf, String> {
        let path = PathBuf::from(path);
        let saved = self.saved.lock().unwrap_or_else(PoisonError::into_inner);
        if !saved.contains(&path) {
            return Err("KastenFlow opens only what it has saved itself since it started".into());
        }
        if !path.exists() {
            return Err(format!(
                "{} is not there any more",
                path.file_name().unwrap_or_default().to_string_lossy()
            ));
        }
        Ok(path)
    }

    /// Does `work` on the folder being filled, when it is still the one called `id`.
    fn with<T>(
        &self,
        id: &str,
        work: impl FnOnce(&mut Folder) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut filling = self.filling.lock().unwrap_or_else(PoisonError::into_inner);
        let folder = filling
            .as_mut()
            .filter(|folder| folder.id() == id)
            .ok_or("Another export took the place of this one")?;
        work(folder)
    }

    /// Takes the folder called `id` out, to finish it or to let it go.
    fn take(&self, id: &str) -> Option<Folder> {
        let mut filling = self.filling.lock().unwrap_or_else(PoisonError::into_inner);
        filling.take_if(|folder| folder.id() == id)
    }
}

/// What opening `path` opens: the file itself, the first page of a folder
/// that is a web page, or none for a folder that is just shown.
fn opened(path: &Path) -> Result<Option<PathBuf>, String> {
    if path.is_dir() {
        let first = path.join("index.html");
        return Ok(first.is_file().then_some(first));
    }
    let kind = path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase);
    if kind.is_some_and(|kind| OPENS.contains(&kind.as_str())) {
        Ok(Some(path.to_path_buf()))
    } else {
        Err("KastenFlow does not open this kind of file. Show it in its folder instead.".into())
    }
}

/// A file name that is safe to create: no folders, no characters a file
/// system refuses, no leading dots, not empty, not too long.
fn safe_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                ' '
            } else {
                c
            }
        })
        .collect();
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let cleaned = cleaned.trim_start_matches('.').trim();
    if cleaned.is_empty() {
        return "Download".to_owned();
    }
    // Keep the extension when the name is cut.
    match cleaned.rsplit_once('.') {
        Some((stem, ext)) if cleaned.chars().count() > 120 && ext.len() <= 12 => {
            format!(
                "{}.{ext}",
                stem.chars().take(100).collect::<String>().trim()
            )
        }
        _ if cleaned.chars().count() > 120 => cleaned.chars().take(120).collect(),
        _ => cleaned.to_owned(),
    }
}

/// Writes `bytes` to a new file called `name` in `dir`, or `name (2)`,
/// `name (3)` … when that is taken. The file is created, never opened over
/// an existing one. Returns where it went.
fn write_new(dir: &Path, name: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    write_with(dir, name, |file| file.write_all(bytes))
}

/// The same, with `write` filling the file. It is filled under a name of its
/// own and gets its real one when it is whole: a full disk, or the app closed
/// half-way, never leaves half a file that looks finished.
pub(crate) fn write_with(
    dir: &Path,
    name: &str,
    write: impl FnOnce(&mut File) -> io::Result<()>,
) -> io::Result<PathBuf> {
    fs::create_dir_all(dir)?;
    let part = part_name(dir);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&part)?;
    let written = write(&mut file).and_then(|()| file.sync_all());
    // Closed before it is moved or taken away: Windows does neither to an open file.
    drop(file);
    let placed = written.and_then(|()| place(&part, dir, name));
    if placed.is_err() {
        let _ = fs::remove_file(&part);
    }
    placed
}

/// The name a file or a folder has while it is being written.
fn part_name(dir: &Path) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_nanos());
    dir.join(format!(".kastenflow-{}-{nanos}.part", std::process::id()))
}

/// Moves the finished file at `part` to `name` in `dir`, or to the first of
/// `name (2)`, `name (3)` … that is free. Returns where it went.
fn place(part: &Path, dir: &Path, name: &str) -> io::Result<PathBuf> {
    let name = safe_name(name);
    let (stem, ext) = match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem.to_owned(), format!(".{ext}")),
        _ => (name.clone(), String::new()),
    };
    for n in 1u32.. {
        let file = if n == 1 {
            name.clone()
        } else {
            format!("{stem} ({n}){ext}")
        };
        let path = dir.join(file);
        match move_new(part, &path) {
            Ok(()) => return Ok(path),
            Err(err) if err.kind() == ErrorKind::AlreadyExists => {}
            Err(err) => return Err(err),
        }
    }
    unreachable!("names run out only after u32::MAX files")
}

/// Moves `part` to `path` unless something is there. A rename would replace
/// that; a hard link never does. On a drive without hard links (a USB stick)
/// the name is taken with an empty file first, which the rename replaces.
fn move_new(part: &Path, path: &Path) -> io::Result<()> {
    match fs::hard_link(part, path) {
        Ok(()) => {
            let _ = fs::remove_file(part);
            Ok(())
        }
        Err(err) if err.kind() == ErrorKind::AlreadyExists => Err(err),
        Err(_) => {
            drop(OpenOptions::new().write(true).create_new(true).open(path)?);
            kasten_core::in_use::rename(part, path).inspect_err(|_| {
                let _ = fs::remove_file(path);
            })
        }
    }
}

/// Keeps the request's body in the person's Downloads folder under the name
/// in the `x-name` header (percent-encoded) and returns the path it went to.
#[tauri::command(async)]
pub fn save_download(
    app: AppHandle,
    downloads: State<'_, Downloads>,
    request: Request<'_>,
) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The file's bytes did not arrive".into());
    };
    if bytes.is_empty() {
        return Err("The file is empty, so it was not saved".into());
    }
    if bytes.len() > MAX_BYTES {
        return Err(format!(
            "The file is {} MB, and at most {} MB can be saved at once. Save it in smaller parts.",
            bytes.len() >> 20,
            MAX_BYTES >> 20
        ));
    }
    let name = header(&request, "x-name").ok_or("The file's name did not arrive")?;
    write_new(&downloads_dir(&app)?, &name, bytes)
        .map(|path| downloads.keep(path))
        .map_err(|err| format!("The file could not be saved: {err}"))
}

fn downloads_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .download_dir()
        .map_err(|_| "This computer has no Downloads folder to save to".to_owned())
}

/// A percent-encoded header of the request.
fn header(request: &Request<'_>, name: &str) -> Option<String> {
    request
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
        .and_then(percent_decode)
}

/// Starts a folder of files in Downloads that will be called `name`, and
/// returns what to call it until it is finished. One is filled at a time: a
/// folder that was not finished is taken away.
#[tauri::command(async)]
pub fn begin_download(
    app: AppHandle,
    downloads: State<'_, Downloads>,
    name: String,
) -> Result<String, String> {
    let folder = Folder::start(&downloads_dir(&app)?, &name)?;
    let id = folder.id().to_owned();
    *downloads
        .filling
        .lock()
        .unwrap_or_else(PoisonError::into_inner) = Some(folder);
    Ok(id)
}

/// Adds the request's body to a file of the folder being filled. Which
/// folder, which file and whether this is its first piece come in the
/// headers, percent-encoded.
#[tauri::command(async)]
pub fn download_piece(downloads: State<'_, Downloads>, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The file's bytes did not arrive".into());
    };
    let (Some(id), Some(rel)) = (header(&request, "x-id"), header(&request, "x-rel")) else {
        return Err("The file's name did not arrive".into());
    };
    let first = header(&request, "x-first").is_some();
    downloads.with(&id, |folder| folder.piece(&rel, first, bytes))
}

/// Gives the folder its real name, now that everything is in it, and returns
/// the path it went to.
#[tauri::command(async)]
pub fn finish_download(downloads: State<'_, Downloads>, id: String) -> Result<String, String> {
    let folder = downloads
        .take(&id)
        .ok_or("Another export took the place of this one")?;
    folder.finish().map(|path| downloads.keep(path))
}

/// Takes away a folder that will not be finished.
#[tauri::command(async)]
pub fn cancel_download(downloads: State<'_, Downloads>, id: String) {
    drop(downloads.take(&id));
}

/// Opens what this run of the app has saved, with the system's own program for it.
#[tauri::command(async)]
pub fn open_download(downloads: State<'_, Downloads>, path: String) -> Result<(), String> {
    let path = downloads.known(&path)?;
    let command = match opened(&path)? {
        Some(file) => opener(&file.to_string_lossy()),
        None => reveal(&path, false),
    };
    run_detached(command).map_err(|e| format!("Could not open it: {e}"))
}

/// Shows what this run of the app has saved in its folder.
#[tauri::command(async)]
pub fn show_download(downloads: State<'_, Downloads>, path: String) -> Result<(), String> {
    let path = downloads.known(&path)?;
    run_detached(reveal(&path, true)).map_err(|e| format!("Could not open the folder: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("kasten-downloads-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn names_are_made_safe() {
        assert_eq!(safe_name("My talk.pptx"), "My talk.pptx");
        assert_eq!(safe_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_name("a:b*c?.pptx"), "a b c .pptx");
        assert_eq!(safe_name(".hidden.pptx"), "hidden.pptx");
        assert_eq!(safe_name("   "), "Download");
        assert_eq!(safe_name(""), "Download");
        let long = format!("{}.pptx", "x".repeat(300));
        let cut = safe_name(&long);
        assert!(
            cut.ends_with(".pptx") && cut.chars().count() <= 120,
            "{cut}"
        );
    }

    #[test]
    fn a_file_that_is_there_is_never_replaced() {
        let dir = temp("free-name");
        let first = write_new(&dir, "Talk.pptx", b"one").unwrap();
        let second = write_new(&dir, "Talk.pptx", b"two").unwrap();
        let third = write_new(&dir, "Talk.pptx", b"three").unwrap();
        assert_eq!(first.file_name().unwrap(), "Talk.pptx");
        assert_eq!(second.file_name().unwrap(), "Talk (2).pptx");
        assert_eq!(third.file_name().unwrap(), "Talk (3).pptx");
        assert_eq!(fs::read(&first).unwrap(), b"one");
        assert_eq!(fs::read(&second).unwrap(), b"two");
    }

    #[test]
    fn a_file_that_could_not_be_written_whole_leaves_nothing_behind() {
        let dir = temp("half");
        let failed = write_with(&dir, "Talk.pdf", |file| {
            file.write_all(b"half of it")?;
            Err(ErrorKind::StorageFull.into())
        });
        assert_eq!(failed.unwrap_err().kind(), ErrorKind::StorageFull);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        // And one that is written whole is alone in the folder, under its own name.
        write_new(&dir, "Talk.pdf", b"all of it").unwrap();
        let names: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(names, ["Talk.pdf"]);
    }

    #[test]
    fn a_name_without_an_extension_gets_its_number_at_the_end() {
        let dir = temp("no-ext");
        write_new(&dir, "notes", b"a").unwrap();
        let second = write_new(&dir, "notes", b"b").unwrap();
        assert_eq!(second.file_name().unwrap(), "notes (2)");
    }

    #[test]
    fn only_what_was_saved_here_is_opened_or_shown() {
        let dir = temp("known");
        let downloads = Downloads::default();
        let ours = write_new(&dir, "Trip.pdf", b"one").unwrap();
        let theirs = dir.join("Other.pdf");
        fs::write(&theirs, b"two").unwrap();
        let path = downloads.keep(ours.clone());
        assert_eq!(downloads.known(&path).unwrap(), ours);
        assert!(downloads.known(&theirs.to_string_lossy()).is_err());
        // Another way of writing a path is another path.
        let round = dir.join("sub/../Trip.pdf");
        assert!(downloads.known(&round.to_string_lossy()).is_err());
        fs::remove_file(&ours).unwrap();
        assert!(downloads.known(&path).unwrap_err().contains("not there"));
    }

    #[test]
    fn a_program_is_never_opened() {
        let dir = temp("kinds");
        fs::create_dir_all(dir.join("site")).unwrap();
        for bad in ["run.exe", "run.sh", "run.desktop", "run.bat", "plain"] {
            assert!(opened(&dir.join(bad)).is_err(), "{bad}");
        }
        assert_eq!(opened(&dir.join("a.PDF")).unwrap(), Some(dir.join("a.PDF")));
        // A folder is shown, or opens on its first page when it is a web page.
        assert_eq!(opened(&dir.join("site")).unwrap(), None);
        let first = write_new(&dir.join("site"), "index.html", b"<p>").unwrap();
        assert_eq!(opened(&dir.join("site")).unwrap(), Some(first));
    }

    #[test]
    fn a_folder_that_gave_way_to_another_takes_no_more() {
        let dir = temp("one-at-a-time");
        let downloads = Downloads::default();
        let first = Folder::start(&dir, "One").unwrap();
        let id = first.id().to_owned();
        *downloads.filling.lock().unwrap() = Some(first);
        assert!(downloads.with(&id, |f| f.piece("a.md", true, b"a")).is_ok());
        *downloads.filling.lock().unwrap() = Some(Folder::start(&dir, "Two").unwrap());
        assert!(
            downloads
                .with(&id, |f| f.piece("b.md", true, b"b"))
                .is_err()
        );
        assert!(downloads.take(&id).is_none());
        assert_eq!(
            fs::read_dir(&dir).unwrap().count(),
            1,
            "the first is taken away"
        );
    }
}
