//! Putting trashed files back: a note with the sub-pages that went with it,
//! a whole project, a board, a deck, or a diagram with its picture. Each file
//! returns to its original path, or beside it under a free name when that is
//! taken.

use std::fs;
use std::path::Path;

use super::merge::BeforeMove;
use super::{Together, in_stamp, notes_of, project};
use crate::error::{Error, Result};
use crate::note::NoteFile;
use crate::ops::{folder_of, free_file};
use crate::rollback::Rollback;
use crate::studio::folder_of_page;
use crate::vault::Vault;

/// A trashed path's time stamp and original path, checked: the original
/// must be a plain vault path of the kind `ext`.
fn parts<'a>(vault: &Vault, trashed: &'a str, ext: &str) -> Result<(&'a str, &'a str)> {
    let invalid = || Error::InvalidPath(trashed.to_owned());
    let rest = trashed.strip_prefix(".trash/").ok_or_else(invalid)?;
    let (when, original) = rest.split_once('/').ok_or_else(invalid)?;
    if when.is_empty() || when.contains(['.', '\\', ':']) {
        return Err(invalid());
    }
    vault.file_of(original, &[ext])?;
    Ok((when, original))
}

/// What putting a trashed note back did.
#[derive(Debug)]
pub(crate) struct Back {
    /// Where the note is now.
    pub note: String,
    /// Every file that came back, as (trashed, restored) paths.
    pub moves: Vec<(String, String)>,
    /// Files elsewhere in the vault that were written because they name
    /// files of a project that took another folder.
    pub rewritten: Vec<String>,
    /// A project's folder name before and now, when another has its name.
    pub renamed: Option<(String, String)>,
}

/// Puts a trashed note back where it was, or beside it under a free name,
/// with the sub-pages that went to the trash with it and each page's comments
/// and highlights files, which follow the page to its new name; a project's
/// page brings the whole project (`project::bring_back`). Every step is noted
/// in `done`: the caller puts them back when this fails or a later step of
/// its op does, and calls `tidy` when all is well. `before` is asked before
/// anything of a project moves.
pub(crate) fn bring_back(
    vault: &Vault,
    trashed: &str,
    before: BeforeMove,
    done: &mut Rollback,
) -> Result<Back> {
    let (when, original) = parts(vault, trashed, ".md")?;
    if let Some(name) = folder_of_page(original) {
        return project::bring_back(vault, when, name, before, done);
    }
    let notes = notes_of(vault, when)?;
    let top = notes
        .iter()
        .position(|note| note.path == original)
        .ok_or_else(|| Error::NotFound(trashed.to_owned()))?;
    let together = Together::new(notes.iter().map(|n| (n.path.as_str(), Some(n))).collect());
    let mut moves = Vec::new();
    for i in together.with(top) {
        let from = in_stamp(when, &notes[i].path);
        moves.extend(place_page(vault, from, done)?);
    }
    Ok(Back {
        note: moves[0].1.clone(),
        moves,
        rewritten: Vec::new(),
        renamed: None,
    })
}

/// Moves a trashed page back, and its comments, highlights and code beside
/// it, under its new name when it has one. Returns each file's (trashed,
/// restored) path, the page's first.
pub(super) fn place_page(
    vault: &Vault,
    trashed: String,
    done: &mut Rollback,
) -> Result<Vec<(String, String)>> {
    let to = place_back(vault, &trashed, ".md", done)?;
    let mut moves = vec![(trashed, to)];
    let carried = crate::companions::carry(vault, &moves, done)?;
    moves.extend(carried);
    Ok(moves)
}

/// `bring_back` as an op of its own: all of it or nothing. Returns the note
/// and every (trashed, restored) path, a page's files after the page's.
pub fn restore_note_with_sub_pages(
    vault: &Vault,
    trashed: &str,
) -> Result<(NoteFile, Vec<(String, String)>)> {
    whole(vault, trashed, |done| {
        let back = bring_back(vault, trashed, &|_, _, _| Ok(()), done)?;
        Ok((vault.read(&back.note)?, back.moves))
    })
}

