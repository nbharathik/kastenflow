//! What names a PDF follows it to its new path: links and paths in pages (its
//! highlight cards among them), whiteboards, decks, the figures clipped from it
//! and its reference in the managed bibliography. Every write is noted in the
//! op's rollback, and one that fails stops the rename.

use std::collections::{BTreeMap, HashSet};
use std::fs;

use super::Kasten;
use super::asset_files::{Card, read_card, walk};
use super::bibliography::managed_text;
use super::source_files::extension;
use super::sources::stem;
use crate::bib::{MANAGED, edit};
use crate::board::Canvas;
use crate::error::{Error, Result};
use crate::frontmatter::{split, still_readable};
use crate::rollback::Rollback;
use crate::sources::Moved;
use crate::vault::Vault;

/// Says which file stopped the op, since its name is not in the error.
pub(super) fn at<T>(path: &str, result: std::io::Result<T>) -> Result<T> {
    result.map_err(|err| {
        Error::Invalid(format!(
            "{path} could not be written, so nothing was renamed: {err}"
        ))
    })
}

impl Kasten {
    /// The managed file's references to the PDF name its new path. One that
    /// went with it only by its name (`key.pdf`, or a file of that name
    /// elsewhere) gets the path, or they would part. True when it was written.
    pub(super) fn relink_reference(
        &self,
        vault: &Vault,
        source: &str,
        to: &str,
        pdfs: &[String],
        (moved, unique): (&Moved, bool),
        done: &mut Rollback,
    ) -> Result<bool> {
        let bibliography = self.bibliography()?;
        // One that cannot be read is not edited, and goes with no PDF either.
        if !bibliography.managed.exists || bibliography.managed.problem.is_some() {
            return Ok(false);
        }
        let before = managed_text(vault)?.text;
        let mut text = before.clone();
        let mut seen = HashSet::new();
        for entry in &bibliography.managed.entries {
            if !seen.insert(entry.key.as_str()) {
                continue;
            }
            let read = entry.fields.get("file").map_or("", String::as_str);
            // One this long was read cut short: written back, it would lose
            // its end, and the PDF may be named in what was not read.
            if read.len() + char::MAX.len_utf8() > slides_bib::MOST_VALUE {
                let Some(whole) = edit::whole_value(&text, &entry.key, "file") else {
                    return Err(Error::Invalid(format!(
                        "The file field of {} in {MANAGED} is too long to be read, so nothing was renamed",
                        entry.key
                    )));
                };
                if let Some(file) =
                    reference_file(&entry.key, &whole, source, to, pdfs, moved, unique)
                {
                    text = edit::set_whole_value(&text, &entry.key, "file", &file)?;
                }
            } else if let Some(file) =
                reference_file(&entry.key, read, source, to, pdfs, moved, unique)
            {
                let change = BTreeMap::from([("file".to_owned(), Some(file))]);
                text = edit::set_fields(&text, &entry.key, &change)?;
            }
        }
        if text == before {
            return Ok(false);
        }
        let file = vault.file_of(MANAGED, &[".bib"])?;
        at(
            MANAGED,
            done.write(&file, text.as_bytes(), Some(before.into_bytes())),
        )?;
        Ok(true)
    }
}

/// The pages that name the PDF, rewritten. One that cannot be written stops
/// the rename: it would be left with a link to nothing.
pub(super) fn relink_notes(
    vault: &Vault,
    source: &str,
    moved: &Moved,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut out = Vec::new();
    for stat in vault.files(".md")? {
        if stat.size > crate::vault::MOST_NOTE_BYTES {
            continue;
        }
        let path = stat.path;
        let file = vault.path_of(&path)?;
        let Ok(text) = crate::note_text::read(&file) else {
            continue;
        };
        // Every way to name a PDF has its ending as it is.
        if !text.contains(extension(source)) {
            continue;
        }
        let parts = split(&text);
        let front = moved.front(&path, parts.prefix);
        let body = moved.body(&path, parts.body);
        if front.is_none() && body.is_none() {
            continue;
        }
        let front = front.as_deref().unwrap_or(parts.prefix);
        still_readable(parts.prefix, front)?;
        let new = format!("{front}{}", body.as_deref().unwrap_or(parts.body));
        at(
            &path,
            done.write(&file, new.as_bytes(), Some(text.clone().into_bytes())),
        )?;
        out.push(path);
    }
    Ok(out)
}

