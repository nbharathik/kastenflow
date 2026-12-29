//! Looking for the text in many pages. The files are read, not the search
//! index: it holds words, and a match may be part of one, so asking it could
//! miss a page. Many pages are shared out among a few threads.

use std::thread;

use super::{Kasten, NoteMatches};
use crate::frontmatter::{Front, split};
use crate::note::{content_hash, is_locked, title_of};
use crate::replace::{FindSpec, find_in_body, samples_of, title_matches};
use crate::vault::Vault;

/// Samples shown for each page.
const SAMPLES: usize = 3;
/// Pages looked in before asking whether enough were found.
const ROUND: usize = 2_000;
/// Fewer pages than this for a thread are not worth starting it.
const LEAST_EACH: usize = 100;
/// More threads than this only wait for the disk.
const MOST_THREADS: usize = 8;

/// The matches in the page at `path`; None when it has none, or cannot be read.
fn look_in(vault: &Vault, path: &str, spec: &FindSpec) -> Option<NoteMatches> {
    let text = crate::note_text::read(&vault.path_of(path).ok()?).ok()?;
    let parts = split(&text);
    let front = Front::read(parts.prefix);
    let title = title_of(path, &front);
    let found = find_in_body(parts.body, spec);
    let title_hit = title_matches(&title, spec);
    if found.is_empty() && !title_hit {
        return None;
    }
    Some(NoteMatches {
        path: path.to_owned(),
        title,
        hash: content_hash(&text),
        count: found.len(),
        samples: samples_of(parts.body, &found, SAMPLES),
        title_hit,
        locked: is_locked(&front),
    })
}

fn look_in_all(vault: &Vault, paths: &[String], spec: &FindSpec) -> Vec<NoteMatches> {
    paths
        .iter()
        .filter_map(|path| look_in(vault, path, spec))
        .collect()
}

/// `look_in_all` on several threads, the pages in the same order.
fn look_together(vault: &Vault, paths: &[String], spec: &FindSpec) -> Vec<NoteMatches> {
    let cores = thread::available_parallelism().map_or(1, usize::from);
    let threads = cores.min(MOST_THREADS).min(paths.len() / LEAST_EACH);
    if threads < 2 {
        return look_in_all(vault, paths, spec);
    }
    thread::scope(|scope| {
        let parts: Vec<_> = paths
            .chunks(paths.len().div_ceil(threads))
            .map(|part| (part, scope.spawn(move || look_in_all(vault, part, spec))))
            .collect();
        parts
            .into_iter()
            // A thread that failed must not hide pages: its part is read here.
            .flat_map(|(part, running)| {
                running
                    .join()
                    .unwrap_or_else(|_| look_in_all(vault, part, spec))
            })
            .collect()
    })
}

impl Kasten {
    /// The first `most` of `paths` that hold the text in their body or title.
    pub(super) fn look_among(
        &self,
        paths: &[String],
        spec: &FindSpec,
        most: usize,
    ) -> Vec<NoteMatches> {
        let mut out = Vec::new();
        for round in paths.chunks(ROUND) {
            if out.len() >= most {
                break;
            }
            out.extend(look_together(&self.vault, round, spec));
        }
        out.truncate(most);
        out
    }
}
