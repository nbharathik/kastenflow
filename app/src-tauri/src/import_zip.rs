//! A zip of notes, as Notion, Roam and Bear hand out their exports, unpacked
//! for the importer, which reads folders. The files go to a folder of the
//! app's own cache, outside every vault, and stay there from the look to the
//! import, so the import reads what was looked at. The zip is only read.
//!
//! Notion splits a large export into zips within the zip; those are unpacked
//! into the same folder.

use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use zip::ZipArchive;
use zip::result::ZipError;

/// The most a zip of notes may hold, once unpacked.
#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub entries: usize,
    pub bytes: u64,
}

pub const LIMITS: Limits = Limits {
    entries: 200_000,
    bytes: 8 * 1024 * 1024 * 1024,
};

/// Written last, so a folder without it was not finished.
const DONE: &str = ".unpacked";
/// Zips within zips, but not without end.
const DEEPEST: usize = 2;

/// Whether the importer needs `source` unpacked first.
pub fn is_zip(source: &Path) -> bool {
    let ext = source.extension().map(|e| e.to_ascii_lowercase());
    source.is_file() && ext.is_some_and(|e| e == "zip" || e == "bear2bk")
}

/// An entry's path under the folder it is unpacked into, or None for one that
/// is left out: a way out of the folder, or what a computer keeps for itself.
/// On Windows, what a name cannot have there becomes `_`.
fn clean(name: &str) -> Option<String> {
    let mut out: Vec<String> = Vec::new();
    for part in name.split(['/', '\\']) {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." || part == "__MACOSX" || part == ".DS_Store" || part == "Thumbs.db" {
            return None;
        }
        let part: String = part
            .chars()
            .map(|c| {
                let barred = cfg!(windows) && r#":*?"<>|"#.contains(c);
                if c.is_control() || barred { '_' } else { c }
            })
            .collect();
        let part = if cfg!(windows) {
            part.trim_end_matches(['.', ' '])
        } else {
            &part
        };
        out.push(part.to_owned());
    }
    (!out.is_empty() && out.iter().all(|p| !p.is_empty())).then(|| out.join("/"))
}

fn failed(what: &str) -> impl Fn(io::Error) -> String {
    let what = what.to_owned();
    move |e| format!("Could not unpack {what}: {e}")
}

/// A folder name for this zip as it is now: another version of it is another folder.
fn stamp(source: &Path) -> io::Result<String> {
    let meta = fs::metadata(source)?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_nanos());
    let text = format!("{}\n{}\n{modified}", source.display(), meta.len());
    Ok(kasten_core::content_hash(&text))
}

/// Unpacks `source` under `cache`, or finds it unpacked there; returns the
/// folder. `go_on` hears how many files are done of how many, and says
/// whether to go on.
pub fn unpack(
    source: &Path,
    cache: &Path,
    limits: Limits,
    go_on: &dyn Fn(usize, usize) -> bool,
) -> Result<PathBuf, String> {
    let name = source
        .file_stem()
        .map_or_else(|| "Export".to_owned(), |n| n.to_string_lossy().into_owned());
    let trouble = failed(&name);
    let home = cache.join(stamp(source).map_err(&trouble)?);
    let folder = home.join(clean(&name).unwrap_or_else(|| "Export".to_owned()));
    if home.join(DONE).is_file() {
        return Ok(only_folder(folder));
    }
    clear(cache);
    fs::create_dir_all(&folder).map_err(&trouble)?;
    let mut left = limits;
    unpack_into(source, &folder, &name, &mut left, 0, go_on)?;
    fs::write(home.join(DONE), "").map_err(&trouble)?;
    Ok(only_folder(folder))
}

/// The folder in `folder`, when that is all there is: many zips hold one
/// folder with everything in it, named better or worse than the zip.
fn only_folder(folder: PathBuf) -> PathBuf {
    let mut inside = fs::read_dir(&folder).into_iter().flatten().flatten();
    let bundle = |name: &str| name.to_lowercase().ends_with(".textbundle");
    match (inside.next(), inside.next()) {
        (Some(one), None)
            if one.file_type().is_ok_and(|t| t.is_dir())
                && !bundle(&one.file_name().to_string_lossy()) =>
        {
            one.path()
        }
        _ => folder,
    }
}

