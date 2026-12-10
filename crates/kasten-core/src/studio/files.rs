//! Reading and writing the files of a Studio: what the three folders hold, one file whole, the code
//! that a person's "Allow to run" is for, and the checks every write makes before a byte is written.
//! Nothing here deletes, and nothing goes through a link or into a private place.

use std::fs;
use std::path::PathBuf;

use serde::Serialize;

use super::{
    APP_DIR, APPS_DIR, DATA_DIR, INDEX_FILE, MANIFEST_FILE, MAX_DATA_BYTES, MAX_STUDIO_FILES,
    Place, StudioManifest, check_rel, check_text_file, served_place,
};
use crate::atomic::{create_atomic, read_if_there, write_atomic};
use crate::error::{Error, Result};
use crate::rollback::Rollback;
use crate::smart::{MAX_FILE_BYTES, MAX_TOTAL_BYTES, SmartBytes, hash_bytes, list_files};
use crate::vault::Vault;

/// One file of a Studio.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioFile {
    /// Its path inside the project's folder, with `/`: `app/index.html`.
    pub path: String,
    pub size: u64,
}

/// What a Studio's folders hold.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioListing {
    pub folder: String,
    pub files: Vec<StudioFile>,
    pub total_bytes: u64,
    /// The manifest, when `app/manifest.json` is there and reads.
    pub manifest: Option<StudioManifest>,
    /// What is wrong with the manifest or the folders, one plain sentence each.
    pub problems: Vec<String>,
}

/// A file written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioWritten {
    /// Its path in the vault.
    pub path: String,
    /// Its path inside the project's folder.
    pub rel: String,
    /// The hash of what it holds now: the base of the next write.
    pub hash: String,
    pub created: bool,
    /// Something was written. False when the file already held these bytes.
    pub changed: bool,
}

/// A write that passed every check and has not been made yet.
pub(crate) struct Prepared {
    path: String,
    file: PathBuf,
    current: Option<Vec<u8>>,
}

