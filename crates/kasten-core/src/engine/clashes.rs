//! Pages that two computers changed in the same place, or that changed on
//! disk while they were open: found by the copy that was left beside them
//! (copies.rs), shown place by place, and settled as one change that Undo
//! takes back whole. No other record of them is kept.

use std::cell::RefCell;
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use super::ops::title_of;
use super::trashing::with_companions;
use super::{Change, Kasten};
use crate::clashes::{Clash, ClashKind, ClashSide, ClashView, Compared, Settled, as_the_original};
use crate::companions;
use crate::copies::{KASTEN, LATEST, named, this_computer};
use crate::diagrams;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::content_hash;
use crate::note_name::is_note;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// The endings of text people read that is no note.
const PLAIN_TEXT: [&str; 3] = [".txt", ".tex", ".bib"];

/// Both versions of a clash as they are on disk.
struct Versions {
    mine: Vec<u8>,
    mine_hash: String,
    theirs_hash: String,
    /// Both as text; none for a file that is settled whole.
    texts: Option<(String, String)>,
}

fn changed_meanwhile() -> Error {
    Error::Invalid("This page changed meanwhile. Look at it again".to_owned())
}

/// The file that `copy` is a second version of, when KastenFlow left it.
fn original_of(copy: &str) -> Option<String> {
    named(copy, this_computer())
        .filter(|named| named.by == KASTEN || named.by == LATEST)
        .map(|named| named.original)
}

/// Any file of the vault outside its private folders, never through a link.
fn file_at(vault: &Vault, rel: &str) -> Result<PathBuf> {
    vault.file_of(rel, &[""])
}

fn kind_of(path: &str) -> ClashKind {
    if is_note(path) || PLAIN_TEXT.iter().any(|end| path.ends_with(end)) {
        ClashKind::Text
    } else {
        ClashKind::File
    }
}

/// The hash of a file: that of its text, as everywhere, and for bytes that
/// are no text that of a text with one character for each byte.
fn hash_of(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) {
        Ok(text) => content_hash(text),
        Err(_) => content_hash(&bytes.iter().copied().map(char::from).collect::<String>()),
    }
}

/// The text of a file that is settled place by place. A note can be in an
/// older encoding, as when it is opened; other text only in UTF-8, since a
/// program that reads it expects the encoding it has.
fn text_of(path: &str, bytes: &[u8]) -> Option<String> {
    if is_note(path) {
        crate::note_text::decode(bytes.to_vec()).map(|(text, _)| text)
    } else {
        String::from_utf8(bytes.to_vec()).ok()
    }
}

fn read(vault: &Vault, copy: &str, path: &str) -> Result<Versions> {
    let bytes = |rel: &str| -> Result<Vec<u8>> {
        match fs::read(file_at(vault, rel)?) {
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                Err(Error::NotFound(rel.to_owned()))
            }
            read => Ok(read?),
        }
    };
    let (mine, theirs) = (bytes(path)?, bytes(copy)?);
    let texts = (kind_of(path) == ClashKind::Text)
        .then(|| Some((text_of(path, &mine)?, text_of(path, &theirs)?)))
        .flatten();
    let (mine_hash, theirs_hash) = match &texts {
        Some((mine, theirs)) => (content_hash(mine), content_hash(theirs)),
        None => (hash_of(&mine), hash_of(&theirs)),
    };
    Ok(Versions {
        mine,
        mine_hash,
        theirs_hash,
        texts,
    })
}

/// The two texts compared, the copy's read as the page it was made from.
fn compared(path: &str, mine: &str, theirs: &str) -> Compared {
    if is_note(path) {
        Compared::new(mine, &as_the_original(theirs, mine, path), true)
    } else {
        Compared::new(mine, theirs, false)
    }
}

/// What people call the file at `path`.
fn title_at(vault: &Vault, path: &str) -> String {
    if is_note(path) || path.ends_with(".deck") || path.ends_with(diagrams::EXT) {
        let title = title_of(vault, path);
        if title != path {
            return title;
        }
    }
    let name = path.rsplit('/').next().unwrap_or(path);
    name.strip_suffix(".canvas").unwrap_or(name).to_owned()
}

/// The names the picture of the diagram copy at `copy` can have: beside it as
/// any diagram's, or as Get latest names the copy of the picture itself.
fn pictures_of(copy: &str, path: &str) -> Vec<String> {
    let stem = path.strip_suffix(diagrams::EXT);
    let words = copy.strip_suffix(diagrams::EXT);
    let (Some(stem), Some(words)) = (stem, words) else {
        return Vec::new();
    };
    let own = words
        .strip_prefix(stem)
        .map(|label| format!("{path}{label}.svg"));
    std::iter::once(diagrams::sidecar_of(copy))
        .chain(own)
        .collect()
}

