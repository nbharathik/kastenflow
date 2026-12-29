//! Where a picture is used, worked out by looking at every note, whiteboard,
//! deck and animation, so it can never be out of date. One scan answers for
//! all the pictures at once; asking about one takes that scan too. A file
//! that is as it was since the last scan is not read again (see
//! `file_cache`), so a repeat scan costs the walk of the vault.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;
use std::time::UNIX_EPOCH;

use super::Kasten;
use super::asset_files::{Found, walk};
use super::file_cache::{AnimationFacts, Entry};
use crate::animation;
use crate::assets::refs::Ref;
use crate::assets::{AssetUsage, DeckUse, Place, SlideUse};
use crate::error::{Error, Result};
use crate::vault::FileStat;

fn stat_of(found: &Found) -> FileStat {
    let modified = found.meta.modified().ok();
    FileStat {
        path: found.rel.clone(),
        modified: modified
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_millis() as u64),
        size: found.meta.len(),
    }
}

impl Kasten {
    /// Where the picture at `path` is used: the notes that show it, the
    /// boards with a card for it, the slides of decks that place it, and the
    /// animations that are given it (a table as well as a picture).
    /// A picture that is not there (a broken link) is still reported where
    /// it is named.
    pub fn asset_usage(&self, path: &str) -> Result<AssetUsage> {
        if !path.starts_with("assets/") || path.ends_with('/') {
            return Err(Error::InvalidPath(path.to_owned()));
        }
        self.vault.file_of(path, &[""])?;
        Ok(self.assets_usage()?.remove(path).unwrap_or_default())
    }

    /// The use of every picture that is used, by path, from one look at the
    /// vault. A picture not in the map is not used anywhere.
    pub fn assets_usage(&self) -> Result<BTreeMap<String, AssetUsage>> {
        let mut out: BTreeMap<String, AssetUsage> = BTreeMap::new();
        let in_assets = |path: &str| path.starts_with("assets/");

        // Files in assets/ by name, for `![[name.png]]`.
        let mut by_name: BTreeMap<String, Vec<String>> = BTreeMap::new();
        let files = walk(&self.vault);
        for (path, facts) in self.animation_facts(&files) {
            for file in facts.files.iter().filter(|file| in_assets(file)) {
                out.entry(file.clone()).or_default().animations.push(Place {
                    path: path.clone(),
                    title: facts.title.clone(),
                });
            }
        }
        for found in files {
            let name = found
                .rel
                .rsplit('/')
                .next()
                .unwrap_or(&found.rel)
                .to_lowercase();
            by_name.entry(name).or_default().push(found.rel);
        }

        // Each note's references come from the cache while the file is as it was.
        for (file, note) in self.note_refs()? {
            if note.refs.is_empty() {
                continue;
            }
            // A note that names a picture twice, or by its name and its path, uses it once.
            let mut shown = BTreeSet::new();
            for found in &note.refs {
                shown.extend(match found {
                    Ref::Path(path) => vec![path.clone()],
                    Ref::Name(name) => by_name
                        .get(&name.to_lowercase())
                        .cloned()
                        .unwrap_or_default(),
                });
            }
            for path in shown.into_iter().filter(|p| in_assets(p)) {
                out.entry(path).or_default().notes.push(Place {
                    path: file.path.clone(),
                    title: note.title.clone(),
                });
            }
        }

        for (file, facts) in self.board_facts()? {
            // Its cards' files are sorted and without repeats already.
            for path in facts.files.iter().filter(|path| in_assets(path)) {
                out.entry(path.clone()).or_default().boards.push(Place {
                    path: file.path.clone(),
                    title: facts.title.clone(),
                });
            }
        }

        for (file, facts) in self.deck_facts()? {
            let Some(images) = &facts.images else {
                continue;
            };
            let title = &facts.title;
            let mut used: BTreeMap<&str, DeckUse> = BTreeMap::new();
            let fresh = || DeckUse {
                path: file.path.clone(),
                title: title.clone(),
                slides: Vec::new(),
                theme: false,
            };
            for (at, (id, paths)) in images.slides.iter().enumerate() {
                for path in paths.iter().filter(|p| in_assets(p)) {
                    used.entry(path.as_str())
                        .or_insert_with(&fresh)
                        .slides
                        .push(SlideUse {
                            number: at + 1,
                            id: id.clone(),
                        });
                }
            }
            for path in images.theme.iter().filter(|p| in_assets(p)) {
                used.entry(path.as_str()).or_insert_with(&fresh).theme = true;
            }
            for (path, deck_use) in used {
                out.entry(path.to_owned()).or_default().decks.push(deck_use);
            }
        }

        for usage in out.values_mut() {
            usage.notes.sort_by(|a, b| a.path.cmp(&b.path));
            usage.boards.sort_by(|a, b| {
                a.title
                    .to_lowercase()
                    .cmp(&b.title.to_lowercase())
                    .then_with(|| a.path.cmp(&b.path))
            });
            usage.decks.sort_by(|a, b| {
                a.title
                    .to_lowercase()
                    .cmp(&b.title.to_lowercase())
                    .then_with(|| a.path.cmp(&b.path))
            });
        }
        Ok(out)
    }

    /// The animations among these files, in path order, with the files they
    /// are given: from the cache when the file is as it was. One that cannot
    /// be read is left out.
    fn animation_facts(&self, files: &[Found]) -> Vec<(String, Arc<AnimationFacts>)> {
        let found: Vec<FileStat> = files
            .iter()
            .filter(|file| animation::is_path(&file.rel))
            .map(stat_of)
            .collect();
        let since = self.file_cache().forgotten;
        let mut out = Vec::new();
        for stat in &found {
            let known = match self.file_cache().animations.get(&stat.path) {
                Some(entry) if entry.holds(stat) => Some(entry.facts.clone()),
                _ => None,
            };
            let facts = known.unwrap_or_else(|| {
                let facts = self.read_animation_facts(&stat.path).map(Arc::new);
                let mut cache = self.file_cache();
                // A change counted while the file was read may have made it old.
                if cache.forgotten == since {
                    let entry = Entry {
                        modified: stat.modified,
                        size: stat.size,
                        facts: facts.clone(),
                    };
                    cache.animations.insert(stat.path.clone(), entry);
                }
                facts
            });
            out.extend(facts.map(|facts| (stat.path.clone(), facts)));
        }
        let seen: BTreeSet<&str> = found.iter().map(|stat| stat.path.as_str()).collect();
        self.file_cache()
            .animations
            .retain(|path, _| seen.contains(path.as_str()));
        out
    }

    fn read_animation_facts(&self, path: &str) -> Option<AnimationFacts> {
        let file = animation::read(&self.animation(path).ok()?.text).ok()?;
        let files: BTreeSet<String> = file.inputs().into_iter().filter_map(|i| i.asset).collect();
        Some(AnimationFacts {
            title: file.title().to_owned(),
            files: files.into_iter().collect(),
        })
    }
}
