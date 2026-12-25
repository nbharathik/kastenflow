//! A zip of notes, as Notion, Roam and Bear hand out their exports, unpacked
//! for the importer, which reads folders. The files go to a folder of the
//! app's own cache, outside every vault, and stay there from the look to the
//! import, so the import reads what was looked at. The zip is only read.
//!
//! Notion splits a large export into zips within the zip; those are unpacked
//! into the same folder. A zip among notes is something attached to them, and
//! stays the file it is.

use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use zip::extra_fields::ExtraField;
use zip::result::ZipError;
use zip::{DateTime, ZipArchive};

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

/// Written last, so a folder without it was not finished. It holds the names
/// of what was left out.
const DONE: &str = ".unpacked";
/// Zips within zips, but not without end.
const DEEPEST: usize = 2;

/// Whether the importer needs `source` unpacked first.
pub fn is_zip(source: &Path) -> bool {
    let ext = source.extension().map(|e| e.to_ascii_lowercase());
    source.is_file() && ext.is_some_and(|e| e == "zip" || e == "bear2bk")
}

/// A zip unpacked for the importer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Unpacked {
    pub folder: PathBuf,
    /// Entries that lead to another place, which are not unpacked.
    pub left_out: Vec<String>,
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

/// Unpacks `source` under `cache`, or finds it unpacked there. `go_on` hears how many files are done of how many, and says
/// whether to go on.
pub fn unpack(
    source: &Path,
    cache: &Path,
    limits: Limits,
    go_on: &dyn Fn(usize, usize) -> bool,
) -> Result<Unpacked, String> {
    let name = source
        .file_stem()
        .map_or_else(|| "Export".to_owned(), |n| n.to_string_lossy().into_owned());
    let trouble = failed(&name);
    let home = cache.join(stamp(source).map_err(&trouble)?);
    let folder = home.join(clean(&name).unwrap_or_else(|| "Export".to_owned()));
    if let Ok(left_out) = fs::read_to_string(home.join(DONE)) {
        return Ok(Unpacked {
            folder: only_folder(folder),
            left_out: left_out.lines().map(str::to_owned).collect(),
        });
    }
    clear(cache);
    fs::create_dir_all(&folder).map_err(&trouble)?;
    let mut job = Job {
        folder: &folder,
        name: &name,
        left: limits,
        left_out: Vec::new(),
        go_on,
    };
    let done = job.unpack(source, 0).and_then(|()| {
        let names = job.left_out.join("\n");
        fs::write(home.join(DONE), names).map_err(&trouble)
    });
    if let Err(why) = done {
        // Half of it is of no use, and may be gigabytes.
        let _ = fs::remove_dir_all(&home);
        return Err(why);
    }
    Ok(Unpacked {
        left_out: job.left_out,
        folder: only_folder(folder),
    })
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

/// One zip being unpacked, with the zips in it.
struct Job<'a> {
    folder: &'a Path,
    name: &'a str,
    /// What may still come.
    left: Limits,
    left_out: Vec<String>,
    go_on: &'a dyn Fn(usize, usize) -> bool,
}

impl Job<'_> {
    fn unpack(&mut self, zip: &Path, depth: usize) -> Result<(), String> {
        let name = self.name;
        let trouble = failed(name);
        let broken = |e: ZipError| match e {
            ZipError::Io(e) => trouble(e),
            ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => {
                format!("{name} has a password; unzip it yourself and pick the folder")
            }
            _ => format!("{name} is not a zip KastenFlow can read, or it is damaged"),
        };
        let file = File::open(zip).map_err(&trouble)?;
        let mut archive = ZipArchive::new(io::BufReader::new(file)).map_err(broken)?;
        let total = archive.len();
        let too_big = || {
            format!(
                "{name} holds more than KastenFlow unpacks; unzip it yourself and pick the folder"
            )
        };
        self.left.entries = self.left.entries.checked_sub(total).ok_or_else(too_big)?;
        let parts = depth < DEEPEST && only_zips(archive.file_names());
        for i in 0..total {
            if !(self.go_on)(i, total) {
                return Err("The import was stopped, and nothing was changed".to_owned());
            }
            let mut entry = archive.by_index(i).map_err(broken)?;
            if entry.is_dir() {
                continue;
            }
            let rel = clean(entry.name()).filter(|_| !entry.is_symlink());
            let Some(rel) = rel else {
                if entry.is_symlink() || leads_out(entry.name()) {
                    self.left_out
                        .push(entry.name().replace(char::is_control, " "));
                }
                continue;
            };
            let path = free(self.folder.join(&rel));
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(&trouble)?;
            }
            let mut out = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)
                .map_err(&trouble)?;
            // What an entry says of its size is only a claim.
            let mut bounded = io::Read::take(&mut entry, self.left.bytes + 1);
            let written = io::copy(&mut bounded, &mut out).map_err(&trouble)?;
            self.left.bytes = self.left.bytes.checked_sub(written).ok_or_else(too_big)?;
            // Many notes say nowhere else when they were written.
            let extra = entry.extra_data_fields().find_map(|field| match field {
                ExtraField::ExtendedTimestamp(times) => times.mod_time(),
                ExtraField::Ntfs(_) => None,
            });
            if let Some(when) = changed(extra, entry.last_modified()) {
                let _ = out.set_modified(when);
            }
            drop(out);
            if parts {
                self.unpack(&path, depth + 1)?;
                fs::remove_file(&path).map_err(&trouble)?;
            }
        }
        Ok(())
    }
}