/// The whiteboards that show the PDF or link to it, rewritten.
pub(super) fn relink_boards(
    vault: &Vault,
    source: &str,
    to: &str,
    moved: &Moved,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let moves = [(source.to_owned(), to.to_owned())];
    let mut out = Vec::new();
    for stat in vault.files(".canvas")? {
        let Ok(text) = crate::board::board_text(vault, &stat.path) else {
            continue;
        };
        if !text.contains(extension(source)) {
            continue;
        }
        let Ok(mut canvas) = Canvas::parse(&text) else {
            continue;
        };
        let cards = canvas.relink(&moves);
        if cards + canvas.change_texts(|words| moved.body(&stat.path, words)) == 0 {
            continue;
        }
        let file = vault.file_of(&stat.path, &[".canvas"])?;
        at(
            &stat.path,
            done.write(&file, canvas.to_text().as_bytes(), Some(text.into_bytes())),
        )?;
        out.push(stat.path);
    }
    Ok(out)
}

/// The decks with a link to a place in the PDF, rewritten.
pub(super) fn relink_decks(
    vault: &Vault,
    moved: &Moved,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut out = Vec::new();
    for stat in vault.files(".deck")? {
        let file = vault.file_of(&stat.path, &[".deck"])?;
        let Ok(text) = fs::read_to_string(&file) else {
            continue;
        };
        if let Some(new) = moved.kasten_links(&text) {
            at(
                &stat.path,
                done.write(&file, new.as_bytes(), Some(text.into_bytes())),
            )?;
            out.push(stat.path);
        }
    }
    Ok(out)
}

/// The sidecars of figures clipped from the PDF, rewritten.
pub(super) fn relink_figures(
    vault: &Vault,
    source: &str,
    to: &str,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut out = Vec::new();
    for found in walk(vault) {
        let Ok(Card::Fine(mut card)) = read_card(vault, &found.rel) else {
            continue;
        };
        if card.clip().is_none_or(|clip| clip.pdf != source) {
            continue;
        }
        let Some(rel) = slides_assets::sidecar_path(&found.rel) else {
            continue;
        };
        let file = vault.file_of(&rel, &[".json"])?;
        let before = fs::read(&file)?;
        card.set_clip_pdf(to);
        at(
            &rel,
            done.write(&file, card.to_text().as_bytes(), Some(before)),
        )?;
        out.push(rel);
    }
    Ok(out)
}

/// The `file` field that keeps the entry `key`, whose field is `file` now, with
/// the PDF under its new path; None when the entry goes with another PDF or
/// none, or stays with this one.
fn reference_file(
    key: &str,
    file: &str,
    source: &str,
    to: &str,
    pdfs: &[String],
    moved: &Moved,
    unique: bool,
) -> Option<String> {
    if let Some(followed) = moved.bib_file(file) {
        return Some(followed);
    }
    // As the References view pairs them: by a path in the field, then by a
    // file's name, then by the key.
    let named: Vec<String> = file
        .split(';')
        .flat_map(|piece| std::iter::once(piece).chain(piece.split(':')))
        .map(|piece| piece.trim().replace('\\', "/"))
        .filter(|path| path.to_ascii_lowercase().ends_with(".pdf"))
        .collect();
    if named.iter().any(|path| pdfs.contains(path)) {
        return None;
    }
    let name = |path: &str| path.rsplit('/').next().unwrap_or(path).to_lowercase();
    let by_name = |path: &String| {
        let mut same = pdfs.iter().filter(|pdf| name(pdf) == name(path));
        same.next().filter(|_| same.next().is_none())
    };
    let goes = match named.iter().find_map(by_name) {
        Some(pdf) => pdf == source,
        None => unique && key.to_lowercase() == stem(source).to_lowercase(),
    };
    goes.then(|| {
        if file.trim().is_empty() {
            to.to_owned()
        } else {
            format!("{file};{to}")
        }
    })
}