/// Runs `steps`, which note what they do in the rollback they are given: a
/// failure puts all of it back, and a success leaves no empty folders in the
/// trash.
fn whole<T>(
    vault: &Vault,
    trashed: &str,
    steps: impl FnOnce(&mut Rollback) -> Result<T>,
) -> Result<T> {
    let mut done = Rollback::default();
    let restored = steps(&mut done);
    match restored {
        Ok(_) => tidy(vault, trashed),
        Err(_) => done.put_back(),
    }
    restored
}

/// Puts a file of a smart page's folder back where it was, from the trash
/// (`.trash/<time>/<page>.smart/<file>`). It never replaces a file, and its
/// page has to be there. Returns the path it came back to.
pub fn restore_smart_file(vault: &Vault, trashed: &str) -> Result<String> {
    let invalid = || Error::InvalidPath(trashed.to_owned());
    let rest = trashed.strip_prefix(".trash/").ok_or_else(invalid)?;
    let (when, original) = rest.split_once('/').ok_or_else(invalid)?;
    if when.is_empty() || when.contains(['.', '\\', ':']) || !crate::companions::in_folder(original)
    {
        return Err(invalid());
    }
    // Where it was: below a folder named for a page that has to be there.
    let folder_end = original
        .match_indices('/')
        .map(|(at, _)| &original[..at])
        .find(|dir| crate::companions::in_folder(&format!("{dir}/x")))
        .ok_or_else(invalid)?;
    let page = format!(
        "{}.md",
        &folder_end[..folder_end.len() - crate::smart::SMART_DIR_SUFFIX.len()]
    );
    if !vault.exists(&page) {
        return Err(Error::Invalid(format!(
            "The page {page} is not in the vault, so the file cannot go back beside it. Restore the page first"
        )));
    }
    let source = vault.tracked_file(trashed)?;
    if !fs::symlink_metadata(&source).is_ok_and(|meta| meta.is_file()) {
        return Err(Error::NotFound(trashed.to_owned()));
    }
    crate::smart::check_path(&original[folder_end.len() + 1..])?;
    let destination = vault.tracked_file(original)?;
    if fs::symlink_metadata(&destination).is_ok() {
        return Err(Error::Invalid(format!(
            "{original} is already there, so the file from the trash cannot replace it"
        )));
    }
    whole(vault, trashed, |done| {
        done.rename(&source, &destination)?;
        Ok(())
    })?;
    Ok(original.to_owned())
}

/// Puts a trashed note back where it was, or beside it under a free name.
pub fn restore_note(vault: &Vault, trashed: &str) -> Result<NoteFile> {
    restore_note_with_sub_pages(vault, trashed).map(|(note, _)| note)
}

/// Puts a trashed board back; returns where it went.
pub fn restore_board(vault: &Vault, trashed: &str) -> Result<String> {
    restore_file(vault, trashed, ".canvas")
}

/// Puts a trashed deck back, with the scripts folder that went to the trash with it, which follows the deck to its new name
/// when it has one. Returns where the deck went and every (trashed, restored) path, the deck's first.
pub fn restore_deck(vault: &Vault, trashed: &str) -> Result<(String, Vec<(String, String)>)> {
    whole(vault, trashed, |done| {
        let to = place_back(vault, trashed, ".deck", done)?;
        let mut moves = vec![(trashed.to_owned(), to.clone())];
        moves.extend(crate::deck::carry_scripts(vault, trashed, &to, done)?);
        Ok((to, moves))
    })
}

/// Puts a trashed saved collection back; returns where it went. Only a file
/// that was a collection's (`views/<name>.yaml`) is put back.
pub fn restore_collection(vault: &Vault, trashed: &str) -> Result<String> {
    let (_, original) = parts(vault, trashed, ".yaml")?;
    if !crate::collections::is_path(original) {
        return Err(Error::InvalidPath(trashed.to_owned()));
    }
    restore_file(vault, trashed, ".yaml")
}

