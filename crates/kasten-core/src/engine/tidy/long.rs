//! Very long pages, split at their headings: each big section becomes a
//! sub-page, and what is short stays where it is.

use std::collections::HashSet;

use super::Tidy;
use crate::links::title_key;
use crate::pages::{cuts, heading_key};
use crate::plan::What;

/// A page with more words than this is a small book: about fifteen minutes
/// to read.
const LONG: u32 = 3_500;
/// A section with fewer words is not worth a page of its own.
const BIG_SECTION: usize = 250;
/// Fewer big sections than this, and splitting helps nobody.
const FEWEST: usize = 3;

impl Tidy<'_> {
    pub(super) fn long_pages(&mut self) {
        // A page with a change to its text or in a merge waits for the next
        // time: a split moves its links to other pages.
        let busy: HashSet<&str> = self
            .changes
            .iter()
            .filter_map(|change| match &change.what {
                What::FixLink { path, .. } => Some(path.as_str()),
                _ => None,
            })
            .collect();
        let taken: HashSet<String> = self.all.iter().map(|n| title_key(&n.title)).collect();
        let mut found = Vec::new();
        for page in self.plain_pages().filter(|p| p.meta.kind == "page") {
            let meta = &page.meta;
            if meta.words <= LONG
                || busy.contains(meta.path.as_str())
                || self.kept.contains(&meta.path)
                || self.held_by_a_lock(meta)
            {
                continue;
            }
            let Ok(sections) = cuts(&page.body, &[], None) else {
                continue;
            };
            // A heading that is there twice names only its first section, and
            // a title another page has makes links ask which is meant.
            let mut keys = HashSet::new();
            let clear = sections
                .iter()
                .all(|c| keys.insert(heading_key(&c.heading)));
            let headings: Vec<String> = sections
                .iter()
                .filter(|c| page.body[c.under.clone()].split_whitespace().count() >= BIG_SECTION)
                .filter(|c| !taken.contains(&title_key(&c.title)))
                .map(|c| c.heading.clone())
                .collect();
            if clear && headings.len() >= FEWEST {
                let why = format!("Very long: {} words", meta.words);
                let path = meta.path.clone();
                found.push((
                    why,
                    What::Split {
                        path,
                        headings,
                        level: None,
                    },
                ));
            }
        }
        for (why, what) in found {
            self.add(why, what);
        }
    }
}
