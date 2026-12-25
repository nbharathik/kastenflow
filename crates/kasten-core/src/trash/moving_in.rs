//! Moving things into the trash: each op gets a folder of its own there
//! (`.trash/<time>/`), and everything keeps its path inside it. All goes, or
//! nothing does. Nothing here deletes anything.

use std::fs;
use std::path::PathBuf;

use crate::error::{Error, Result};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// What `trash_all` moves: what the trash lists, and the comments and
/// highlights files that go to it with their page (and are not listed apart).
const MOVABLE: [&str; 7] = [
    ".md",
    ".canvas",
    ".deck",
    crate::diagrams::EXT,
    crate::diagrams::SIDECAR_EXT,
    crate::companions::COMMENTS,
    crate::companions::HIGHLIGHTS,
];

/// Moves the notes, boards and decks at `rels` into one new trash folder, each
/// keeping its path inside it; returns where each went. All go, or none:
/// a move that fails puts back the ones before it. A page's comments and
/// highlights files may be among `rels`, and go with it.
pub(crate) fn trash_all(vault: &Vault, rels: &[String], now: Instant) -> Result<Vec<String>> {
    trash_kinds(vault, rels, now, &MOVABLE)
}

/// Moves a saved collection (`views/<name>.yaml`, and no other file) into a
/// new trash folder; returns where it went.
pub(crate) fn trash_collection(vault: &Vault, rel: &str, now: Instant) -> Result<String> {
    if !crate::collections::is_path(rel) {
        return Err(Error::InvalidPath(rel.to_owned()));
    }
    let mut went = trash_kinds(vault, &[rel.to_owned()], now, &[".yaml"])?;
    Ok(went.remove(0))
}

/// Moves an animation and the sidecar that describes it (which is not listed
/// apart) into one new trash folder; returns where each went.
pub(crate) fn trash_animation(vault: &Vault, rels: &[String], now: Instant) -> Result<Vec<String>> {
    trash_kinds(vault, rels, now, &[crate::animation::EXT, ".json"])
}

/// Moves files of `assets/` and the sidecars that describe them (which are
/// not listed apart) into one new trash folder, as `trash_with_folders` does.
pub(crate) fn trash_assets(
    vault: &Vault,
    rels: &[String],
    now: Instant,
    before: &dyn Fn(&str, &mut Rollback) -> Result<()>,
    done: &mut Rollback,
) -> Result<String> {
    if let Some(rel) = rels.iter().find(|rel| !rel.starts_with("assets/")) {
        return Err(Error::InvalidPath(rel.clone()));
    }
    move_in(vault, (rels, &[]), now, &[""], before, done)
}

/// Moves a PDF of `sources/` and its highlights file (which is not listed
/// apart) into one new trash folder, which it returns. `before` and `done` are
/// those of `trash_with_folders`: the caller puts the moves back on an error.
pub(crate) fn trash_pdf(
    vault: &Vault,
    rels: &[String],
    now: Instant,
    before: &dyn Fn(&str, &mut Rollback) -> Result<()>,
    done: &mut Rollback,
) -> Result<String> {
    let ext = rels
        .first()
        .map_or("", |pdf| &pdf[pdf.len() - ".pdf".len()..]);
    let kinds = [ext, crate::companions::HIGHLIGHTS];
    move_in(vault, (rels, &[]), now, &kinds, before, done)
}

fn trash_kinds(
    vault: &Vault,
    rels: &[String],
    now: Instant,
    kinds: &[&str],
) -> Result<Vec<String>> {
    let mut done = Rollback::default();
    match move_in(vault, (rels, &[]), now, kinds, &|_, _| Ok(()), &mut done) {
        Ok(stamp) => Ok(rels.iter().map(|rel| format!("{stamp}/{rel}")).collect()),
        Err(err) => {
            done.put_back();
            Err(err)
        }
    }
}

