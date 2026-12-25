//! Reading the folder's files. What holds notes is read as text (UTF-8, or
//! UTF-16 as Windows' Notepad once wrote it); everything else is copied
//! later, straight from where it is.

use std::fs;

use super::ImportKind;
use super::plan::MAX_FILE_BYTES;
use super::walk::SourceFile;
use super::warnings::{Warn, Warnings};
use super::watch::{ImportStage, Watch};
use crate::error::Result;

/// A file of the folder, with its text when it is one that holds notes.
#[derive(Debug)]
pub(crate) struct Loaded {
    pub file: SourceFile,
    pub text: Option<String>,
}

/// An Evernote notebook with its pictures is one file: more is read of it
/// than of any single attachment.
const MAX_NOTEBOOK_BYTES: u64 = 1024 * 1024 * 1024;

/// Whether a file with this extension holds notes, in this kind of folder.
fn holds_notes(kind: ImportKind, ext: &str) -> bool {
    match ext {
        "md" | "markdown" | "canvas" => kind != ImportKind::Heptabase,
        "csv" => kind == ImportKind::Notion,
        "html" | "htm" | "txt" => kind == ImportKind::Markdown,
        "json" => kind == ImportKind::Roam,
        "enex" => kind == ImportKind::Evernote,
        _ => false,
    }
}

pub(crate) fn load(
    files: Vec<SourceFile>,
    kind: ImportKind,
    watch: &Watch,
    warnings: &mut Warnings,
) -> Result<Vec<Loaded>> {
    let total = files.len();
    let mut out = Vec::with_capacity(total);
    for (i, file) in files.into_iter().enumerate() {
        watch.step(ImportStage::Reading, i, total)?;
        let ext = file.ext();
        let most = if ext == "enex" {
            MAX_NOTEBOOK_BYTES
        } else {
            MAX_FILE_BYTES
        };
        if file.size > most && kind != ImportKind::Heptabase {
            warnings.add(Warn::TooBig, &file.rel);
            continue;
        }
        let text = if holds_notes(kind, &ext) {
            let Some(text) = fs::read(&file.abs).ok().and_then(as_text) else {
                // In an older encoding, or not text at all: kept as the file it is.
                if matches!(ext.as_str(), "html" | "htm" | "txt" | "csv") {
                    out.push(Loaded { file, text: None });
                    continue;
                }
                let what = if ext == "canvas" {
                    Warn::BadBoard
                } else {
                    Warn::NotText
                };
                warnings.add(what, &file.rel);
                continue;
            };
            Some(text)
        } else {
            None
        };
        out.push(Loaded { file, text });
    }
    Ok(out)
}

/// UTF-8, or UTF-16 that starts with its byte-order mark.
fn as_text(bytes: Vec<u8>) -> Option<String> {
    let wide = |read: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| read(*pair))
            .collect();
        String::from_utf16(&units).ok()
    };
    match bytes.get(..2) {
        Some([0xff, 0xfe]) => wide(u16::from_le_bytes),
        Some([0xfe, 0xff]) => wide(u16::from_be_bytes),
        _ => String::from_utf8(bytes).ok(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_utf8_and_notepads_utf16() {
        assert_eq!(as_text(b"caf\xc3\xa9".to_vec()).as_deref(), Some("café"));
        assert_eq!(
            as_text(vec![0xff, 0xfe, b'h', 0, 0xe9, 0]).as_deref(),
            Some("hé")
        );
        assert_eq!(as_text(vec![b'a', 0xe9, b'b']), None);
    }
}
