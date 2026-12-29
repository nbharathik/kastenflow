//! Beside a backup file, for who wishes it, a ZIP of the vault's plain files:
//! it opens on any computer without this app or git. Written aside, read back
//! and only then given its name. It holds the files as the backup file's
//! newest entry has them, without the trash and without older versions.

use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::error::{Error, Result};
use crate::history::History;
use crate::time::Instant;

/// How many of its own each computer keeps: every one is a whole copy.
pub(super) const KEEP: usize = 3;

/// Files that are packed already and would only cost time.
const PACKED: &[&str] = &[
    "jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "mp3", "m4a", "ogg", "opus", "flac",
    "mp4", "m4v", "mov", "webm", "zip", "docx", "pptx", "xlsx", "epub", "woff2",
];

fn method(path: &str) -> CompressionMethod {
    let packed = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| PACKED.contains(&e.to_ascii_lowercase().as_str()));
    if packed {
        CompressionMethod::Stored
    } else {
        CompressionMethod::Deflated
    }
}

fn packing(err: zip::result::ZipError) -> Error {
    match err {
        zip::result::ZipError::Io(err) => err.into(),
        other => Error::Invalid(format!("The ZIP could not be written: {other}")),
    }
}

/// Writes the files of `head` into `target`, all of them under `folder`.
pub(super) fn write(
    history: &History,
    head: &str,
    folder: &str,
    target: &Path,
    now: Instant,
) -> Result<()> {
    let partial = PathBuf::from(format!("{}.partial", target.display()));
    let made = (|| {
        let files: Vec<String> = history
            .files_at(head)?
            .into_iter()
            .filter(|path| !path.starts_with(".trash/"))
            .collect();
        let mut zip = ZipWriter::new(BufWriter::new(File::create(&partial)?));
        let time = when(now);
        for path in &files {
            let Some(bytes) = history.blob_at(head, path)? else {
                return Err(Error::NotFound(path.clone()));
            };
            let options = SimpleFileOptions::default()
                .compression_method(method(path))
                .last_modified_time(time)
                .unix_permissions(0o644);
            zip.start_file(format!("{folder}/{path}"), options)
                .map_err(packing)?;
            zip.write_all(&bytes)?;
        }
        let out = zip.finish().map_err(packing)?;
        out.into_inner().map_err(|e| e.into_error())?.sync_all()?;
        read_back(&partial, files.len())?;
        crate::in_use::rename(&partial, target)?;
        Ok(())
    })();
    if made.is_err() {
        // Only the half-written file this write made.
        let _ = fs::remove_file(&partial);
    }
    made
}

/// Reads every file out of it once; the ZIP's own checksums tell a fault.
fn read_back(path: &Path, files: usize) -> Result<()> {
    let mut zip = ZipArchive::new(BufReader::new(File::open(path)?)).map_err(packing)?;
    if zip.len() != files {
        return Err(Error::Invalid("The ZIP did not read back the same".into()));
    }
    for i in 0..files {
        let mut file = zip.by_index(i).map_err(packing)?;
        std::io::copy(&mut file, &mut std::io::sink())?;
    }
    Ok(())
}

/// The time every file in it carries, from `20260925T101500Z`.
fn when(now: Instant) -> zip::DateTime {
    let text = now.compact();
    let part = |from: usize, to: usize| text.get(from..to).and_then(|t| t.parse::<u16>().ok());
    let small = |from: usize| part(from, from + 2).map(|n| n as u8);
    (|| {
        zip::DateTime::from_date_and_time(
            part(0, 4)?,
            small(4)?,
            small(6)?,
            small(9)?,
            small(11)?,
            small(13)?,
        )
        .ok()
    })()
    .unwrap_or_default()
}