/// Every file of the Studio's three folders, by path.
fn all_files(vault: &Vault, folder: &str) -> Result<Vec<StudioFile>> {
    let mut out = Vec::new();
    for dir in [APP_DIR, APPS_DIR, DATA_DIR] {
        for file in list_files(vault, &format!("projects/{folder}/{dir}"))? {
            out.push(StudioFile {
                path: format!("{dir}/{}", file.path),
                size: file.size,
            });
        }
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

/// The Studio's manifest; none when there is no `app/manifest.json`.
pub(crate) fn read_manifest(vault: &Vault, folder: &str) -> Result<Option<StudioManifest>> {
    let file = vault.tracked_file(&format!("projects/{folder}/{MANIFEST_FILE}"))?;
    if fs::metadata(&file).is_ok_and(|meta| meta.len() > MAX_FILE_BYTES) {
        return Err(Error::Invalid("manifest.json is too large".to_owned()));
    }
    let Some(bytes) = read_if_there(&file)? else {
        return Ok(None);
    };
    let text = String::from_utf8(bytes)
        .map_err(|_| Error::Invalid("manifest.json is not text".to_owned()))?;
    StudioManifest::parse(&text).map(Some)
}

/// What the Studio's folders hold, with the manifest and what is wrong.
pub(crate) fn list(vault: &Vault, folder: &str) -> Result<StudioListing> {
    let files = all_files(vault, folder)?;
    let mut problems = Vec::new();
    let manifest = match read_manifest(vault, folder) {
        Ok(Some(manifest)) => {
            problems.extend(manifest.validate());
            Some(manifest)
        }
        Ok(None) => {
            problems.push(format!(
                "{MANIFEST_FILE} is missing: a Studio reads and keeps nothing without one."
            ));
            None
        }
        Err(err) => {
            problems.push(err.to_string());
            None
        }
    };
    if !files.iter().any(|f| f.path == INDEX_FILE) {
        problems.push(format!(
            "{INDEX_FILE} is missing, so there is nothing to show."
        ));
    }
    if let Some(manifest) = &manifest {
        for app in &manifest.apps {
            let entry = format!("{}/index.html", app.dir);
            if !files.iter().any(|f| f.path == entry) {
                problems.push(format!("The app “{}” has no {entry}.", app.name));
            }
        }
    }
    for file in &files {
        if check_rel(&file.path).is_err() {
            problems.push(format!("{} is not a file a Studio may have.", file.path));
        }
    }
    if files.len() > MAX_STUDIO_FILES {
        problems.push(format!(
            "A Studio may hold at most {MAX_STUDIO_FILES} files."
        ));
    }
    Ok(StudioListing {
        folder: folder.to_owned(),
        total_bytes: files.iter().map(|f| f.size).sum(),
        files,
        manifest,
        problems,
    })
}

/// One file, read whole: its bytes and the hash a write of it is made against. A file over the size
/// one file may be is not read.
pub(crate) fn read_bytes(vault: &Vault, folder: &str, rel: &str) -> Result<SmartBytes> {
    check_rel(rel)?;
    let full = format!("projects/{folder}/{rel}");
    let file = vault.tracked_file(&full)?;
    let meta = fs::symlink_metadata(&file).map_err(|err| match err.kind() {
        std::io::ErrorKind::NotFound => Error::NotFound(full.clone()),
        _ => Error::Io(err),
    })?;
    if !meta.is_file() {
        return Err(Error::NotFound(full));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(Error::Invalid(format!(
            "{full} is larger than a file of a Studio may be, so it is not read"
        )));
    }
    let bytes = fs::read(&file)?;
    Ok(SmartBytes {
        path: rel.to_owned(),
        hash: hash_bytes(&bytes),
        bytes,
    })
}

/// The code a person's "Allow to run" is for: every file of `app/` and `apps/` that is served, by
/// path. What is not served (a file a Studio may not have) is not part of it.
pub(crate) fn code(vault: &Vault, folder: &str) -> Result<Vec<(String, Vec<u8>)>> {
    let mut out = Vec::new();
    for file in all_files(vault, folder)? {
        if served_place(&file.path).is_some() {
            out.push((
                file.path.clone(),
                read_bytes(vault, folder, &file.path)?.bytes,
            ));
        }
    }
    Ok(out)
}

/// What a file's bytes may be at that place: a size, and JSON for data and a manifest that passes
/// its checks.
fn check_content(rel: &str, place: Place, bytes: &[u8]) -> Result<()> {
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(Error::Invalid(format!(
            "A file of a Studio may be at most 2 MB; {rel} is larger"
        )));
    }
    if place == Place::Data {
        if bytes.len() > MAX_DATA_BYTES {
            return Err(Error::Invalid(format!(
                "A value of a Studio's data may be at most {} KB",
                MAX_DATA_BYTES / 1024
            )));
        }
        serde_json::from_slice::<serde_json::Value>(bytes)
            .map_err(|err| Error::Invalid(format!("{rel} must hold JSON: {err}")))?;
    }
    if rel == MANIFEST_FILE {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| Error::Invalid("manifest.json must be text".to_owned()))?;
        StudioManifest::check(text)?;
    }
    Ok(())
}

/// Checks a write of `bytes` to `rel` in the Studio of `folder` without making it: the form of the
/// path, the content, links and clashes of case, the sizes and `base_hash`. `base_hash` is the hash
/// of the file as the writer read it: `Some("")` says the file must not be there yet, `Some(hash)`
/// that it must still be what was read, and `None` that the writer does not care.
pub(crate) fn check_write(
    vault: &Vault,
    folder: &str,
    rel: &str,
    bytes: &[u8],
    base_hash: Option<&str>,
) -> Result<Prepared> {
    let place = check_text_file(rel)?;
    check_content(rel, place, bytes)?;
    let path = format!("projects/{folder}/{rel}");
    // Never through a link, and never into a private place.
    let file = vault.tracked_file(&path)?;
    let existing = all_files(vault, folder)?;
    // Two names that differ in case are one file on a Mac or in Windows.
    if let Some(twin) = existing
        .iter()
        .find(|f| f.path != rel && f.path.eq_ignore_ascii_case(rel))
    {
        return Err(Error::Invalid(format!(
            "{rel} differs from {} only in case, and a Mac or Windows computer keeps just one of them",
            twin.path
        )));
    }
    let meta = fs::symlink_metadata(&file).ok();
    if meta.as_ref().is_some_and(|meta| !meta.is_file()) {
        return Err(Error::Invalid(format!("{path} is not a file")));
    }
    // A file that is there and too big to have been read is not "absent": nobody could have read it, so a write over it (against
    // a hash or not) would replace what no one saw. It is refused, with its own reason.
    if meta
        .as_ref()
        .is_some_and(|meta| meta.len() > MAX_FILE_BYTES)
    {
        return Err(Error::Invalid(format!(
            "{path} is larger than a file of a Studio may be (2 MB), so it is not read and not written over. Make it smaller outside KastenFlow first"
        )));
    }
    let current = match &meta {
        Some(_) => read_if_there(&file)?,
        None => None,
    };
    match (base_hash, &meta) {
        (Some(""), Some(_)) => {
            return Err(Error::Invalid(format!(
                "{rel} is already there; read it and write it against the hash you read"
            )));
        }
        (Some(base), Some(_)) if !base.is_empty() => {
            if current.as_deref().map(hash_bytes).as_deref() != Some(base) {
                return Err(Error::Invalid(format!(
                    "{rel} changed since it was read, so it was not written over"
                )));
            }
        }
        (Some(base), None) if !base.is_empty() => return Err(Error::NotFound(path)),
        _ => {}
    }
    let others: Vec<&StudioFile> = existing.iter().filter(|f| f.path != rel).collect();
    let held: u64 = others.iter().map(|f| f.size).sum();
    if held + bytes.len() as u64 > MAX_TOTAL_BYTES {
        return Err(Error::Invalid(
            "A Studio's folders may hold at most 10 MB in all".to_owned(),
        ));
    }
    if meta.is_none() && others.len() + 1 > MAX_STUDIO_FILES {
        return Err(Error::Invalid(format!(
            "A Studio may hold at most {MAX_STUDIO_FILES} files"
        )));
    }
    Ok(Prepared {
        path,
        file,
        current,
    })
}

