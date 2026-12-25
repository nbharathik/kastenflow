//! Animations (`assets/<name>.animation.svg`) through the engine: listed,
//! made, changed, renamed, put in the trash and back. Each op is one commit
//! that Undo takes back, holds the file and the sidecar that describes it,
//! and writes both or neither.

use std::fs;
use std::io::ErrorKind;
use std::path::PathBuf;

use slides_assets::{sha256_hex, sidecar_path};

use super::asset_add::{keep, prepare};
use super::asset_files::{ASSETS, Card, read_card, walk};
use super::{Change, Kasten};
use crate::animation::{self, AnimationDoc, AnimationEdit, AnimationInfo, EXT, NewAnimation};
use crate::assets::NewAsset;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::content_hash;
use crate::ops::free_file;
use crate::rollback::Rollback;
use crate::slug::slugify;
use crate::time::Instant;
use crate::vault::Vault;

/// The file at the path of an animation: below `assets/`, a plain path, not
/// reached through a link.
pub(super) fn file_of(vault: &Vault, path: &str) -> Result<PathBuf> {
    if !path.starts_with("assets/") || !animation::is_path(path) {
        return Err(Error::InvalidPath(path.to_owned()));
    }
    vault.file_of(path, &[""])
}

pub(super) fn text_of(vault: &Vault, path: &str) -> Result<String> {
    let file = file_of(vault, path)?;
    // Four bytes are the most a sign takes.
    match fs::metadata(&file) {
        Ok(meta) if meta.len() > 4 * animation::limits::FILE as u64 => {
            return Err(Error::Invalid(format!("{path} is too large")));
        }
        Err(err) if err.kind() == ErrorKind::NotFound => {
            return Err(Error::NotFound(path.to_owned()));
        }
        _ => {}
    }
    fs::read_to_string(&file).map_err(|err| match err.kind() {
        ErrorKind::InvalidData => Error::Invalid(format!("{path} is not UTF-8 text")),
        _ => Error::Io(err),
    })
}

pub(super) fn doc(path: &str, text: String) -> Result<AnimationDoc> {
    Ok(AnimationDoc {
        path: path.to_owned(),
        hash: content_hash(&text),
        code_hash: animation::code_hash(&animation::read(&text)?.code),
        text,
    })
}

fn info(path: &str, text: &str) -> Result<AnimationInfo> {
    let file = animation::read(text)?;
    Ok(AnimationInfo {
        path: path.to_owned(),
        title: file.title().to_owned(),
        description: file.description().map(str::to_owned),
        width: file.width,
        height: file.height,
        steps: file.steps(),
        inputs: file.inputs(),
        drawn: file.is_drawn(),
    })
}

/// Writes the changed text, and tells the sidecar of it when there is one
/// that can be read. Gives the paths written; what fails is put back.
fn write(vault: &Vault, path: &str, before: &str, after: &str) -> Result<Vec<String>> {
    let mut done = Rollback::default();
    match write_with(vault, &mut done, path, before, after) {
        Ok(paths) => Ok(paths),
        Err(err) => {
            done.put_back();
            Err(err)
        }
    }
}

/// `write` as a part of a larger change, whose `done` puts it back.
pub(super) fn write_with(
    vault: &Vault,
    done: &mut Rollback,
    path: &str,
    before: &str,
    after: &str,
) -> Result<Vec<String>> {
    let mut paths = vec![path.to_owned()];
    done.write(
        &file_of(vault, path)?,
        after.as_bytes(),
        Some(before.as_bytes().to_vec()),
    )?;
    let Card::Fine(mut card) = read_card(vault, path)? else {
        return Ok(paths);
    };
    let Some(card_path) = sidecar_path(path) else {
        return Ok(paths);
    };
    let old = card.to_text();
    let name = card
        .name()
        .map_or_else(|| file_name(path).to_owned(), str::to_owned);
    let size = animation::read(after).map(|a| (a.width, a.height)).ok();
    card.set_file(
        &name,
        &sha256_hex(after.as_bytes()),
        after.len() as u64,
        size,
    );
    done.write(
        &vault.file_of(&card_path, &[".json"])?,
        card.to_text().as_bytes(),
        Some(old.into_bytes()),
    )?;
    paths.push(card_path);
    Ok(paths)
}

fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// The title in one line of a commit, or the file's name when it cannot be read.
pub(super) fn title_in(path: &str, text: &str) -> String {
    animation::read(text).map_or_else(
        |_| file_name(path).to_owned(),
        |file| file.title().to_owned(),
    )
}

/// The file and the sidecar beside it, if it has one.
fn files_of(vault: &Vault, path: &str) -> Vec<String> {
    let card = sidecar_path(path).filter(|card| {
        vault
            .file_of(card, &[".json"])
            .is_ok_and(|file| file.is_file())
    });
    std::iter::once(path.to_owned()).chain(card).collect()
}

impl Kasten {
    /// Every animation in `assets/` that can be read, in path order. A file
    /// that cannot is left to the check of the vault to name.
    pub fn animations(&self) -> Vec<AnimationInfo> {
        walk(&self.vault)
            .into_iter()
            .filter(|found| animation::is_path(&found.rel))
            .filter_map(|found| {
                let text = text_of(&self.vault, &found.rel).ok()?;
                info(&found.rel, &text).ok()
            })
            .collect()
    }

