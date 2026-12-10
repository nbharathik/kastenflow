//! The files saved beside a deck: scripts that build slides, and two notes (`design.txt` and `resume.txt`).
//! They live in the folder `<deck without .deck>.scripts/`, are plain text, and are written whole against the
//! hash they were read with, so a change someone else made is never written over. Nothing here deletes a file.
//! The engine wraps these in changes (`Kasten::deck_script_*`); agents go through `AgentOp::DeckScript`.

use std::fs;

use serde::Serialize;

use crate::atomic::{create_atomic, is_temp_name, read_if_there, write_atomic};
use crate::error::{Error, Result};
use crate::smart::hash_bytes;
use crate::vault::Vault;

/// The ending of the folder beside a deck: `talk.deck` has `talk.scripts`.
pub const SCRIPTS_SUFFIX: &str = ".scripts";
/// The note of the design the work follows, and the note the last session leaves for the next.
pub const DESIGN_FILE: &str = "design.txt";
pub const RESUME_FILE: &str = "resume.txt";
/// The most files a folder holds, and the most bytes of one.
pub const MAX_SCRIPT_FILES: usize = 40;
pub const MAX_SCRIPT_BYTES: usize = 128 * 1024;
/// The longest a script's name may be.
const MAX_NAME: usize = 48;

/// One file of the folder, read whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ScriptFile {
    /// The file's name: `results.js`, `design.txt`.
    pub name: String,
    pub text: String,
    /// The hash a write of this file is made against.
    pub hash: String,
}

/// A file written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ScriptWritten {
    /// Its path in the vault.
    pub path: String,
    pub hash: String,
    pub created: bool,
    /// Something was written. False when the file already held this text.
    pub changed: bool,
}

/// The folder beside the deck at `deck` (a vault path ending in `.deck`).
pub fn scripts_dir(deck: &str) -> Result<String> {
    deck.strip_suffix(".deck")
        .filter(|stem| !stem.is_empty() && !stem.ends_with('/'))
        .map(|stem| format!("{stem}{SCRIPTS_SUFFIX}"))
        .ok_or_else(|| Error::InvalidPath(deck.to_owned()))
}

/// The folder beside the deck at `deck` when there is one: a real folder, not a link to one and not a file of that name.
pub(crate) fn existing_dir(vault: &Vault, deck: &str) -> Option<String> {
    let dir = scripts_dir(deck).ok()?;
    let path = vault.tracked_file(&dir).ok()?;
    fs::symlink_metadata(path)
        .is_ok_and(|meta| meta.is_dir())
        .then_some(dir)
}

/// Whether anything stands at the scripts name of the deck at `deck` (a folder a deleted deck left, or a link): a deck is not
/// given such a name, so it never takes scripts it did not make for its own.
pub(crate) fn dir_taken(vault: &Vault, deck: &str) -> bool {
    scripts_dir(deck)
        .ok()
        .and_then(|dir| vault.tracked_file(&dir).ok())
        .is_some_and(|path| fs::symlink_metadata(path).is_ok())
}

/// Moves the scripts folder of the deck at `from` to the deck at `to` (the deck was trashed, or put back), as one rename, and
/// returns each file's (old, new) path. Nothing when `from` has none. A folder already at the new name is never replaced: the
/// move is refused before anything moves. The rename is noted in `done`, so a later step that fails can put it back.
pub(crate) fn carry_scripts(
    vault: &Vault,
    from: &str,
    to: &str,
    done: &mut crate::rollback::Rollback,
) -> Result<Vec<(String, String)>> {
    let (Some(source), Ok(target)) = (existing_dir(vault, from), scripts_dir(to)) else {
        return Ok(Vec::new());
    };
    let (dir, destination) = (vault.tracked_file(&source)?, vault.tracked_file(&target)?);
    if fs::symlink_metadata(&destination).is_ok() {
        return Err(Error::Invalid(format!(
            "{target} is already there, so the scripts in {source} could not go with their deck"
        )));
    }
    let files = crate::companions::pairs(vault, &source, &target);
    done.rename(&dir, &destination)?;
    Ok(files)
}

/// Copies the scripts folder of the deck at `from` to the deck at `to`, file by file, and returns the paths made. Nothing when
/// `from` has none; a folder already at the new name is never written into.
pub(crate) fn copy_scripts(
    vault: &Vault,
    from: &str,
    to: &str,
    done: &mut crate::rollback::Rollback,
) -> Result<Vec<String>> {
    let (Some(source), Ok(target)) = (existing_dir(vault, from), scripts_dir(to)) else {
        return Ok(Vec::new());
    };
    if fs::symlink_metadata(vault.tracked_file(&target)?).is_ok() {
        return Err(Error::Invalid(format!(
            "{target} is already there, so the scripts in {source} could not be copied into it"
        )));
    }
    let mut made = Vec::new();
    for (file, copy) in crate::companions::pairs(vault, &source, &target) {
        let bytes = fs::read(vault.tracked_file(&file)?)?;
        done.create(&vault.tracked_file(&copy)?, &bytes)?;
        made.push(copy);
    }
    Ok(made)
}

/// Whether `name` can name a script: letters, digits, spaces inside, `-` and `_`, at most 48 characters.
pub fn is_script_name(name: &str) -> bool {
    !name.is_empty()
        && name == name.trim()
        && name.chars().count() <= MAX_NAME
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '-' | '_'))
}

/// Errors unless `file` is one the folder may hold: `<name>.js`, `design.txt` or `resume.txt`.
pub fn check_file(file: &str) -> Result<()> {
    if file == DESIGN_FILE || file == RESUME_FILE {
        return Ok(());
    }
    match file.strip_suffix(".js") {
        Some(name) if is_script_name(name) => Ok(()),
        _ => Err(Error::Invalid(format!(
            "`{file}` is not a file of a deck's scripts folder: a script is `<name>.js` (letters, digits, spaces, - and _, at most {MAX_NAME} characters), and the notes are {DESIGN_FILE} and {RESUME_FILE}"
        ))),
    }
}

