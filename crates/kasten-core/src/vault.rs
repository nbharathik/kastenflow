//! A vault: one folder of notes. Notes are named by
//! their vault-relative path; every path is checked before any file is read
//! or written, so no op can reach outside the vault or into its private
//! folders (`.git`, `.kasten`, `.trash`).

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;

use crate::error::{Error, Result};
use crate::guard::files::is_guide;
use crate::note::{NoteFile, NoteMeta, content_hash, meta_for};
use crate::note_name::ends_in;
use crate::veil::scope;

/// The largest Markdown file the bulk scans (the list of notes, the search index) read: a file over it is left out of them,
/// and is not touched. A note is text a person wrote; this is far past any, and the scans read every note into memory.
pub const MOST_NOTE_BYTES: u64 = 16 * 1024 * 1024;

/// A file's place, time and size, without reading it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileStat {
    pub path: String,
    /// Milliseconds since the Unix epoch.
    pub modified: u64,
    pub size: u64,
}

#[derive(Debug, Clone)]
pub struct Vault {
    root: PathBuf,
    /// The folders a walk could not read, by path.
    unread: Arc<Mutex<BTreeSet<String>>>,
    /// The pages in an old encoding that an op on another page wrote anew, to
    /// keep their links right.
    reencoded: Arc<Mutex<BTreeSet<String>>>,
}

/// The path of `name` in the folder `prefix`, which is empty for the vault's own.
fn within(prefix: &str, name: &str) -> String {
    if prefix.is_empty() {
        name.to_owned()
    } else {
        format!("{prefix}/{name}")
    }
}