    /// The animation at `path`, with the hash a change brings back.
    pub fn animation(&self, path: &str) -> Result<AnimationDoc> {
        doc(path, text_of(&self.vault, path)?)
    }

    /// Keeps a new animation as `assets/<title>.animation.svg`, numbered when
    /// the name is taken, with a sidecar as every picture has.
    pub fn create_animation(
        &self,
        actor: &Actor,
        new: &NewAnimation,
        now: Instant,
    ) -> Result<AnimationDoc> {
        let text = animation::write(new)?;
        let title = title_in("", &text);
        let name = format!("{}{EXT}", slugify(&title));
        let picture = prepare(actor, &name, text.as_bytes(), &NewAsset::default())?;
        self.apply(actor, "create_animation", false, now.millis, |vault| {
            let mut allowance = self.allowance(actor, now);
            let kept = keep(vault, &picture, now, &mut |name, len| {
                allowance
                    .as_mut()
                    .map_or(Ok(()), |room| room.take(name, len))
            })?;
            if let Some(room) = &allowance {
                self.count_pictures(actor, room, now);
            }
            Ok(Change {
                message: if kept.paths.is_empty() {
                    String::new()
                } else {
                    format!("animation: create {title}")
                },
                value: doc(&kept.added.path, text.clone())?,
                paths: kept.paths,
            })
        })
    }

    /// Changes the code, the settings (with the inputs) or the still of the
    /// animation at `path`; every other byte of the file stays. With
    /// `base_hash`, a file that changed since it was read is refused and
    /// left as it is.
    pub fn edit_animation(
        &self,
        actor: &Actor,
        path: &str,
        change: &AnimationEdit,
        base_hash: Option<&str>,
        now: Instant,
    ) -> Result<AnimationDoc> {
        self.apply(actor, "edit_animation", false, now.millis, |vault| {
            let before = text_of(vault, path)?;
            if base_hash.is_some_and(|hash| hash != content_hash(&before)) {
                return Err(Error::Invalid(
                    "This animation changed since it was read. Read it again and make the change on what it says now".to_owned(),
                ));
            }
            let after = animation::edit(&before, change)?;
            if after == before {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: doc(path, before)?,
                });
            }
            let (old, title) = (title_in(path, &before), title_in(path, &after));
            let only_still = change.code.is_none()
                && change
                    .settings
                    .as_ref()
                    .is_none_or(|s| s.keys().all(|k| k == "still" || k == "steps"));
            let message = if old != title {
                format!("rename: {old} → {title}")
            } else if only_still {
                format!("animation: picture of {title}")
            } else {
                format!("animation: edit {title}")
            };
            Ok(Change {
                paths: write(vault, path, &before, &after)?,
                message,
                value: doc(path, after)?,
            })
        })
    }

    /// Moves an animation and its sidecar to the trash; returns where it went.
    pub fn trash_animation(&self, actor: &Actor, path: &str, now: Instant) -> Result<String> {
        self.apply(actor, "trash_animation", false, now.millis, |vault| {
            let title = title_in(path, &text_of(vault, path)?);
            let files = files_of(vault, path);
            let went = crate::trash::trash_animation(vault, &files, now)?;
            Ok(Change {
                message: format!("trash: {title}"),
                value: went[0].clone(),
                paths: files.into_iter().chain(went).collect(),
            })
        })
    }

    /// Puts a trashed animation back with its sidecar, beside its old place
    /// under a free name when that is taken; returns its path.
    pub fn restore_animation(&self, actor: &Actor, trashed: &str) -> Result<String> {
        let now = Instant::now().millis;
        self.apply(actor, "restore_animation", false, now, |vault| {
            let moves = crate::trash::restore_animation(vault, trashed, |folder, stem| {
                free_file(vault, folder, stem, EXT)
            })?;
            let path = moves[0].1.clone();
            let title = text_of(vault, &path).map_or_else(
                |_| file_name(&path).to_owned(),
                |text| title_in(&path, &text),
            );
            Ok(Change {
                message: format!("restore: {title}"),
                value: path,
                paths: moves
                    .into_iter()
                    .flat_map(|(from, to)| [from, to])
                    .collect(),
            })
        })
    }

    /// What is wrong with the animations in `assets/`, for the check of the
    /// vault: (path, why).
    pub(super) fn animation_problems(&self) -> Vec<(String, String)> {
        walk(&self.vault)
            .into_iter()
            .filter(|found| animation::is_path(&found.rel) && found.rel.starts_with(ASSETS))
            .filter_map(|found| {
                let read = text_of(&self.vault, &found.rel).and_then(|text| animation::read(&text));
                let file = match read {
                    Ok(file) => file,
                    Err(err) => return Some((found.rel, err.to_string())),
                };
                let missing: Vec<String> = file
                    .inputs()
                    .into_iter()
                    .filter_map(|input| input.asset)
                    .filter(|asset| !self.vault.tracked_file(asset).is_ok_and(|f| f.is_file()))
                    .collect();
                (!missing.is_empty()).then(|| {
                    (
                        found.rel,
                        format!("A file it uses is missing: {}", missing.join(", ")),
                    )
                })
            })
            .collect()
    }
}