/// Every file of the deck's folder that it may hold, by name; none when the folder is not there yet. A link, a folder,
/// a file that is not text or one over the size limit is left out, and nothing is read through a link.
pub fn list_scripts(vault: &Vault, deck: &str) -> Result<Vec<ScriptFile>> {
    let dir = scripts_dir(deck)?;
    let path = vault.tracked_file(&dir)?;
    let entries = match fs::read_dir(&path) {
        Ok(entries) => entries,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(err) => return Err(err.into()),
    };
    let mut out = Vec::new();
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_temp_name(&name) || check_file(&name).is_err() || !entry.file_type()?.is_file() {
            continue;
        }
        if entry.metadata()?.len() > MAX_SCRIPT_BYTES as u64 {
            continue;
        }
        let Ok(text) = String::from_utf8(fs::read(entry.path())?) else {
            continue;
        };
        out.push(ScriptFile {
            hash: hash_bytes(text.as_bytes()),
            name,
            text,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out.truncate(MAX_SCRIPT_FILES);
    Ok(out)
}

/// What a write of `text` to `file` comes to once every check has passed.
pub(crate) struct Prepared {
    pub path: String,
    file: std::path::PathBuf,
    pub current: Option<Vec<u8>>,
}

/// Checks a write without making it: the deck is there, the name and size, the number of files, links, and `base`
/// (`Some("")`: the file must not be there yet; `Some(hash)`: it must still hold what was read; `None`: no check).
pub(crate) fn check_write(
    vault: &Vault,
    deck: &str,
    file: &str,
    text: &str,
    base: Option<&str>,
) -> Result<Prepared> {
    let deck_file = vault.file_of(deck, &[".deck"])?;
    if !deck_file.is_file() {
        return Err(Error::NotFound(deck.to_owned()));
    }
    check_file(file)?;
    if text.len() > MAX_SCRIPT_BYTES {
        return Err(Error::Invalid(format!(
            "`{file}` is larger than {} KB, the most a saved script or note may be",
            MAX_SCRIPT_BYTES / 1024
        )));
    }
    let path = format!("{}/{file}", scripts_dir(deck)?);
    let target = vault.tracked_file(&path)?;
    let meta = fs::symlink_metadata(&target).ok();
    if meta.as_ref().is_some_and(|meta| !meta.is_file()) {
        return Err(Error::Invalid(format!("{path} is not a file")));
    }
    let current = match &meta {
        Some(_) => read_if_there(&target)?,
        None => None,
    };
    match (base, &current) {
        (Some(""), Some(_)) => {
            return Err(Error::Invalid(format!(
                "{file} is already there; read it and write it against the hash you read"
            )));
        }
        (Some(base), Some(held)) if !base.is_empty() && hash_bytes(held) != base => {
            return Err(Error::Invalid(format!(
                "{file} changed since it was read, so it was not written over"
            )));
        }
        (Some(base), None) if !base.is_empty() => return Err(Error::NotFound(path)),
        _ => {}
    }
    if current.is_none() && list_scripts(vault, deck)?.len() >= MAX_SCRIPT_FILES {
        return Err(Error::Invalid(format!(
            "A deck's scripts folder holds at most {MAX_SCRIPT_FILES} files"
        )));
    }
    Ok(Prepared {
        path,
        file: target,
        current,
    })
}

/// Writes `text` to `file` of the deck's folder, atomically: the file is whole before and whole after.
pub(crate) fn write_script(
    vault: &Vault,
    deck: &str,
    file: &str,
    text: &str,
    base: Option<&str>,
) -> Result<ScriptWritten> {
    let prepared = check_write(vault, deck, file, text, base)?;
    let created = prepared.current.is_none();
    let changed = prepared.current.as_deref() != Some(text.as_bytes());
    if changed {
        if created {
            create_atomic(&prepared.file, text.as_bytes()).map_err(|err| match err.kind() {
                std::io::ErrorKind::AlreadyExists => Error::Invalid(format!(
                    "{file} was made by someone else just now, so it was not written over"
                )),
                _ => Error::Io(err),
            })?;
        } else {
            write_atomic(&prepared.file, text.as_bytes())?;
        }
    }
    Ok(ScriptWritten {
        path: prepared.path,
        hash: hash_bytes(text.as_bytes()),
        created: created && changed,
        changed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folder_is_named_from_the_deck_and_a_name_that_is_not_a_deck_has_none() {
        assert_eq!(scripts_dir("lib/talk.deck").unwrap(), "lib/talk.scripts");
        assert_eq!(scripts_dir("talk.deck").unwrap(), "talk.scripts");
        assert!(scripts_dir("lib/.deck").is_err());
        assert!(scripts_dir("lib/talk.md").is_err());
    }

    #[test]
    fn only_a_script_and_the_two_notes_are_files_of_the_folder() {
        for fine in ["results.js", "one two-3_x.js", "design.txt", "resume.txt"] {
            assert!(check_file(fine).is_ok(), "{fine}");
        }
        for bad in [
            "../x.js",
            "a/b.js",
            "x.md",
            "x.html",
            ".js",
            " x.js",
            "x .js",
            "x\n.js",
            "notes.txt",
            "a:b.js",
        ] {
            assert!(check_file(bad).is_err(), "{bad}");
        }
        assert!(check_file(&format!("{}.js", "a".repeat(49))).is_err());
        assert!(check_file(&format!("{}.js", "a".repeat(48))).is_ok());
    }
}
