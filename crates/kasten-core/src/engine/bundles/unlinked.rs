//! Files that seem to be a project's and that nothing uses: a bundle is made
//! of what the pages use, so these would stay behind without a word. A file
//! is the project's when it lies in the project's own folder of `assets/` or
//! `sources/` (where an import puts it), came in with one of the project's
//! decks, or was clipped from a paper the project uses.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use super::super::Kasten;
use super::super::asset_files::{read_card, walk};
use super::super::ops::title_of;
use super::collect::present;
use crate::bundle::{BundleFileKind, Planned, check_path};
use crate::error::Result;
use crate::sources::sidecar_of;

/// The titles of the project's decks, and their files' names, in small letters: a
/// picture's sidecar names the deck it came in with.
fn decks_of(kasten: &Kasten, files: &BTreeMap<String, Planned>) -> BTreeSet<String> {
    files
        .keys()
        .filter(|path| path.ends_with(".deck"))
        .flat_map(|path| {
            let stem = Path::new(path).file_stem().unwrap_or_default();
            [
                title_of(&kasten.vault, path),
                stem.to_string_lossy().into_owned(),
            ]
        })
        .map(|title| title.trim().to_lowercase())
        .collect()
}

/// The files the bundle of the project in `projects/<folder>/` leaves behind, each with
/// its sidecar. `files` is what goes in. A file the vault's ignore lists name is a
/// person's own business and is not offered.
pub(super) fn unlinked(
    kasten: &Kasten,
    folder: &str,
    files: &BTreeMap<String, Planned>,
) -> Result<Vec<(Planned, Option<Planned>)>> {
    let vault = &kasten.vault;
    let own = format!("assets/{folder}/").to_lowercase();
    let decks = decks_of(kasten, files);
    let mut maybe: Vec<String> = Vec::new();
    for found in walk(vault) {
        if files.contains_key(&found.rel) || check_path(&found.rel, folder).is_err() {
            continue;
        }
        let theirs = found.rel.to_lowercase().starts_with(&own)
            || read_card(vault, &found.rel)?.fine().is_some_and(|card| {
                card.deck()
                    .is_some_and(|deck| decks.contains(&deck.trim().to_lowercase()))
                    || card
                        .clip()
                        .is_some_and(|clip| files.contains_key(&clip.pdf))
            });
        if theirs {
            maybe.push(found.rel);
        }
    }
    let papers = format!("sources/{folder}/").to_lowercase();
    maybe.extend(
        vault
            .files(".pdf")?
            .into_iter()
            .map(|file| file.path)
            .filter(|path| path.to_lowercase().starts_with(&papers) && !files.contains_key(path))
            .filter(|path| check_path(path, folder).is_ok()),
    );
    let ignored = kasten.ignored_of(&maybe)?;
    maybe.retain(|path| !ignored.contains(path));
    let used = kasten.files_in_use(&maybe, &[])?;
    let mut out = Vec::new();
    for path in maybe.iter().filter(|path| !used.contains_key(*path)) {
        let source = path.starts_with("sources/");
        let (kind, card) = if source {
            (BundleFileKind::Source, sidecar_of(path).ok())
        } else {
            (BundleFileKind::Asset, slides_assets::sidecar_path(path))
        };
        let mut taken = BTreeMap::new();
        if !present(vault, path, kind, &mut taken) {
            continue;
        }
        let file = taken.remove(path);
        if let Some(card) = &card {
            present(vault, card, kind, &mut taken);
        }
        out.extend(file.map(|file| (file, taken.into_values().next())));
    }
    out.sort_by(|a, b| a.0.path.cmp(&b.0.path));
    Ok(out)
}
