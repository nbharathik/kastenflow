//! What goes along when pages are merged, besides their text: the way a link
//! to one of their headings finds it on the page it is on now, and their
//! comments. (The merge itself is in reshape.rs.)

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

use super::annotations::{read_comments, write_comments};
use crate::comments::Anchor;
use crate::error::Result;
use crate::id::ulid_at;
use crate::links::redirect::Goes;
use crate::note::NoteMeta;
use crate::pages::{heading_key, headings_at, section_titles};
use crate::rollback::Rollback;
use crate::text_highlights::TextHighlights;
use crate::time::Instant;
use crate::vault::Vault;

/// A merged page's section on the page it is on now.
struct Section {
    /// The heading it is given: its title, with a number when that heading stands there already.
    heading: String,
    /// The headings the page had itself.
    had: HashSet<String>,
    /// The headings above it on the page: a link goes to the first one with its words.
    above: HashSet<String>,
}

/// The sections a merge makes, by the paths of the merged pages.
pub(super) struct Sections {
    into: String,
    by: HashMap<String, Section>,
    /// Links that go to a page's section and not to the heading they name, in words.
    told: RefCell<Vec<String>>,
}

fn keys(body: &str) -> HashSet<String> {
    headings_at(body).into_iter().map(|(key, _)| key).collect()
}

/// `title` as a heading that is not on the page yet.
fn free_heading(title: &str, above: &HashSet<String>) -> String {
    if !above.contains(&heading_key(title)) {
        return title.to_owned();
    }
    (2..)
        .map(|n| format!("{title} ({n})"))
        .find(|name| !above.contains(&heading_key(name)))
        .unwrap_or_else(|| title.to_owned())
}

impl Sections {
    /// For the page at `into`, which has the body `own`, and the pages put at its end, as (path, title, body).
    pub(super) fn new<'a>(
        into: &str,
        own: &str,
        pages: impl Iterator<Item = (&'a str, String, &'a str)>,
    ) -> Sections {
        let mut above = keys(own);
        let mut by = HashMap::new();
        for (path, title, body) in pages {
            let heading = free_heading(&title, &above);
            let had = keys(body);
            let section = Section {
                heading: heading.clone(),
                had: had.clone(),
                above: above.clone(),
            };
            by.insert(path.to_owned(), section);
            above.insert(heading_key(&heading));
            above.extend(had);
        }
        Sections {
            into: into.to_owned(),
            by,
            told: RefCell::default(),
        }
    }

    pub(super) fn heading(&self, path: &str) -> &str {
        self.by.get(path).map_or("", |s| s.heading.as_str())
    }

    /// Where a link to `note` goes now; None when the note stays.
    pub(super) fn route(&self, note: &NoteMeta, heading: Option<&str>) -> Option<Goes> {
        let section = self.by.get(&note.path)?;
        let to = match heading {
            None => section.heading.as_str(),
            Some(heading) => {
                // Of a path of headings, `#A#B`, the last one is where it goes.
                let key = heading_key(heading.rsplit('#').next().unwrap_or(heading));
                if !section.above.contains(&key) && section.had.contains(&key) {
                    heading
                } else {
                    if section.had.contains(&key) && key != heading_key(&section.heading) {
                        self.tell(format!(
                            "Links to “{}#{heading}” go to the heading “{}”: the page has another “{heading}” above it",
                            note.title, section.heading
                        ));
                    }
                    section.heading.as_str()
                }
            }
        };
        Some((self.into.clone(), Some(to.to_owned())))
    }

    pub(super) fn tell(&self, words: String) {
        let mut told = self.told.borrow_mut();
        if !told.contains(&words) {
            told.push(words);
        }
    }

    pub(super) fn told(self) -> Vec<String> {
        self.told.into_inner()
    }
}

/// How a page's sections (between its dividers) are named on the page that now holds its text at its end.
pub(super) struct Renamed {
    was: Vec<String>,
    is: Vec<String>,
}

/// Which time the title at `at` comes up, from 1.
fn nth(titles: &[String], at: usize) -> u32 {
    let same = titles[..=at].iter().filter(|t| **t == titles[at]).count();
    u32::try_from(same).unwrap_or(1)
}

impl Renamed {
    pub(super) fn new(page: &str, whole: &str) -> Renamed {
        Renamed {
            was: section_titles(page),
            is: section_titles(whole),
        }
    }

    /// The place a comment has now. Its words are kept; what was said of the
    /// first section, or of a section that is not found, is said of the page.
    fn anchor(&self, old: &Anchor) -> Anchor {
        let at = (1..self.was.len())
            .find(|at| self.was[*at] == old.section && nth(&self.was, *at) == old.nth);
        let now = at
            .map(|at| self.is.len() - self.was.len() + at)
            .filter(|now| self.is[*now] == old.section);
        Anchor {
            section: now.map(|_| old.section.clone()).unwrap_or_default(),
            nth: now.map_or(1, |now| nth(&self.is, now)),
            ..old.clone()
        }
    }
}

/// Puts the comments of the merged pages with those of the page at `into`:
/// how many there were. The merged pages keep theirs in the trash.
pub(super) fn comments_along(
    vault: &Vault,
    into: &str,
    from: &[(String, Renamed)],
    now: Instant,
    done: &mut Rollback,
) -> Result<usize> {
    let mut all = read_comments(vault, into)?;
    let mut moved = 0;
    for (path, renamed) in from {
        let theirs = read_comments(vault, path)?;
        moved += all.take_in(
            &theirs,
            |anchor| renamed.anchor(anchor),
            || format!("c-{}", ulid_at(now.millis)),
        )?;
    }
    if moved > 0 {
        write_comments(vault, into, &all, done)?;
    }
    Ok(moved)
}

/// How many highlights a web page that is merged leaves with its own file in the trash.
pub(super) fn highlights_left(vault: &Vault, page: &str) -> Result<usize> {
    let rel = crate::text_highlights::sidecar_of(page)?;
    let text = super::annotations::read_sidecar(vault, &rel, crate::companions::HIGHLIGHTS)?;
    Ok(text
        .and_then(|text| TextHighlights::parse(&text).ok())
        .map_or(0, |file| file.highlights().len()))
}