/// Folders Kasten never lists or writes notes into.
pub(crate) fn private(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

/// Whether a vault path is in `templates/`, however its folder is spelled:
/// on macOS and Windows `Templates/` and `TEMPLATEſ/` are the same folder.
pub(crate) fn in_templates(rel: &str) -> bool {
    first_is(rel, "templates")
}

/// The same for `automations/`.
pub(crate) fn in_automations(rel: &str) -> bool {
    first_is(rel, crate::automation::FOLDER)
}

/// Whether the first folder of `rel` is `folder` (lower case) in any spelling.
fn first_is(rel: &str, folder: &str) -> bool {
    let first = rel.split('/').next().unwrap_or(rel);
    first.to_lowercase() == folder || first.to_uppercase() == folder.to_uppercase()
}

/// A name Windows reads as another: it drops trailing dots and spaces
/// (`templates./x.md` is `templates/x.md`), keeps device names, and gives
/// long names a short alias such as `TEMPLA~1`.
pub(crate) fn aliases_on_windows(part: &str) -> bool {
    let base = part.split('.').next().unwrap_or(part);
    let short = base.rsplit_once('~').is_some_and(|(stem, n)| {
        (1..=6).contains(&stem.chars().count())
            && !n.is_empty()
            && n.bytes().all(|b| b.is_ascii_digit())
    });
    part.ends_with(['.', ' ']) || crate::slug::windows_device(part) || short
}

fn modified(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

impl Vault {
    /// Opens an existing vault folder.
    pub fn open(root: impl Into<PathBuf>) -> Result<Vault> {
        let root = root.into();
        if !root.is_dir() {
            return Err(Error::Invalid(format!(
                "No vault folder at {}",
                root.display()
            )));
        }
        Ok(Vault {
            root,
            unread: Arc::default(),
            reencoded: Arc::default(),
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The file for a vault-relative note path, after checking the path is
    /// plain: forward slashes, no `.` or `..`, no private folder, ends as a note does.
    pub fn path_of(&self, rel: &str) -> Result<PathBuf> {
        self.file_of(rel, &[".md"])
    }

    /// `path_of` for other vault files, such as boards (`.canvas`) and tag
    /// schemas (`.yaml`): the path must end in one of `exts`.
    ///
    /// A link inside the vault is never followed, since it could lead
    /// anywhere; the walker skips links too. On Windows, names that stand
    /// for another file or a device are refused.
    pub fn file_of(&self, rel: &str, exts: &[&str]) -> Result<PathBuf> {
        let path = self.named(rel, exts)?;
        // For an AI, what is hidden from it is not there (`veil`).
        if scope::hidden(rel) {
            return Err(Error::NotFound(rel.to_owned()));
        }
        self.no_links(rel)?;
        if !crate::note_name::spelled_as_on_disk(rel, &path) {
            return Err(Error::NotFound(rel.to_owned()));
        }
        Ok(path)
    }

    /// A file a commit names, for undo and restore to write: any kind of
    /// file, `.kasten`, `.trash` and `.gitignore` included, checked by its
    /// form and never through a link. Git's own folder is never written,
    /// however a commit spells it, since a shared vault can carry any
    /// history.
    pub fn tracked_file(&self, rel: &str) -> Result<PathBuf> {
        if rel.contains(['\\', ':']) {
            return Err(Error::InvalidPath(rel.to_owned()));
        }
        self.committed_file(rel)
    }

    /// The file a path in the vault's own files names (a board's card, a note
    /// of work under way), if it is there. Anybody can have written such a
    /// path, so it is held to the vault before the disk is asked: another
    /// computer's share would be given this person's sign-in, and a pipe
    /// never answers.
    pub fn named_file(&self, rel: &str) -> Option<PathBuf> {
        self.committed_file(rel).ok().filter(|file| file.is_file())
    }

    /// `tracked_file` for a file that history says this vault had, under
    /// whatever name the system lets a file have: outside Windows a name may
    /// hold a `:` ("Screenshot 10:30.png") or a backslash.
    pub(crate) fn committed_file(&self, rel: &str) -> Result<PathBuf> {
        let invalid = || Error::InvalidPath(rel.to_owned());
        if rel.is_empty()
            || rel.starts_with('/')
            || rel.contains('\0')
            || (cfg!(windows) && rel.contains(['\\', ':']))
        {
            return Err(invalid());
        }
        let mut path = self.root.clone();
        if crate::history::in_git_folder(rel) {
            return Err(invalid());
        }
        for part in rel.split('/') {
            if part.is_empty()
                || part == "."
                || part == ".."
                || (cfg!(windows) && aliases_on_windows(part))
            {
                return Err(invalid());
            }
            path.push(part);
        }
        self.no_links(rel)?;
        if scope::hidden(rel) {
            return Err(Error::NotFound(rel.to_owned()));
        }
        Ok(path)
    }

    /// Refuses a path that goes through a link inside the vault: it could
    /// lead anywhere.
    fn no_links(&self, rel: &str) -> Result<()> {
        let mut at = self.root.clone();
        for part in rel.split('/') {
            at.push(part);
            match fs::symlink_metadata(&at) {
                Ok(meta) if meta.file_type().is_symlink() => {
                    return Err(Error::InvalidPath(rel.to_owned()));
                }
                Ok(_) => {}
                // Nothing further in can exist, links included.
                Err(_) => break,
            }
        }
        Ok(())
    }

    /// Whether `rel` is a plain note path by its form alone, without
    /// looking on disk: for sorting paths out before any is read.
    pub fn is_note_path(&self, rel: &str) -> bool {
        self.named(rel, &[".md"]).is_ok()
    }

    /// The note a path without its ending names, as links write it: the `.md`
    /// file when there is one, else the one with another ending of a note.
    pub(crate) fn note_at(&self, stem: &str) -> Option<String> {
        let usual = format!("{stem}{}", crate::note_name::NOTE_EXT);
        let there = self.exists(&usual);
        let (dir, name) = stem.rsplit_once('/').unwrap_or(("", stem));
        // Refuses what is not a plain path before any folder is read.
        self.path_of(&usual).ok()?;
        // A disk that ignores case finds `Old.MD` as `Old.md` too: only there
        // the folder is read for the name the file has.
        if there && !self.exists(&format!("{stem}.MD")) {
            return Some(usual);
        }
        let mut found: Vec<String> = fs::read_dir(self.root.join(dir))
            .ok()?
            .flatten()
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|file| crate::note_name::note_stem(file) == Some(name))
            .map(|file| within(dir, &file))
            .filter(|path| self.exists(path))
            .collect();
        if found.contains(&usual) {
            return Some(usual);
        }
        if found.is_empty() {
            return there.then_some(usual);
        }
        found.sort();
        found.into_iter().next()
    }

    /// The file `rel` names, checked by its form: forward slashes, no `.`
    /// or `..`, no private first folder, one of `exts`, and on Windows no
    /// name that stands for another.
    fn named(&self, rel: &str, exts: &[&str]) -> Result<PathBuf> {
        let invalid = || Error::InvalidPath(rel.to_owned());
        if rel.is_empty()
            || rel.starts_with('/')
            || rel.contains(['\\', ':', '\0'])
            || !exts.iter().any(|ext| ends_in(rel, ext))
        {
            return Err(invalid());
        }
        let mut path = self.root.clone();
        for (i, part) in rel.split('/').enumerate() {
            if part.is_empty()
                || part == "."
                || part == ".."
                || (i == 0 && private(part))
                || (cfg!(windows) && aliases_on_windows(part))
            {
                return Err(invalid());
            }
            path.push(part);
        }
        Ok(path)
    }

    /// Every note in the vault, sorted by path. Templates are included, with
    /// kind `template`; the texts for agents in the vault's own folder
    /// (`AGENTS.md`, `CLAUDE.md`) are no notes, here and in every walk below.
    pub fn notes(&self) -> Result<Vec<NoteMeta>> {
        let mut out = Vec::new();
        self.walk(&self.root, "", &mut out)?;
        scope::sift(&mut out, |note| &note.path);
        out.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    }

    /// Every file ending in `ext` outside private folders, sorted by path,
    /// with times and sizes but not contents.
    pub fn files(&self, ext: &str) -> Result<Vec<FileStat>> {
        self.files_among(&[ext])
    }

    /// `files` for several endings in one walk of the vault.
    pub fn files_among(&self, exts: &[&str]) -> Result<Vec<FileStat>> {
        let mut out = Vec::new();
        self.walk_stats(&self.root, "", exts, &mut out)?;
        scope::sift(&mut out, |file| &file.path);
        out.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    }

    /// Whether any file ending in `ext` outside private folders is `wanted` (given its vault path). It stops at the
    /// first, and reads no file and no size: a look that is cheap when there is one, and a walk when there is none.
    pub fn any_file(&self, ext: &str, wanted: &dyn Fn(&str) -> bool) -> Result<bool> {
        self.any_in(&self.root, "", ext, &|path| {
            !scope::hidden(path) && wanted(path)
        })
    }

    /// What is in the folder `prefix`. One that cannot be read (another
    /// account's, a drive that went) is noted and counts as empty, so it
    /// hides itself and not the whole vault; only the vault's own folder is
    /// an error.
    fn entries(&self, dir: &Path, prefix: &str) -> Result<Vec<fs::DirEntry>> {
        let found = fs::read_dir(dir).and_then(Iterator::collect);
        match found {
            Err(err) if prefix.is_empty() => Err(err.into()),
            Err(err) => {
                if err.kind() != std::io::ErrorKind::NotFound {
                    self.unread_folders().insert(prefix.to_owned());
                }
                Ok(Vec::new())
            }
            Ok(entries) => Ok(entries),
        }
    }

    fn unread_folders(&self) -> std::sync::MutexGuard<'_, BTreeSet<String>> {
        self.unread.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Notes a folder that could not be read by other means than a walk.
    pub(crate) fn note_unread(&self, folder: String) {
        self.unread_folders().insert(folder);
    }

    /// The folders that cannot be read, by path, as far as the walks so far
    /// met them. One that can be read again, or is gone, is forgotten.
    pub fn unread(&self) -> Vec<String> {
        let mut folders = self.unread_folders();
        folders.retain(|folder| {
            fs::read_dir(self.root.join(folder))
                .is_err_and(|err| err.kind() != std::io::ErrorKind::NotFound)
        });
        folders.iter().cloned().collect()
    }

    /// Notes that the page at `rel` was in an old encoding and is in UTF-8
    /// now, though nobody opened it.
    pub(crate) fn note_reencoded(&self, rel: &str) {
        let mut pages = self.reencoded.lock().unwrap_or_else(|p| p.into_inner());
        pages.insert(rel.to_owned());
    }

    /// A sentence about those pages, if there were any.
    pub(crate) fn reencoded_notice(&self) -> Option<String> {
        let pages = self.reencoded.lock().unwrap_or_else(|p| p.into_inner());
        let first: Vec<&str> = pages.iter().take(3).map(String::as_str).collect();
        let more = match pages.len() {
            0 => return None,
            1..=3 => String::new(),
            n => format!(" and {} more", n - 3),
        };
        let one = pages.len() == 1;
        Some(format!(
            "{}{more} {} in an old encoding and {} saved as UTF-8 when {} links were updated",
            first.join(", "),
            if one { "was" } else { "were" },
            if one { "is" } else { "are" },
            if one { "its" } else { "their" },
        ))
    }

    fn any_in(
        &self,
        dir: &Path,
        prefix: &str,
        ext: &str,
        wanted: &dyn Fn(&str) -> bool,
    ) -> Result<bool> {
        for entry in self.entries(dir, prefix)? {
            let file_name = entry.file_name();
            let name = file_name.to_string_lossy();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let rel = || within(prefix, &name);
            if kind.is_dir() && !private(&name) {
                if self.any_in(&entry.path(), &rel(), ext, wanted)? {
                    return Ok(true);
                }
            } else if kind.is_file()
                && !name.starts_with('.')
                && ends_in(&name, ext)
                && !is_guide(&rel())
                && wanted(&rel())
            {
                return Ok(true);
            }
        }
        Ok(false)
    }

    /// `files` in one folder of the vault, for a folder that appeared or
    /// was renamed as a whole. A path that is not plain, is private or goes
    /// through a link is refused; one that is not a folder has none.
    pub fn files_in(&self, dir: &str, ext: &str) -> Result<Vec<FileStat>> {
        let path = self.named(dir, &[""])?;
        if dir.split('/').any(private) {
            return Err(Error::InvalidPath(dir.to_owned()));
        }
        self.no_links(dir)?;
        let mut out = Vec::new();
        if fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_dir()) {
            self.walk_stats(&path, dir, &[ext], &mut out)?;
        }
        scope::sift(&mut out, |file| &file.path);
        out.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    }

    fn walk_stats(
        &self,
        dir: &Path,
        prefix: &str,
        exts: &[&str],
        out: &mut Vec<FileStat>,
    ) -> Result<()> {
        for entry in self.entries(dir, prefix)? {
            let file_name = entry.file_name();
            let name = file_name.to_string_lossy();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            // The path is made only for what is used: a folder to go into or
            // a file that is wanted, not for each of the vault's other files.
            let rel = || within(prefix, &name);
            if kind.is_dir() && !private(&name) {
                self.walk_stats(&entry.path(), &rel(), exts, out)?;
            } else if kind.is_file()
                && !name.starts_with('.')
                && exts.iter().any(|ext| ends_in(&name, ext))
                && !is_guide(&rel())
            {
                let rel = rel();
                // Gone since the folder was read.
                let Ok(meta) = entry.metadata() else {
                    continue;
                };
                let modified = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_millis() as u64);
                out.push(FileStat {
                    path: rel,
                    modified,
                    size: meta.len(),
                });
            }
        }
        Ok(())
    }

    fn walk(&self, dir: &Path, prefix: &str, out: &mut Vec<NoteMeta>) -> Result<()> {
        for entry in self.entries(dir, prefix)? {
            let name = entry.file_name().to_string_lossy().into_owned();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let rel = within(prefix, &name);
            // Symbolic links are not followed, so a link cannot loop or lead out.
            if kind.is_dir() && !private(&name) {
                self.walk(&entry.path(), &rel, out)?;
            } else if kind.is_file()
                && crate::note_name::is_note(&name)
                && !name.starts_with('.')
                && !is_guide(&rel)
            {
                // A file far past any note is not read into memory here.
                if entry.metadata().is_ok_and(|m| m.len() > MOST_NOTE_BYTES) {
                    continue;
                }
                let Ok(text) = crate::note_text::read(&entry.path()) else {
                    continue;
                };
                out.push(meta_for(&rel, &text, modified(&entry.path())));
            }
        }
        Ok(())
    }

    /// A note's text, hash and metadata.
    pub fn read(&self, rel: &str) -> Result<NoteFile> {
        let path = self.path_of(rel)?;
        let (text, encoding) =
            crate::note_text::read_with_encoding(&path).map_err(|err| match err.kind() {
                std::io::ErrorKind::NotFound => Error::NotFound(rel.to_owned()),
                _ => Error::Io(err),
            })?;
        // The file itself has the last word: the index may not have seen it yet.
        if scope::veil().is_some()
            && crate::veil::own_choice(crate::frontmatter::split(&text).prefix) == Some(true)
        {
            return Err(Error::NotFound(rel.to_owned()));
        }
        Ok(NoteFile {
            meta: meta_for(rel, &text, modified(&path)),
            hash: content_hash(&text),
            encoding,
            text,
        })
    }

    /// Whether a note exists at `rel`.
    pub fn exists(&self, rel: &str) -> bool {
        self.path_of(rel).is_ok_and(|p| p.exists())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_templates_under_any_spelling_of_their_folder() {
        for path in [
            "templates/x.md",
            "Templates/x.md",
            "TEMPLATES/x.md",
            "templateſ/x.md",
        ] {
            assert!(in_templates(path), "{path}");
        }
        for path in ["library/templates/x.md", "templates-old/x.md", "x.md"] {
            assert!(!in_templates(path), "{path}");
        }
    }

    #[test]
    fn knows_the_names_windows_reads_as_another() {
        for part in [
            "templates.",
            "templates ",
            "con",
            "NUL.md",
            "TEMPLA~1",
            "PROGRA~2.md",
        ] {
            assert!(aliases_on_windows(part), "{part}");
        }
        for part in [
            "templates",
            "notes~draft.md",
            "a~b~c",
            "console.md",
            "x.md",
            "toolong~1",
        ] {
            assert!(!aliases_on_windows(part), "{part}");
        }
    }
}
