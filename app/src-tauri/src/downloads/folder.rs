//! An export of several files: a folder in Downloads. Its files come one after
//! another, each in pieces, so a big project never stands in memory as a
//! whole. The folder is filled under a name of its own and gets its real one
//! when everything is in it; one that is not finished is taken away.

use std::collections::BTreeSet;
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use super::{part_name, safe_name};

const MOST_BYTES: u64 = 8 * 1024 * 1024 * 1024;
const MOST_FILES: usize = 50_000;
const MOST_DEPTH: usize = 12;
/// The longest name of one file or folder.
const MOST_LETTERS: usize = 160;

/// Names Windows keeps for itself, whatever follows the dot.
fn reserved(part: &str) -> bool {
    let stem = part
        .split('.')
        .next()
        .unwrap_or(part)
        .trim()
        .to_ascii_lowercase();
    let numbered = |of: &str| {
        stem.strip_prefix(of)
            .is_some_and(|n| n.len() == 1 && n.as_bytes()[0].is_ascii_digit())
    };
    matches!(stem.as_str(), "con" | "prn" | "aux" | "nul") || numbered("com") || numbered("lpt")
}

/// `rel` when it is a path to write below the folder: plain names between
/// slashes that every system takes, never a way out.
fn clean_rel(rel: &str) -> Option<&str> {
    let plain = |part: &str| {
        !part.is_empty()
            && !part.starts_with('.')
            && !part.ends_with(['.', ' '])
            && !part.starts_with(' ')
            && part.chars().count() <= MOST_LETTERS
            && !part.chars().any(|c| {
                c.is_control() || matches!(c, '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
            })
            && !reserved(part)
    };
    (rel.split('/').count() <= MOST_DEPTH && rel.split('/').all(plain)).then_some(rel)
}

fn failed(err: std::io::Error) -> String {
    format!("The files could not be saved: {err}")
}

/// A folder that is being filled.
#[derive(Debug)]
pub(super) struct Folder {
    dir: PathBuf,
    /// Where the files go until all are there.
    part: PathBuf,
    name: String,
    id: String,
    bytes: u64,
    /// The files made here, which are all that goes when the export stops.
    made: Vec<PathBuf>,
}

impl Folder {
    pub(super) fn start(dir: &Path, name: &str) -> Result<Folder, String> {
        fs::create_dir_all(dir).map_err(failed)?;
        let part = part_name(dir);
        fs::create_dir(&part).map_err(failed)?;
        let id = part
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let name = safe_name(name).trim_end_matches(['.', ' ']).to_owned();
        Ok(Folder {
            dir: dir.to_path_buf(),
            part,
            name,
            id,
            bytes: 0,
            made: Vec::new(),
        })
    }

    pub(super) fn id(&self) -> &str {
        &self.id
    }

    /// Writes the next piece of the file at `rel`: its first makes the file,
    /// the others go to its end.
    pub(super) fn piece(&mut self, rel: &str, first: bool, bytes: &[u8]) -> Result<(), String> {
        let rel = clean_rel(rel).ok_or_else(|| format!("“{rel}” is no name for a file to save"))?;
        self.bytes += bytes.len() as u64;
        if self.made.len() + usize::from(first) > MOST_FILES || self.bytes > MOST_BYTES {
            return Err("That is too much for one export. Export it in smaller parts.".into());
        }
        let path = self.part.join(rel);
        if let Some(parent) = path.parent().filter(|_| first) {
            fs::create_dir_all(parent).map_err(failed)?;
        }
        let mut options = fs::OpenOptions::new();
        if first {
            options.write(true).create_new(true);
        } else {
            options.append(true);
        }
        let mut file = options.open(&path).map_err(failed)?;
        if first {
            self.made.push(path);
        }
        file.write_all(bytes).map_err(failed)
    }

    /// Moves the folder to its name, or to the first of `name (2)`,
    /// `name (3)` … that is free. Returns where it went.
    pub(super) fn finish(self) -> Result<PathBuf, String> {
        if self.made.is_empty() {
            return Err("There was nothing to save".into());
        }
        for n in 1u32.. {
            let name = if n == 1 {
                self.name.clone()
            } else {
                format!("{} ({n})", self.name)
            };
            let path = self.dir.join(name);
            // Making the folder is what takes the name: it fails when anything is there.
            match fs::create_dir(&path) {
                Ok(()) => {}
                Err(err) if err.kind() == ErrorKind::AlreadyExists => continue,
                Err(err) => return Err(failed(err)),
            }
            if fs::rename(&self.part, &path).is_ok() {
                return Ok(path);
            }
            // Windows moves nothing onto a folder, not even an empty one.
            fs::remove_dir(&path).map_err(failed)?;
            kasten_core::in_use::rename_folder(&self.part, &path).map_err(failed)?;
            return Ok(path);
        }
        unreachable!("names run out only after u32::MAX folders")
    }
}

impl Drop for Folder {
    /// A folder that was finished has moved away; what is left is half of one.
    /// Only the files made here go, then the folders that are empty: whatever
    /// else came into it stays.
    fn drop(&mut self) {
        if !self.part.is_dir() {
            return;
        }
        let mut folders = BTreeSet::from([self.part.clone()]);
        for file in &self.made {
            let _ = fs::remove_file(file);
            let above = file.ancestors().skip(1);
            folders.extend(
                above
                    .take_while(|dir| *dir != self.part)
                    .map(Path::to_path_buf),
            );
        }
        // The deepest first: a folder sorts before what lies in it.
        for folder in folders.iter().rev() {
            let _ = fs::remove_dir(folder);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kasten-download-folder-{}-{name}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn a_file_stays_inside_its_folder() {
        for good in [
            "index.html",
            "pages/Trip plan.md",
            "å/ø (2).png",
            "common.css",
        ] {
            assert_eq!(clean_rel(good), Some(good));
        }
        for bad in [
            "",
            "/etc/passwd",
            "../x.md",
            "a/../../x.md",
            "a/./b.md",
            "a//b.md",
            "a/",
            "C:/x.md",
            "a\\b.md",
            ".hidden/x.md",
            "a/.profile",
            "a/b. ",
            "a/b.",
            " a.md",
            "what?.md",
            "a\nb.md",
            "CON",
            "a/nul.txt",
            "lpt1.md",
        ] {
            assert_eq!(clean_rel(bad), None, "{bad:?}");
        }
        assert_eq!(clean_rel(&"a/".repeat(40)), None);
        let dir = temp("outside");
        let mut folder = Folder::start(&dir, "Trip").unwrap();
        assert!(folder.piece("../out.md", true, b"no").is_err());
        drop(folder);
        assert_eq!(names(&dir), Vec::<String>::new());
    }

    #[test]
    fn a_folder_appears_whole_under_a_free_name() {
        let dir = temp("whole");
        fs::create_dir_all(dir.join("Trip v1.2")).unwrap();
        fs::write(dir.join("Trip v1.2 (2)"), b"a file").unwrap();
        let mut folder = Folder::start(&dir, "../Trip v1.2").unwrap();
        folder.piece("index.md", true, b"# Day ").unwrap();
        folder.piece("index.md", false, b"one").unwrap();
        folder.piece("img/map.png", true, b"png").unwrap();
        assert!(folder.piece("index.md", true, b"again").is_err());
        assert!(
            !dir.join("Trip v1.2 (3)").exists(),
            "not before it is whole"
        );
        let path = folder.finish().unwrap();
        assert_eq!(path, dir.join("Trip v1.2 (3)"));
        assert_eq!(fs::read(path.join("index.md")).unwrap(), b"# Day one");
        assert_eq!(fs::read(path.join("img/map.png")).unwrap(), b"png");
        // What was there is as it was, and nothing else is left.
        assert_eq!(names(&dir.join("Trip v1.2")), Vec::<String>::new());
        assert_eq!(fs::read(dir.join("Trip v1.2 (2)")).unwrap(), b"a file");
        assert_eq!(names(&dir), ["Trip v1.2", "Trip v1.2 (2)", "Trip v1.2 (3)"]);
    }

    #[test]
    fn a_folder_that_is_not_finished_leaves_nothing() {
        let dir = temp("half");
        let mut folder = Folder::start(&dir, "Trip").unwrap();
        folder.piece("a/b.md", true, b"half").unwrap();
        assert_eq!(names(&dir).len(), 1);
        drop(folder);
        assert_eq!(names(&dir), Vec::<String>::new());
        // A file that somebody else put there is not taken along.
        let mut folder = Folder::start(&dir, "Trip").unwrap();
        folder.piece("a/b/c.md", true, b"half").unwrap();
        let part = folder.part.clone();
        fs::write(part.join("a/theirs.txt"), b"theirs").unwrap();
        drop(folder);
        assert_eq!(names(&part.join("a")), ["theirs.txt"]);
        fs::remove_dir_all(&part).unwrap();
        assert!(Folder::start(&dir, "Empty").unwrap().finish().is_err());
        assert_eq!(names(&dir), Vec::<String>::new());
    }
}
