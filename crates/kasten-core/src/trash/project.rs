//! A project coming back from the trash. Its folder goes back as it is when
//! its place is free. Into a folder that is there without a project page (as
//! a project trashed page by page leaves one) each file goes to its own
//! place, or beside what has it. When another project has the name, this one
//! takes a free folder, and what refers to its files by path follows. Nothing
//! that is there is ever replaced.

use std::fs;
use std::io::ErrorKind;

use super::follow;
use super::merge::{BeforeMove, Taken, merge_into};
use super::restore::{Back, place_page};
use super::together::Together;
use super::{in_stamp, notes_of};
use crate::companions;
use crate::error::{Error, Result};
use crate::rollback::Rollback;
use crate::studio::page_of_folder;
use crate::vault::Vault;

/// What stands where a project's folder was.
enum Place {
    Free,
    /// A folder with no project page in it.
    LeftBehind,
    Taken,
}

fn look_at(vault: &Vault, name: &str) -> Result<Place> {
    let folder = vault.root().join("projects").join(name);
    match fs::symlink_metadata(&folder) {
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(Place::Free),
        Err(err) => Err(err.into()),
        Ok(meta) if meta.is_dir() => {
            match fs::symlink_metadata(folder.join("_project.md")) {
                Err(err) if err.kind() == ErrorKind::NotFound => Ok(Place::LeftBehind),
                // There is one, or it cannot be told: not a folder to go into.
                _ => Ok(Place::Taken),
            }
        }
        Ok(_) => Ok(Place::Taken),
    }
}

/// Puts the project whose folder was `projects/<name>` back from the trash
/// folder `when`, with the pages below its own that went with it from
/// elsewhere. Every step is noted in `done`, for the caller to put back when
/// this fails or a later step does; `before` is asked before each move.
pub(super) fn bring_back(
    vault: &Vault,
    when: &str,
    name: &str,
    before: BeforeMove,
    done: &mut Rollback,
) -> Result<Back> {
    let folder = format!("projects/{name}");
    let trashed = in_stamp(when, &folder);
    let page = in_stamp(when, &page_of_folder(name));
    if !vault.tracked_file(&page)?.is_file() {
        return Err(Error::NotFound(page));
    }
    let outside = went_along(vault, when, name)?;

    let (into, mut moves) = match look_at(vault, name)? {
        Place::LeftBehind => {
            let moves = merge_into(vault, (&trashed, &folder), Taken::Beside, before, done)?;
            (name.to_owned(), moves)
        }
        place => {
            let into = match place {
                Place::Free => name.to_owned(),
                _ => crate::import::free_project_slug(vault.root(), name),
            };
            let target = format!("projects/{into}");
            let moves = companions::pairs(vault, &trashed, &target);
            before(&trashed, &target, done)?;
            done.rename(
                &vault.tracked_file(&trashed)?,
                &vault.tracked_file(&target)?,
            )?;
            (into, moves)
        }
    };
    for path in outside {
        moves.extend(place_page(vault, in_stamp(when, &path), done)?);
    }

    let back: Vec<(String, String)> = moves
        .iter()
        .map(|(from, to)| (super::original_of(from).to_owned(), to.clone()))
        .collect();
    let renamed = (into != name).then(|| (name.to_owned(), into.clone()));
    let names = renamed
        .as_ref()
        .map(|(old, new)| (old.as_str(), new.as_str()));
    follow::inside(vault, &back, names, done)?;
    let rewritten = match names {
        Some((old, _)) => follow::elsewhere(vault, &back, old, done)?,
        None => Vec::new(),
    };
    Ok(Back {
        note: page_of_folder(&into),
        moves,
        rewritten,
        renamed,
    })
}

/// The original paths of the pages that went to the trash folder `when` with
/// the project `name` from outside its folder.
fn went_along(vault: &Vault, when: &str, name: &str) -> Result<Vec<String>> {
    let notes = notes_of(vault, when)?;
    let page = page_of_folder(name);
    let inside = format!("projects/{name}/");
    let Some(top) = notes.iter().position(|n| n.path == page) else {
        return Ok(Vec::new());
    };
    let together = Together::new(notes.iter().map(|n| (n.path.as_str(), Some(n))).collect());
    Ok(together
        .with(top)
        .into_iter()
        .map(|i| notes[i].path.clone())
        .filter(|path| !path.starts_with(&inside))
        .collect())
}