/// Whether a zip holds nothing but zips, as a large export does.
fn only_zips<'a>(names: impl Iterator<Item = &'a str>) -> bool {
    let mut names = names.filter_map(clean).peekable();
    names.peek().is_some()
        && names.all(|name| !name.contains('/') && name.to_lowercase().ends_with(".zip"))
}

fn leads_out(name: &str) -> bool {
    name.split(['/', '\\']).any(|part| part == "..")
}

/// When an entry was last changed: the exact second where the zip has it, or
/// else its clock time, read as the time here. A zip made without times says 1980.
fn changed(exact: Option<u32>, clock: Option<DateTime>) -> Option<SystemTime> {
    if let Some(secs) = exact.filter(|secs| *secs > 0) {
        return Some(UNIX_EPOCH + Duration::from_secs(secs.into()));
    }
    let clock = clock.filter(|at| at.year() > 1980)?;
    let day = format!(
        "{:04}-{:02}-{:02}",
        clock.year(),
        clock.month(),
        clock.day()
    );
    let start = kasten_core::start_of_day(&day)?;
    let [hour, minute, second] = [clock.hour(), clock.minute(), clock.second()].map(u64::from);
    let into = Duration::from_secs(hour * 3600 + minute * 60 + second);
    Some(UNIX_EPOCH + Duration::from_millis(start.millis) + into)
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
        let done = unpack(&source, &cache, LIMITS, &|_, _| true).unwrap();
        let folder = &done.folder;
        assert_eq!(fs::read(folder.join("Home.md")).unwrap(), b"# Home\n");
        assert!(folder.join("Home/map.png").is_file());
        assert!(!folder.join("ExportBlock-1-Part-1.zip").exists());
        assert!(source.is_file(), "the zip itself stays");
        // Looked at once, imported from the same copy.
        let again = unpack(&source, &cache, LIMITS, &|_, _| panic!("unpacked twice"));
        assert_eq!(again.unwrap(), done);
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
        // Nothing half-done stays, or is taken for the whole.
        assert_eq!(fs::read_dir(&cache).unwrap().count(), 0);
        let folder = unpack(&source, &cache, LIMITS, &|_, _| true)
            .unwrap()
            .folder;
        assert!(folder.join("b.md").is_file());
        fs::write(&source, b"not a zip").unwrap();
        assert!(
            unpack(&source, &cache, LIMITS, &|_, _| true)
                .unwrap_err()
                .contains("not a zip")
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_attached_zip_stays_a_file_and_dates_come_along() {
        let dir = scratch("attached");
        let source = dir.join("Notes.zip");
        let when = DateTime::from_date_and_time(2021, 3, 4, 10, 20, 30).unwrap();
        let dated = SimpleFileOptions::default().last_modified_time(when);
        let mut writer = ZipWriter::new(File::create(&source).unwrap());
        for (name, bytes) in [
            ("Trip.md", b"[code](sources.zip)".to_vec()),
            ("sources.zip", zip(&[("main.c", b"int main;")])),
            ("old.zip", b"damaged".to_vec()),
            ("../out.md", b"no".to_vec()),
        ] {
            writer.start_file(name, dated).unwrap();
            writer.write_all(&bytes).unwrap();
        }
        writer.add_symlink("Linked", "/etc", dated).unwrap();
        writer.finish().unwrap();
        let cache = dir.join("cache");
        let done = unpack(&source, &cache, LIMITS, &|_, _| true).unwrap();
        let mut names: Vec<_> = fs::read_dir(&done.folder)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        assert_eq!(names, ["Trip.md", "old.zip", "sources.zip"]);
        assert_eq!(done.left_out, ["../out.md", "Linked"]);
        let modified = fs::metadata(done.folder.join("Trip.md"))
            .unwrap()
            .modified()
            .unwrap();
        let millis = modified.duration_since(UNIX_EPOCH).unwrap().as_millis();
        let at = kasten_core::Instant {
            millis: millis as u64,
        };
        assert_eq!(at.day(), "2021-03-04");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn says_that_a_zip_has_a_password() {
        let dir = scratch("password");
        let source = dir.join("Secret.zip");
        // The first bit of an entry's flags says that it is encrypted.
        let mut bytes = zip(&[("a.md", b"words")]);
        for (sign, at) in [(b"PK\x03\x04", 6), (b"PK\x01\x02", 8)] {
            let start = bytes.windows(4).position(|w| w == sign).unwrap();
            bytes[start + at] |= 1;
        }
        fs::write(&source, bytes).unwrap();
        let cache = dir.join("cache");
        let why = unpack(&source, &cache, LIMITS, &|_, _| true).unwrap_err();
        assert!(why.contains("has a password"), "{why}");
        let _ = fs::remove_dir_all(&dir);
    }
}
