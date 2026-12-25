//! Writing an import of a bundle, inside the engine's lock: every file is checked
//! against the manifest again as it is read, rewritten where the import settled a
//! name, and created new (nothing is replaced); the works go on the end of the managed
//! bibliography. The paths written go into the import's one commit. An import that
//! fails part way is put back, so it can be tried again.

use std::fs;
use std::io::ErrorKind;

use serde_json::{Map, Value};
use slides_assets::{Sidecar, sha256_hex};

use super::import::Prepared;
use super::places::{How, Move};
use super::rewrite;
use crate::animation::{self, AnimationEdit};
use crate::bib::{MANAGED, edit};
use crate::cite;
use crate::deck;
use crate::engine::SMART_PROJECT_KEY;
use crate::error::{Error, Result};
use crate::frontmatter::{join, read_map, set_key, split};
use crate::import::unfinished::{self, Coming, Mark};
use crate::import::watch::{ImportStage, Watch};
use crate::note::content_hash;
use crate::ops::eol_of;
use crate::rollback::Rollback;
use crate::trash::naming::Places;
use crate::vault::Vault;

fn stale() -> Error {
    Error::Invalid("The vault changed while the import was being prepared; import again".to_owned())
}

/// An animation whose inputs name the files that came in under another name; none
/// when it names none of them. The program itself is never touched.
fn inputs_renamed(text: &str, files: &[(String, String)]) -> Option<String> {
    let mut inputs = animation::read(text).ok()?.settings.remove("inputs")?;
    let mut changed = false;
    for input in inputs.as_array_mut()? {
        let Some(Value::String(asset)) = input.get_mut("asset") else {
            continue;
        };
        if let Some((_, new)) = files.iter().find(|(old, _)| old == asset) {
            asset.clone_from(new);
            changed = true;
        }
    }
    let edit = AnimationEdit {
        settings: Some(Map::from_iter([("inputs".to_owned(), inputs)])),
        ..AnimationEdit::default()
    };
    changed.then(|| animation::edit(text, &edit).ok())?
}

/// Where the project's folder and the files that had to be renamed are now.
fn places(prepared: &Prepared) -> Places {
    let folder = (prepared.slug != prepared.old_folder)
        .then_some((prepared.old_folder.as_str(), prepared.slug.as_str()));
    // In the pages of a bundle a bare file name means the file that came with them.
    let name = |path: &'_ str| path.rfind('/').map_or(0, |at| at + 1);
    let names = prepared
        .files
        .iter()
        .map(|(old, new)| (&old[name(old)..], &new[name(new)..]));
    Places::new(folder, prepared.files.iter()).with_names(names)
}

/// The text of a file with what the import settled written in it. A skill arrives switched off: what another person
/// wrote instructs an assistant only once this one has switched it on.
/// A project's own word on smart pages stays behind too: whether pages run code here is for the person here to say.
fn rewritten(prepared: &Prepared, file: &Move, bytes: Vec<u8>) -> Vec<u8> {
    let out = settled(prepared, file, bytes);
    let out = if file.to == format!("projects/{}/_project.md", prepared.slug) {
        without_smart_switch(out)
    } else {
        out
    };
    if !crate::note_name::is_note(&file.to) {
        return out;
    }
    match crate::note_text::decode(out.clone()) {
        Some((text, _)) => {
            let off = crate::skills::switched_off(text.clone());
            if off == text { out } else { off.into_bytes() }
        }
        None => out,
    }
}

/// A project page without the key that turns smart pages on or off for it; every other byte stays.
fn without_smart_switch(bytes: Vec<u8>) -> Vec<u8> {
    let Some((text, _)) = crate::note_text::decode(bytes.clone()) else {
        return bytes;
    };
    let parts = split(&text);
    if !read_map(parts.prefix).is_ok_and(|keys| keys.contains_key(SMART_PROJECT_KEY)) {
        return bytes;
    }
    let eol = eol_of(&text);
    join(
        &set_key(parts.prefix, SMART_PROJECT_KEY, None, eol),
        parts.body,
        eol,
    )
    .into_bytes()
}

fn settled(prepared: &Prepared, file: &Move, bytes: Vec<u8>) -> Vec<u8> {
    if file.how == How::Plain {
        return bytes;
    }
    let Ok(text) = std::str::from_utf8(&bytes) else {
        return bytes;
    };
    let mut out = text.to_owned();
    if file.how == How::Card {
        for (old, new) in &prepared.keys {
            if let Ok(mut card) = Sidecar::parse(&out)
                && card.citation_key() == Some(old.as_str())
            {
                card.set_citation_key(Some(new));
                out = card.to_text();
            }
        }
    } else if file.how == How::Animation {
        if let Some(next) = inputs_renamed(text, &prepared.files) {
            out = next;
        }
    } else {
        out = rewrite::ids(&out, &prepared.ids);
        // Only where the text names a file: a web address or code that looks like one stays.
        let places = places(prepared);
        if !places.is_empty() {
            let moved = if file.how == How::Note {
                places.in_page(&out)
            } else {
                places.in_json(&out)
            };
            out = moved.unwrap_or(out);
        }
        for (old, new) in &prepared.keys {
            match file.how {
                How::Note => out = cite::rename_in(&out, old, new).0,
                How::Deck => {
                    if let Some(next) = deck::cites::swap_keys(&out, old, new) {
                        out = next;
                    }
                }
                _ => {}
            }
        }
    }
    if out.as_bytes() == bytes.as_slice() {
        bytes
    } else {
        out.into_bytes()
    }
}