/// The picture of a diagram's copy, when there is one.
fn picture_of(vault: &Vault, copy: &str, path: &str) -> Option<String> {
    pictures_of(copy, path)
        .into_iter()
        .find(|rel| file_at(vault, rel).is_ok_and(|file| file.is_file()))
}

/// Moves files and whole folders of any kind into one new trash folder, each
/// keeping its path; returns every path at both ends.
fn into_trash(
    vault: &Vault,
    going: &[String],
    now: Instant,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let (files, folders) = with_companions(vault, going);
    let stamp = format!(".trash/{}", crate::trash::free_stamp(vault, now));
    let mut paths = files.clone();
    for dir in &folders {
        paths.extend(companions::members(vault, dir));
    }
    for rel in folders.iter().chain(&files) {
        let target = vault.root().join(&stamp).join(rel);
        done.rename(&vault.tracked_file(rel)?, &target)?;
    }
    let there: Vec<String> = paths.iter().map(|p| format!("{stamp}/{p}")).collect();
    paths.extend(there);
    Ok(paths)
}

/// The first of `Name 2.ext`, `Name 3.ext`… that nothing has.
fn free_name(vault: &Vault, path: &str) -> String {
    let at = path.rfind('/').map_or(0, |at| at + 1);
    let (dir, name) = path.split_at(at);
    let (stem, ending) = crate::copies::split(name).unwrap_or((name, ""));
    let there = |rel: &str| {
        vault
            .tracked_file(rel)
            .is_ok_and(|file| fs::symlink_metadata(file).is_ok())
    };
    let taken = |rel: &str| {
        there(rel)
            || (rel.ends_with(diagrams::EXT) && there(&diagrams::sidecar_of(rel)))
            || (rel.ends_with(".deck") && crate::deck::scripts_dir_taken(vault, rel))
            || (is_note(rel) && companions::name_taken(vault, rel))
    };
    let numbered = |n: u32| format!("{dir}{stem} {n}{ending}");
    let mut n = 2;
    while taken(&numbered(n)) {
        n += 1;
    }
    numbered(n)
}

/// Settles a text: the page as it was chosen, and the copy in the trash.
/// Returns the paths touched.
fn settle_text(
    vault: &Vault,
    (copy, path): (&str, &str),
    versions: Versions,
    texts: &(String, String),
    choices: &[ClashSide],
    (now, history): (Instant, bool),
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let text = compared(path, &texts.0, &texts.1).settled(choices)?;
    let mut paths = into_trash(vault, &[copy.to_owned()], now, done)?;
    // With nothing taken over, the page is not touched at all.
    if choices.iter().all(|side| *side == ClashSide::Mine) || text == texts.0 {
        return Ok(paths);
    }
    if !history {
        // Nothing else would hold the page as it was.
        let stamp = format!(".trash/{}", crate::trash::free_stamp(vault, now));
        let kept = format!("{stamp}/{path}");
        done.create(&vault.root().join(&kept), &versions.mine)?;
        paths.push(kept);
    }
    done.write(&file_at(vault, path)?, text.as_bytes(), Some(versions.mine))?;
    paths.push(path.to_owned());
    Ok(paths)
}

/// Settles a file that is taken whole; returns the paths touched.
fn settle_file(
    vault: &Vault,
    (copy, path): (&str, &str),
    choices: &[ClashSide],
    now: Instant,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let [side] = choices else {
        return Err(Error::Invalid(
            "Choose one version of this file, or both".to_owned(),
        ));
    };
    let picture = picture_of(vault, copy, path);
    let copies = std::iter::once(copy.to_owned()).chain(picture.clone());
    let to = match side {
        ClashSide::Mine => {
            return into_trash(vault, &copies.collect::<Vec<_>>(), now, done);
        }
        ClashSide::Theirs => path.to_owned(),
        ClashSide::Both => free_name(vault, path),
    };
    let mut paths = Vec::new();
    if *side == ClashSide::Theirs {
        // What stands beside the file (a deck's scripts) stays with its place.
        let going = if path.ends_with(diagrams::EXT) {
            diagrams::files_of(vault, path)
        } else {
            vec![path.to_owned()]
        };
        let stamp = format!(".trash/{}", crate::trash::free_stamp(vault, now));
        for rel in going {
            let kept = format!("{stamp}/{rel}");
            done.rename(&file_at(vault, &rel)?, &vault.root().join(&kept))?;
            paths.extend([rel, kept]);
        }
    }
    let mut moves = vec![(copy.to_owned(), to.clone())];
    moves.extend(picture.map(|picture| (picture, diagrams::sidecar_of(&to))));
    for (from, to) in &moves {
        done.rename(&file_at(vault, from)?, &file_at(vault, to)?)?;
    }
    if to.ends_with(".deck") && crate::deck::existing_scripts_dir(vault, &to).is_none() {
        moves.extend(crate::deck::carry_scripts(vault, copy, &to, done)?);
    }
    // Links to the copy follow it.
    if copy.ends_with(diagrams::EXT) {
        paths.extend(diagrams::relink_pages(vault, copy, &to, true, done)?);
    }
    paths.extend(crate::board::relink_boards_with(vault, &moves, done)?);
    paths.extend(moves.into_iter().flat_map(|(from, to)| [from, to]));
    Ok(paths)
}

