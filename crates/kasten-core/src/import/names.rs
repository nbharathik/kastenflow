//! Titles and file names an import gives out: titles that links can hold, no
//! two alike, and places in the vault that are free.

use std::collections::{BTreeMap, HashSet};

use super::compose::composed;
use super::plan::Context;
use super::walk::stem_of;
use crate::slug::slugify;
use crate::vault::Vault;

/// A title as Kasten links it: no `[`, `]`, `|`, `#` or `^`, which would
/// end a `[[link]]`, and no line breaks.
pub(crate) fn clean_title(title: &str) -> String {
    let cleaned: String = composed(title)
        .chars()
        .map(|c| {
            if matches!(c, '[' | ']' | '|' | '#' | '^') || c.is_control() {
                ' '
            } else {
                c
            }
        })
        .collect();
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.is_empty() {
        "Untitled".to_owned()
    } else {
        cleaned
    }
}

/// Whether `clean_title` takes more than spaces off a title.
pub(crate) fn loses_marks(title: &str) -> bool {
    let words = title.split_whitespace().collect::<Vec<_>>().join(" ");
    !words.is_empty() && clean_title(title) != composed(&words)
}

/// Titles unique within the import, ignoring case: a title several notes
/// want gets each one's `label` (its folder), then a number.
pub(crate) fn unique_titles(wanted: &[(String, String)]) -> Vec<String> {
    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    for (title, _) in wanted {
        *counts.entry(title.to_lowercase()).or_default() += 1;
    }
    let mut taken: HashSet<String> = wanted
        .iter()
        .filter(|(title, _)| counts[&title.to_lowercase()] == 1)
        .map(|(title, _)| title.to_lowercase())
        .collect();
    wanted
        .iter()
        .map(|(title, label)| {
            if counts[&title.to_lowercase()] == 1 {
                return title.clone();
            }
            let base = if label.is_empty() {
                title.clone()
            } else {
                format!("{title} ({label})")
            };
            let mut candidate = base.clone();
            let mut n = 2;
            while !taken.insert(candidate.to_lowercase()) {
                candidate = format!("{base} {n}");
                n += 1;
            }
            candidate
        })
        .collect()
}

/// File names the import has given out, so no two plans share one and
/// none lands on a file already in the vault.
#[derive(Debug, Default)]
pub(crate) struct Names {
    taken: HashSet<String>,
}

impl Names {
    /// Takes `path` if no plan has it yet.
    pub fn claim(&mut self, path: &str) -> bool {
        self.taken.insert(path.to_lowercase())
    }

    /// The first free `dir/stem.ext`, `dir/stem-2.ext`, … (`ext` with its dot).
    pub fn free(&mut self, vault: &Vault, dir: &str, stem: &str, ext: &str) -> String {
        let stem = slugify(stem);
        for n in 1.. {
            let name = if n == 1 {
                format!("{stem}{ext}")
            } else {
                format!("{stem}-{n}{ext}")
            };
            let path = if dir.is_empty() {
                name
            } else {
                format!("{dir}/{name}")
            };
            let there = vault.root().join(&path).exists();
            if !there && self.taken.insert(path.to_lowercase()) {
                return path;
            }
        }
        unreachable!("names run out only after usize::MAX files")
    }
}

/// The folder a path is in, `""` at the top.
pub(crate) fn parent_folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(dir, _)| dir)
}

/// The last name of a path.
pub(crate) fn last_part(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// A file's free place in the project's assets, under its own name. A note
/// that is no readable text ends in `.txt`: by `.md` it would pass for a page.
pub(crate) fn asset_path(ctx: &Context, names: &mut Names, rel: &str) -> String {
    let ext = last_part(rel)
        .rsplit_once('.')
        .map(|(_, ext)| format!(".{}", ext.to_lowercase()))
        .unwrap_or_default();
    let ext = match ext.as_str() {
        ".md" | ".markdown" if !rel.to_lowercase().ends_with(".excalidraw.md") => ".txt",
        ext => ext,
    };
    names.free(ctx.vault, &ctx.assets(), stem_of(rel), ext)
}

/// A folder path with each part as a slug: `Travel/Summer 2026` → `travel/summer-2026`.
pub(crate) fn slug_path(folder: &str) -> String {
    folder
        .split('/')
        .filter(|part| !part.is_empty())
        .map(slugify)
        .collect::<Vec<_>>()
        .join("/")
}