/// Puts a trashed animation back with the sidecar that went with it, under
/// the name `free` gives for its folder and stem; returns every (trashed,
/// restored) move, the animation's first.
pub fn restore_animation(
    vault: &Vault,
    trashed: &str,
    free: impl FnOnce(&str, &str) -> String,
) -> Result<Vec<(String, String)>> {
    use crate::animation::EXT;
    let (_, original) = parts(vault, trashed, EXT)?;
    let source = vault.tracked_file(trashed)?;
    if !source.is_file() {
        return Err(Error::NotFound(trashed.to_owned()));
    }
    let name = original.rsplit('/').next().unwrap_or(original);
    let to = free(folder_of(original), &name[..name.len() - EXT.len()]);
    let card = |path: &str| {
        slides_assets::sidecar_path(path).ok_or_else(|| Error::InvalidPath(path.to_owned()))
    };
    let (card_from, card_to) = (card(trashed)?, card(&to)?);
    let card_source = vault.tracked_file(&card_from).ok().filter(|p| p.is_file());
    let card_target = vault.file_of(&card_to, &[".json"])?;
    whole(vault, trashed, |done| {
        done.rename(&source, &vault.file_of(&to, &[EXT])?)?;
        let mut moves = vec![(trashed.to_owned(), to.clone())];
        // A sidecar left at the new place says nothing of this file and is not written over.
        if let Some(card_source) = card_source.filter(|_| !card_target.exists()) {
            done.rename(&card_source, &card_target)?;
            moves.push((card_from, card_to));
        }
        Ok(moves)
    })
}

/// Puts a trashed file of `assets/` back with the sidecar that went with it,
/// beside its old place under a free name when that is taken; returns every
/// (trashed, restored) move, the file's first. The caller puts the steps in
/// `done` back when this fails or a later step does.
pub(crate) fn bring_back_asset(
    vault: &Vault,
    trashed: &str,
    done: &mut Rollback,
) -> Result<Vec<(String, String)>> {
    let (_, original) = parts(vault, trashed, "")?;
    if !super::is_asset(original) {
        return Err(Error::InvalidPath(trashed.to_owned()));
    }
    let name = original.rsplit('/').next().unwrap_or(original);
    let ext = if crate::animation::is_path(original) {
        crate::animation::EXT
    } else {
        name.rfind('.').map_or("", |at| &name[at..])
    };
    let to = place_back(vault, trashed, ext, done)?;
    let mut moves = vec![(trashed.to_owned(), to.clone())];
    let cards = slides_assets::sidecar_path(trashed).zip(slides_assets::sidecar_path(&to));
    if let Some((from, card)) = cards {
        let source = vault.tracked_file(&from)?;
        let target = vault.file_of(&card, &[".json"])?;
        // A sidecar left at the new place says nothing of this file and is not written over.
        if source.is_file() && !target.exists() {
            done.rename(&source, &target)?;
            moves.push((from, card));
        }
    }
    Ok(moves)
}

/// Asked with every (trashed, restored) move before the first is made.
type BeforeMoves<'a> = dyn Fn(&[(String, String)], &mut Rollback) -> Result<()> + 'a;

/// Puts a trashed PDF back with the highlights file that went with it, under
/// the name `free` gives for where it was; returns every (trashed, restored)
/// move, the PDF's first. Every step is noted in `done`: the caller puts them
/// back when this fails or a later step of its op does, and calls `tidy` when
/// all is well. `before` is asked with the moves before anything moves.
pub(crate) fn restore_pdf(
    vault: &Vault,
    trashed: &str,
    free: impl FnOnce(&str) -> Result<String>,
    before: &BeforeMoves<'_>,
    done: &mut Rollback,
) -> Result<Vec<(String, String)>> {
    use crate::companions::HIGHLIGHTS;
    let (when, original) = trashed
        .strip_prefix(".trash/")
        .and_then(|rest| rest.split_once('/'))
        .ok_or_else(|| Error::InvalidPath(trashed.to_owned()))?;
    crate::sources::sidecar_of(original)?;
    let ext = &original[original.len() - ".pdf".len()..];
    let (when, original) = parts(vault, &in_stamp(when, original), ext)
        .map(|(when, original)| (when.to_owned(), original.to_owned()))?;
    let source = vault.tracked_file(trashed)?;
    if !source.is_file() {
        return Err(Error::NotFound(trashed.to_owned()));
    }
    let to = free(&original)?;
    let marks = in_stamp(&when, &crate::sources::sidecar_of(&original)?);
    let marks_to = crate::sources::sidecar_of(&to)?;
    let marks_source = vault.tracked_file(&marks).ok().filter(|p| p.is_file());
    let mut files = vec![(source, vault.file_of(&to, &[ext])?)];
    let mut moves = vec![(trashed.to_owned(), to)];
    if let Some(marks_source) = marks_source {
        files.push((marks_source, vault.file_of(&marks_to, &[HIGHLIGHTS])?));
        moves.push((marks, marks_to));
    }
    before(&moves, done)?;
    for (from, to) in &files {
        done.rename(from, to)?;
    }
    Ok(moves)
}

