//! Files of `assets/` that nothing uses, put in the trash and back. A file
//! goes with the sidecar that describes it. Whether anything uses it is
//! looked at while the op holds the vault, so a picture that was put on a
//! page a moment ago stays.

use serde::Serialize;

use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::trash;
use crate::vault::Vault;

/// Pages, boards and the like go to the trash with what belongs to them, wherever they lie.
const THINGS: [&str; 5] = [
    ".md",
    ".canvas",
    ".deck",
    crate::diagrams::EXT,
    crate::diagrams::SIDECAR_EXT,
];

/// A file that stayed where it is, as something uses it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptAsset {
    pub path: String,
    /// The title of a page, board or deck that uses it.
    pub used_in: String,
}

/// What putting files of `assets/` in the trash did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashedAssets {
    /// Where each went, in the order asked.
    pub trashed: Vec<String>,
    pub kept: Vec<KeptAsset>,
}

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// Checks that `path` is a file of `assets/` with nothing more to it than a sidecar.
fn check(vault: &Vault, path: &str) -> Result<()> {
    if !trash::is_asset(path) {
        return Err(Error::InvalidPath(path.to_owned()));
    }
    if THINGS
        .iter()
        .any(|ending| crate::note_name::ends_in(path, ending))
    {
        return Err(Error::Invalid(format!(
            "{} is not a picture or a file of a page; move it to the trash as what it is",
            name_of(path)
        )));
    }
    if !vault.file_of(path, &[""])?.is_file() {
        return Err(Error::NotFound(path.to_owned()));
    }
    Ok(())
}

/// The sidecar beside the file at `path`, if it has one.
fn card_of(vault: &Vault, path: &str) -> Option<String> {
    slides_assets::sidecar_path(path).filter(|card| {
        vault
            .file_of(card, &[".json"])
            .is_ok_and(|file| file.is_file())
    })
}

/// "map.png", or "3 files".
fn said(paths: &[String]) -> String {
    match paths {
        [one] => name_of(one).to_owned(),
        all => format!("{} files", all.len()),
    }
}

impl Kasten {
    /// Moves the file at `path` in `assets/` to the trash with its sidecar;
    /// returns where it went. Refused while something uses it.
    pub fn trash_asset(&self, actor: &Actor, path: &str, now: Instant) -> Result<String> {
        let mut done = self.trash_assets(actor, &[path.to_owned()], now)?;
        Ok(done.trashed.remove(0))
    }

    /// `trash_asset` for several files as one change. A file that something
    /// uses stays and is named; when all of them stay, the op is refused.
    pub fn trash_assets(
        &self,
        actor: &Actor,
        paths: &[String],
        now: Instant,
    ) -> Result<TrashedAssets> {
        if paths.is_empty() {
            return Err(Error::Invalid("No file was named".to_owned()));
        }
        // A file that came in outside the app is in History before it moves, so an undo has it.
        self.commit_waiting()?;
        let mut unnamed = Vec::new();
        let done = self.apply(actor, "trash_asset", false, now.millis, |vault| {
            for path in paths {
                check(vault, path)?;
            }
            let mut used = self.files_in_use(paths, &[".bib"])?;
            let (mut kept, mut going) = (Vec::new(), Vec::<String>::new());
            for path in paths {
                if let Some(used_in) = used.remove(path) {
                    kept.push(KeptAsset {
                        path: path.clone(),
                        used_in,
                    });
                } else if !going.contains(path) && !kept.iter().any(|k| k.path == *path) {
                    going.push(path.clone());
                }
            }
            if going.is_empty() {
                let first = &kept[0];
                return Err(Error::Invalid(format!(
                    "{} is still used in “{}”, so it stays",
                    name_of(&first.path),
                    first.used_in
                )));
            }
            let cards = going.iter().filter_map(|path| card_of(vault, path));
            let files: Vec<String> = going.iter().cloned().chain(cards).collect();
            let ignored = self.ignored(&files)?;
            let (named, others) = self.in_history(files.clone())?;
            let mut done = Rollback::default();
            let went = trash::trash_assets(
                vault,
                &files,
                now,
                &|stamp, done| {
                    let there: Vec<String> =
                        ignored.iter().map(|p| format!("{stamp}/{p}")).collect();
                    self.keep_out(&there, done)
                },
                &mut done,
            );
            let stamp = match went {
                Ok(stamp) => stamp,
                Err(err) => {
                    done.put_back();
                    return Err(err);
                }
            };
            let both = |paths: Vec<String>| -> Vec<String> {
                let there: Vec<String> = paths.iter().map(|p| format!("{stamp}/{p}")).collect();
                paths.into_iter().chain(there).collect()
            };
            unnamed = both(others);
            Ok(Change {
                message: format!("trash: {}", said(&going)),
                paths: both(named),
                value: TrashedAssets {
                    trashed: going.iter().map(|p| format!("{stamp}/{p}")).collect(),
                    kept,
                },
            })
        })?;
        self.moved_unnamed(&unnamed);
        Ok(done)
    }

    /// Puts a trashed file of `assets/` back with its sidecar, beside its old
    /// place under a free name when that is taken; returns its path.
    pub fn restore_asset(&self, actor: &Actor, trashed: &str) -> Result<String> {
        let mut back = self.restore_assets(actor, &[trashed.to_owned()])?;
        Ok(back.remove(0))
    }

    /// `restore_asset` for several files as one change: all of them or none.
    pub fn restore_assets(&self, actor: &Actor, trashed: &[String]) -> Result<Vec<String>> {
        if trashed.is_empty() {
            return Err(Error::Invalid("No file was named".to_owned()));
        }
        self.commit_waiting()?;
        let now = Instant::now().millis;
        let mut unnamed = Vec::new();
        let back = self.apply(actor, "restore_asset", false, now, |vault| {
            let mut done = Rollback::default();
            let restored = (|| {
                let (mut paths, mut moves) = (Vec::new(), Vec::new());
                for from in trashed {
                    let came = trash::bring_back_asset(vault, from, &mut done)?;
                    paths.push(came[0].1.clone());
                    moves.extend(came);
                }
                let (named, others) = self.moves_in_history(moves)?;
                Ok((paths, named, others))
            })();
            let (paths, named, others) = match restored {
                Ok(all) => all,
                Err(err) => {
                    done.put_back();
                    return Err(err);
                }
            };
            for from in trashed {
                trash::tidy(vault, from);
            }
            unnamed = others.into_iter().flat_map(|(a, b)| [a, b]).collect();
            Ok(Change {
                message: format!("restore: {}", said(&paths)),
                paths: named.into_iter().flat_map(|(a, b)| [a, b]).collect(),
                value: paths,
            })
        })?;
        self.moved_unnamed(&unnamed);
        Ok(back)
    }
}