fn unpack_into(
    zip: &Path,
    folder: &Path,
    name: &str,
    left: &mut Limits,
    depth: usize,
    go_on: &dyn Fn(usize, usize) -> bool,
) -> Result<(), String> {
    let trouble = failed(name);
    let broken = |e: ZipError| match e {
        ZipError::Io(e) => trouble(e),
        _ => format!("{name} is not a zip KastenFlow can read, or it is damaged"),
    };
    let file = File::open(zip).map_err(&trouble)?;
    let mut archive = ZipArchive::new(io::BufReader::new(file)).map_err(broken)?;
    let total = archive.len();
    let too_big = || {
        format!("{name} holds more than KastenFlow unpacks; unzip it yourself and pick the folder")
    };
    left.entries = left.entries.checked_sub(total).ok_or_else(too_big)?;
    for i in 0..total {
        if !go_on(i, total) {
            return Err("The import was stopped, and nothing was changed".to_owned());
        }
        let mut entry = archive.by_index(i).map_err(broken)?;
        if entry.encrypted() {
            return Err(format!(
                "{name} has a password; unzip it yourself and pick the folder"
            ));
        }
        let Some(rel) = clean(entry.name()).filter(|_| entry.is_file() && !entry.is_symlink())
        else {
            continue;
        };
        let path = free(folder.join(&rel));
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(&trouble)?;
        }
        let mut out = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(&trouble)?;
        // What an entry says of its size is only a claim.
        let mut bounded = io::Read::take(&mut entry, left.bytes + 1);
        let written = io::copy(&mut bounded, &mut out).map_err(&trouble)?;
        left.bytes = left.bytes.checked_sub(written).ok_or_else(too_big)?;
        drop(out);
        if rel.to_lowercase().ends_with(".zip") && !rel.contains('/') && depth < DEEPEST {
            unpack_into(&path, folder, name, left, depth + 1, go_on)?;
            fs::remove_file(&path).map_err(&trouble)?;
        }
    }
    Ok(())
}

/// `path`, or beside it when two names in the zip became one.
fn free(path: PathBuf) -> PathBuf {
    if fs::symlink_metadata(&path).is_err() {
        return path;
    }
    let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned());
    let ext = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()));
    let (stem, ext) = (stem.unwrap_or_default(), ext.unwrap_or_default());
    (2u32..)
        .map(|n| path.with_file_name(format!("{stem} {n}{ext}")))
        .find(|p| fs::symlink_metadata(p).is_err())
        .unwrap_or(path)
}

/// Removes what earlier zips left in `cache`: folders this module made,
/// never the zips themselves.
fn clear(cache: &Path) {
    for entry in fs::read_dir(cache).into_iter().flatten().flatten() {
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use zip::ZipWriter;
    use zip::write::SimpleFileOptions;

    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kasten-zip-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut writer = ZipWriter::new(io::Cursor::new(Vec::new()));
        for (name, bytes) in files {
            writer
                .start_file(*name, SimpleFileOptions::default())
                .unwrap();
            writer.write_all(bytes).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    #[test]
    fn names_stay_inside_the_folder() {
        let kept = if cfg!(windows) {
            "a/b_ c_.md"
        } else {
            "a/b: c?.md"
        };
        assert_eq!(clean("a/b: c?.md").as_deref(), Some(kept));
        assert_eq!(clean("/etc/x").as_deref(), Some("etc/x"));
        for out in ["../x", "a/../../x", "__MACOSX/a", "a/.DS_Store", "", "/"] {
            assert_eq!(clean(out), None, "{out}");
        }
    }

    #[test]
    fn unpacks_a_zip_of_zips_once() {
        let dir = scratch("nested");
        let part = zip(&[("Home.md", b"# Home\n"), ("Home/map.png", b"png")]);
        let source = dir.join("Export-1.zip");
        fs::write(&source, zip(&[("ExportBlock-1-Part-1.zip", &part)])).unwrap();
        let cache = dir.join("cache");
        let folder = unpack(&source, &cache, LIMITS, &|_, _| true).unwrap();
        assert_eq!(fs::read(folder.join("Home.md")).unwrap(), b"# Home\n");
        assert!(folder.join("Home/map.png").is_file());
        assert!(!folder.join("ExportBlock-1-Part-1.zip").exists());
        assert!(source.is_file(), "the zip itself stays");
        // Looked at once, imported from the same copy.
        let again = unpack(&source, &cache, LIMITS, &|_, _| panic!("unpacked twice"));
        assert_eq!(again.unwrap(), folder);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stops_and_keeps_to_its_limits() {
        let dir = scratch("limits");
        let source = dir.join("Big.zip");
        fs::write(&source, zip(&[("a.md", &[b'a'; 4096]), ("b.md", b"b")])).unwrap();
        let cache = dir.join("cache");
        let small = Limits {
            entries: 10,
            bytes: 1024,
        };
        assert!(
            unpack(&source, &cache, small, &|_, _| true)
                .unwrap_err()
                .contains("holds more")
        );
        assert!(
            unpack(&source, &cache, LIMITS, &|_, _| false)
                .unwrap_err()
                .contains("stopped")
        );
        // Nothing half-done is taken for the whole.
        let folder = unpack(&source, &cache, LIMITS, &|_, _| true).unwrap();
        assert!(folder.join("b.md").is_file());
        fs::write(&source, b"not a zip").unwrap();
        assert!(
            unpack(&source, &cache, LIMITS, &|_, _| true)
                .unwrap_err()
                .contains("not a zip")
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