/// Moves one file of a smart page's folder into a new trash folder, keeping
/// its path inside it; returns where it went. The file stays where history can
/// find it and a person can move it back (`restore_smart_file`).
pub(crate) fn trash_smart_file(vault: &Vault, rel: &str, now: Instant) -> Result<String> {
    if !crate::companions::in_folder(rel) {
        return Err(Error::InvalidPath(rel.to_owned()));
    }
    let source = vault.tracked_file(rel)?;
    if !fs::symlink_metadata(&source).is_ok_and(|meta| meta.is_file()) {
        return Err(Error::NotFound(rel.to_owned()));
    }
    let stamp = free_stamp(vault, now);
    let target = vault.root().join(".trash").join(&stamp).join(rel);
    let mut done = Rollback::default();
    if let Err(err) = done.rename(&source, &target) {
        done.put_back();
        return Err(err.into());
    }
    Ok(format!(".trash/{stamp}/{rel}"))
}

/// A trash folder name that is not taken: the time stamp, or with `-2`, `-3`…
pub(crate) fn free_stamp(vault: &Vault, now: Instant) -> String {
    let mut stamp = now.compact();
    let mut n = 2;
    while vault.root().join(".trash").join(&stamp).exists() {
        stamp = format!("{}-{n}", now.compact());
        n += 1;
    }
    stamp
}

/// `trash_all` for files with folders that go whole: the code of smart pages
/// (`a/b.smart`), the scripts of decks and the folder of a project
/// (`projects/<name>`). Returns the new trash folder, `.trash/<time>`, in
/// which each has the path it had. Every move is noted in `done`: on an
/// error, here or in a later step of the op, the caller puts them back.
/// `before` is asked once every path was checked and before anything moves,
/// with the trash folder that everything goes into.
pub(crate) fn trash_with_folders(
    vault: &Vault,
    rels: &[String],
    folders: &[String],
    now: Instant,
    before: &dyn Fn(&str, &mut Rollback) -> Result<()>,
    done: &mut Rollback,
) -> Result<String> {
    move_in(vault, (rels, folders), now, &MOVABLE, before, done)
}

/// The folder at `rel`, checked: one that goes to the trash as a whole, and a
/// real folder, never a link to one.
fn whole_folder(vault: &Vault, rel: &str) -> Result<PathBuf> {
    let project = rel
        .strip_prefix("projects/")
        .is_some_and(|name| !name.starts_with('.') && !name.contains('/'));
    let dir = if project {
        vault.file_of(rel, &[""])?
    } else {
        vault.file_of(
            rel,
            &[
                crate::companions::FOLDER_SUFFIX,
                crate::deck::SCRIPTS_SUFFIX,
            ],
        )?
    };
    if !fs::symlink_metadata(&dir).is_ok_and(|meta| meta.is_dir()) {
        return Err(Error::NotFound(rel.to_owned()));
    }
    Ok(dir)
}

fn move_in(
    vault: &Vault,
    (rels, folders): (&[String], &[String]),
    now: Instant,
    kinds: &[&str],
    before: &dyn Fn(&str, &mut Rollback) -> Result<()>,
    done: &mut Rollback,
) -> Result<String> {
    // Every path is checked before anything moves. The folders go first: one
    // that another program has open is refused with nothing moved yet.
    let mut sources = Vec::with_capacity(folders.len() + rels.len());
    for rel in folders {
        sources.push((rel, whole_folder(vault, rel)?));
    }
    for rel in rels {
        let source = vault.file_of(rel, kinds)?;
        if !source.is_file() {
            return Err(Error::NotFound(rel.clone()));
        }
        sources.push((rel, source));
    }
    // A folder of its own, so what went together comes back together.
    let stamp = free_stamp(vault, now);
    let trash = vault.root().join(".trash").join(&stamp);
    before(&format!(".trash/{stamp}"), done)?;
    for (rel, source) in sources {
        done.rename(&source, &trash.join(rel))?;
    }
    Ok(format!(".trash/{stamp}"))
}