/// Puts a trashed diagram back with its picture, under a name that is free
/// for both; returns where the source went and every (trashed, restored)
/// move. A picture trashed on its own comes back alone.
pub fn restore_diagram(vault: &Vault, trashed: &str) -> Result<(String, Vec<(String, String)>)> {
    use crate::diagrams::{EXT, SIDECAR_EXT, free_pair, sidecar_of, stem_of_path};
    if trashed.ends_with(SIDECAR_EXT) {
        let to = restore_file(vault, trashed, SIDECAR_EXT)?;
        return Ok((to.clone(), vec![(trashed.to_owned(), to)]));
    }
    let (_, original) = parts(vault, trashed, EXT)?;
    let source = vault.tracked_file(trashed)?;
    if !source.is_file() {
        return Err(Error::NotFound(trashed.to_owned()));
    }
    let picture_trashed = sidecar_of(trashed);
    let picture = vault
        .tracked_file(&picture_trashed)
        .ok()
        .filter(|p| p.is_file());
    let target = free_pair(vault, folder_of(original), stem_of_path(original));
    whole(vault, trashed, |done| {
        done.rename(&source, &vault.file_of(&target, &[EXT])?)?;
        let mut moves = vec![(trashed.to_owned(), target.clone())];
        if let Some(picture) = &picture {
            let to = sidecar_of(&target);
            done.rename(picture, &vault.file_of(&to, &[SIDECAR_EXT])?)?;
            moves.push((picture_trashed, to));
        }
        Ok((target, moves))
    })
}

fn restore_file(vault: &Vault, trashed: &str, ext: &str) -> Result<String> {
    whole(vault, trashed, |done| place_back(vault, trashed, ext, done))
}

/// Moves a trashed file of the kind `ext` back; returns where it went.
fn place_back(vault: &Vault, trashed: &str, ext: &str, done: &mut Rollback) -> Result<String> {
    let (_, original) = parts(vault, trashed, ext)?;
    // The trashed file is never reached through a link.
    let source = vault.tracked_file(trashed)?;
    if !source.is_file() {
        return Err(Error::NotFound(trashed.to_owned()));
    }
    // A page also keeps off the name of a comments or highlights file that is
    // there, so it never takes a stray one for its own.
    let taken = vault.file_of(original, &[ext])?.exists()
        || (ext == ".md" && crate::companions::name_taken(vault, original))
        || (ext == ".deck" && crate::deck::scripts_dir_taken(vault, original));
    let target = if taken {
        let stem = original.rsplit('/').next().unwrap_or(original);
        let stem = if ext == crate::note_name::NOTE_EXT {
            crate::note_name::note_stem(stem).unwrap_or(stem)
        } else {
            stem.strip_suffix(ext).unwrap_or(stem)
        };
        free_file(vault, folder_of(original), stem, ext)
    } else {
        original.to_owned()
    };
    done.rename(&source, &vault.file_of(&target, &[ext])?)?;
    Ok(target)
}

/// Removes the empty folders of the trash folder that `trashed` was in, and
/// it too once nothing is left in it. A folder with anything in it stays.
pub(crate) fn tidy(vault: &Vault, trashed: &str) {
    if let Some(when) = trashed
        .strip_prefix(".trash/")
        .and_then(|rest| rest.split('/').next())
        .filter(|when| !when.is_empty())
        && let Ok(stamp_dir) = vault.tracked_file(&format!(".trash/{when}"))
    {
        remove_empty(&stamp_dir);
    }
}

/// Removes the folders under `dir` with nothing in them, and `dir` too when
/// nothing is left of it.
pub(crate) fn remove_empty(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            remove_empty(&entry.path());
        }
    }
    // `remove_dir` only removes an empty one.
    let _ = fs::remove_dir(dir);
}