impl Kasten {
    /// Every file with a copy beside it that Get latest or a save left, by
    /// path. One look at the names of the vault's files: only the pages of
    /// the clashes found are read, for their titles.
    pub fn clashes(&self) -> Result<Vec<Clash>> {
        let found: RefCell<Vec<(String, String)>> = RefCell::default();
        // Nothing is "wanted", so the look goes through every name and reads
        // no file and no size.
        self.vault.any_file("", &|rel| {
            if let Some(path) = original_of(rel) {
                found.borrow_mut().push((rel.to_owned(), path));
            }
            false
        })?;
        let mut found = found.into_inner();
        found.retain(|(_, path)| file_at(&self.vault, path).is_ok_and(|file| file.is_file()));
        found.sort_by(|a, b| (&a.1, &a.0).cmp(&(&b.1, &b.0)));
        // A diagram and its picture are one choice.
        let pictures: HashSet<String> = found
            .iter()
            .flat_map(|(copy, path)| pictures_of(copy, path))
            .collect();
        found.retain(|(copy, _)| !pictures.contains(copy));
        Ok(found
            .into_iter()
            .map(|(copy, path)| Clash {
                title: title_at(&self.vault, &path),
                kind: kind_of(&path),
                copy,
                path,
            })
            .collect())
    }

    /// The clash of the copy at `copy`, with all that differs.
    pub fn clash(&self, copy: &str) -> Result<ClashView> {
        let path = original_of(copy).ok_or_else(|| not_a_copy(copy))?;
        let versions = read(&self.vault, copy, &path)?;
        let parts = versions
            .texts
            .as_ref()
            .map(|(mine, theirs)| compared(&path, mine, theirs).parts());
        Ok(ClashView {
            clash: Clash {
                copy: copy.to_owned(),
                title: title_at(&self.vault, &path),
                // Text in an encoding nobody can tell is a file like others.
                kind: match parts {
                    Some(_) => ClashKind::Text,
                    None => ClashKind::File,
                },
                path,
            },
            mine_hash: versions.mine_hash,
            theirs_hash: versions.theirs_hash,
            parts: parts.unwrap_or_default(),
        })
    }

    /// Settles the clash of the copy at `copy` as one change: one choice for
    /// each part of `clash` that differs, or one for a file taken whole. The
    /// version not chosen is in the trash or in history. Refused, with
    /// nothing written, when either file is not the one that was looked at.
    pub fn settle_clash(
        &self,
        actor: &Actor,
        copy: &str,
        mine_hash: &str,
        theirs_hash: &str,
        choices: &[ClashSide],
        now: Instant,
    ) -> Result<Settled> {
        let path = original_of(copy).ok_or_else(|| not_a_copy(copy))?;
        // What changed outside the app goes into history first, so that Undo
        // gives back both files as they are now.
        self.commit_waiting()?;
        let ((), commit) =
            self.apply_committing(actor, "settle_clash", false, now.millis, &[], |vault| {
                let versions = read(vault, copy, &path).map_err(|err| match err {
                    Error::NotFound(_) => changed_meanwhile(),
                    other => other,
                })?;
                if versions.mine_hash != mine_hash || versions.theirs_hash != theirs_hash {
                    return Err(changed_meanwhile());
                }
                let title = title_at(vault, &path);
                let mut done = Rollback::default();
                let files = (copy, path.as_str());
                let steps = match versions.texts.clone() {
                    Some(texts) => {
                        let when = (now, self.has_history());
                        settle_text(vault, files, versions, &texts, choices, when, &mut done)
                    }
                    None => settle_file(vault, files, choices, now, &mut done),
                };
                match steps {
                    Ok(paths) => Ok(Change {
                        message: format!("settle: {title}"),
                        paths,
                        value: (),
                    }),
                    Err(err) => {
                        done.put_back();
                        Err(err)
                    }
                }
            })?;
        Ok(Settled { path, commit })
    }
}

fn not_a_copy(copy: &str) -> Error {
    Error::Invalid(format!("{copy} is no other version of a page"))
}