/// Writes the import; gives the paths written. All of it or none, also when `watch` stops it.
pub(crate) fn write(vault: &Vault, prepared: &Prepared, watch: &Watch) -> Result<Vec<String>> {
    let root = vault.root();
    if root.join("projects").join(&prepared.slug).exists() {
        return Err(stale());
    }
    for file in &prepared.moves {
        if root.join(&file.to).exists() {
            return Err(stale());
        }
    }
    let works = works(vault, prepared)?;
    if let Some((path, _)) = &prepared.report
        && root.join(path).exists()
    {
        return Err(stale());
    }
    let mut coming = Vec::new();
    for (i, file) in prepared.moves.iter().enumerate() {
        watch.step(ImportStage::Preparing, i, prepared.moves.len())?;
        coming.push(Coming {
            path: file.to.clone(),
            mark: Mark::of(&bytes_of(prepared, file)?),
            before: None,
        });
    }
    coming.extend(prepared.report.iter().map(|(path, text)| Coming {
        path: path.clone(),
        mark: Mark::of(text.as_bytes()),
        before: None,
    }));
    coming.extend(works.iter().map(|(before, text)| Coming {
        path: MANAGED.to_owned(),
        mark: Mark::of(text.as_bytes()),
        before: before.clone(),
    }));
    unfinished::begin(vault, &prepared.summary.project, coming)?;
    let mut done = Rollback::default();
    let written = write_all(vault, prepared, works, watch, &mut done);
    if written.is_err() {
        done.put_back();
    }
    written
}

/// What a file of the bundle holds here, once it is checked and rewritten.
fn bytes_of(prepared: &Prepared, file: &Move) -> Result<Vec<u8>> {
    let from = prepared
        .root
        .join(file.from.replace('/', std::path::MAIN_SEPARATOR_STR));
    let bytes = fs::read(&from)?;
    if sha256_hex(&bytes) != file.sha256 {
        return Err(Error::Invalid(format!(
            "{} changed while it was being imported. Nothing was imported",
            file.from
        )));
    }
    Ok(rewritten(prepared, file, bytes))
}

/// The managed bibliography with the bundle's works at its end, and what it
/// holds now; none when the bundle brings no works.
fn works(vault: &Vault, prepared: &Prepared) -> Result<Option<(Option<String>, String)>> {
    let Some(bib) = &prepared.bib else {
        return Ok(None);
    };
    let before = match fs::read(vault.file_of(MANAGED, &[".bib"])?) {
        Ok(bytes) => Some(String::from_utf8(bytes).map_err(|_| {
            Error::Invalid(format!("{MANAGED} is not UTF-8 text, so it is not edited"))
        })?),
        Err(err) if err.kind() == ErrorKind::NotFound => None,
        Err(err) => return Err(err.into()),
    };
    let mut text = before.clone().unwrap_or_default();
    if content_hash(&text) != bib.base_hash {
        return Err(stale());
    }
    for chunk in &bib.chunks {
        text = edit::append(&text, chunk);
    }
    Ok(Some((before, text)))
}

fn write_all(
    vault: &Vault,
    prepared: &Prepared,
    works: Option<(Option<String>, String)>,
    watch: &Watch,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut paths = Vec::new();
    let total = prepared.moves.len();
    let taken = |err: std::io::Error| match err.kind() {
        ErrorKind::AlreadyExists => stale(),
        _ => err.into(),
    };
    for (i, file) in prepared.moves.iter().enumerate() {
        watch.step(ImportStage::Writing, i, total)?;
        let bytes = bytes_of(prepared, file)?;
        done.create(&vault.file_of(&file.to, &[""])?, &bytes)
            .map_err(taken)?;
        paths.push(file.to.clone());
    }
    if let Some((path, text)) = &prepared.report {
        done.create(&vault.file_of(path, &[".md"])?, text.as_bytes())
            .map_err(taken)?;
        paths.push(path.clone());
    }
    if let Some((before, text)) = works {
        let file = vault.file_of(MANAGED, &[".bib"])?;
        done.write(&file, text.as_bytes(), before.map(String::into_bytes))?;
        paths.push(MANAGED.to_owned());
    }
    watch.step(ImportStage::Saving, total, total)?;
    Ok(paths)
}