/// Writes `bytes` to `rel` in the Studio of `folder`, atomically: the file is whole before and
/// whole after. See `check_write` for `base_hash`.
pub(crate) fn write_one(
    vault: &Vault,
    folder: &str,
    rel: &str,
    bytes: &[u8],
    base_hash: Option<&str>,
) -> Result<StudioWritten> {
    let prepared = check_write(vault, folder, rel, bytes, base_hash)?;
    let created = prepared.current.is_none() && !prepared.file.exists();
    let changed = prepared.current.as_deref() != Some(bytes);
    if changed {
        if created {
            create_atomic(&prepared.file, bytes).map_err(|err| match err.kind() {
                std::io::ErrorKind::AlreadyExists => Error::Invalid(format!(
                    "{rel} was made by someone else just now, so it was not written over"
                )),
                _ => Error::Io(err),
            })?;
        } else {
            write_atomic(&prepared.file, bytes)?;
        }
    }
    Ok(StudioWritten {
        path: prepared.path,
        rel: rel.to_owned(),
        hash: hash_bytes(bytes),
        created: created && changed,
        changed,
    })
}

/// Checks the files of a Studio that does not exist yet, as the write ops would one by one: every
/// path and content, no name twice (case ignored), the sizes, and an `index.html` and a manifest.
pub(crate) fn check_new(files: &[(&str, &[u8])]) -> Result<()> {
    if files.len() > MAX_STUDIO_FILES {
        return Err(Error::Invalid(format!(
            "A Studio may hold at most {MAX_STUDIO_FILES} files"
        )));
    }
    let mut names = std::collections::HashSet::new();
    let mut held = 0u64;
    for (rel, bytes) in files {
        let place = check_text_file(rel)?;
        check_content(rel, place, bytes)?;
        if !names.insert(rel.to_ascii_lowercase()) {
            return Err(Error::Invalid(format!(
                "{rel} is sent twice (names that differ only in case are one file on a Mac or in Windows)"
            )));
        }
        held += bytes.len() as u64;
        if held > MAX_TOTAL_BYTES {
            return Err(Error::Invalid(
                "A Studio's folders may hold at most 10 MB in all".to_owned(),
            ));
        }
    }
    for needed in [INDEX_FILE, MANIFEST_FILE] {
        if !files.iter().any(|(rel, _)| *rel == needed) {
            return Err(Error::Invalid(format!("A Studio needs {needed}")));
        }
    }
    Ok(())
}

/// Writes `files` into the Studio of `folder`, which has none yet. Every file is new; what was
/// written is noted in `done`, so a later failure can put it back.
pub(crate) fn write_new(
    vault: &Vault,
    folder: &str,
    files: &[(&str, &[u8])],
    done: &mut Rollback,
) -> Result<Vec<StudioWritten>> {
    let mut out = Vec::with_capacity(files.len());
    for (rel, bytes) in files {
        let prepared = check_write(vault, folder, rel, bytes, Some(""))?;
        done.create(&vault.tracked_file(&prepared.path)?, bytes)?;
        out.push(StudioWritten {
            path: prepared.path,
            rel: (*rel).to_owned(),
            hash: hash_bytes(bytes),
            created: true,
            changed: true,
        });
    }
    Ok(out)
}
