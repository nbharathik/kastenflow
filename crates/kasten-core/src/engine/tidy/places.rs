//! Pages without a place: one whose page above is gone, one of a ring of
//! pages that hold each other (which no tree shows), and one at the top that
//! a single other page lists as its own.

use std::collections::{HashMap, HashSet};

use super::{Page, Tidy, plain};
use crate::links::{Directory, Place, Resolution};
use crate::plan::What;

/// The page a line names when it holds a link and nothing else, as the page
/// that was split leaves one, or a list of pages holds them.
fn listed(line: &str) -> Option<&str> {
    let line = line.trim();
    let line = line
        .strip_prefix("- ")
        .or_else(|| line.strip_prefix("* "))
        .unwrap_or(line);
    let inner = line.trim().strip_prefix("[[")?.strip_suffix("]]")?;
    let parts = crate::links::parts(inner);
    (parts.heading.is_none() && !inner.contains("[[")).then_some(parts.target)
}

/// Whether going up from `start` comes back to it.
fn comes_round(up: &HashMap<String, String>, start: &str) -> bool {
    let mut seen = HashSet::new();
    let mut at = up.get(start);
    while let Some(id) = at {
        if id == start {
            return true;
        }
        if !seen.insert(id) {
            return false;
        }
        at = up.get(id);
    }
    false
}

impl Tidy<'_> {
    /// The pages of the project that list others, by the path of each listed.
    fn lists(&self) -> HashMap<String, Vec<&Page>> {
        let directory = Directory::new(&self.all);
        let mut out: HashMap<String, Vec<&Page>> = HashMap::new();
        for page in self.plain_pages().filter(|p| p.meta.kind == "page") {
            for target in page.body.lines().filter_map(listed) {
                if let Resolution::Note(to) = directory.resolve(target, Place::of(&page.meta))
                    && to.path != page.meta.path
                {
                    let by = out.entry(to.path.clone()).or_default();
                    if !by.iter().any(|p| p.meta.path == page.meta.path) {
                        by.push(page);
                    }
                }
            }
        }
        out
    }

    pub(super) fn places(&mut self) {
        let ids: HashMap<&str, &str> = self
            .all
            .iter()
            .filter_map(|n| Some((n.id.as_deref()?, n.title.as_str())))
            .collect();
        // Which page each is in, with what this plan changes of it.
        let mut up: HashMap<String, String> = self
            .all
            .iter()
            .filter_map(|n| Some((n.id.clone()?, n.parent.clone()?)))
            .collect();
        let lists = self.lists();
        let mut found = Vec::new();
        for page in &self.pages {
            let meta = &page.meta;
            if !plain(meta) || meta.kind != "page" || self.gone.contains(&meta.path) {
                continue;
            }
            let id = meta.id.clone().unwrap_or_default();
            let lost = meta
                .parent
                .as_deref()
                .is_some_and(|parent| !ids.contains_key(parent));
            let round = !id.is_empty() && comes_round(&up, &id);
            if meta.parent.is_some() && !lost && !round {
                continue;
            }
            up.remove(&id);
            // One page alone lists it, is in the project, and is not under it.
            let home = match lists.get(&meta.path).map(Vec::as_slice) {
                Some([only]) => only.meta.id.clone().filter(|above| {
                    if above.is_empty() || *above == id || id.is_empty() {
                        return false;
                    }
                    up.insert(id.clone(), above.clone());
                    let fits = !comes_round(&up, &id);
                    if !fits {
                        up.remove(&id);
                    }
                    fits
                }),
                _ => None,
            };
            let above = home.and(lists.get(&meta.path)).map(|by| &by[0].meta);
            let why = match (above, lost, round) {
                (Some(above), ..) => format!("Only “{}” lists it", above.title),
                (None, true, _) => "The page it was in is gone".to_owned(),
                (None, _, true) => "It is inside a page that is inside it".to_owned(),
                _ => continue,
            };
            let parent = above.map(|above| above.path.clone());
            let path = meta.path.clone();
            found.push((why, What::Nest { path, parent }));
        }
        for (why, what) in found {
            self.add(why, what);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_link_alone_on_its_line_lists_a_page() {
        assert_eq!(listed("- [[Ferry|the ferry]]"), Some("Ferry"));
        assert_eq!(listed("  [[Ferry]]  "), Some("Ferry"));
        for line in [
            "See [[Ferry]]",
            "[[Ferry#Times]]",
            "[[A]] [[B]]",
            "![[Ferry]]",
        ] {
            assert_eq!(listed(line), None, "{line}");
        }
    }

    #[test]
    fn a_ring_is_found_and_a_way_into_one_is_not() {
        let up: HashMap<String, String> = [("a", "b"), ("b", "a"), ("c", "a"), ("d", "x")]
            .map(|(k, v)| (k.to_owned(), v.to_owned()))
            .into();
        assert!(comes_round(&up, "a") && comes_round(&up, "b"));
        assert!(!comes_round(&up, "c") && !comes_round(&up, "d"));
    }
}
