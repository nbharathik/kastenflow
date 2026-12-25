//! The folder names of the site. They are part of the links people pass on,
//! so one that went out once stays, whatever the title becomes.

use std::collections::HashSet;

use super::ItemPage;
use crate::slug::slugify;

/// Folders of the site that hold no page.
const RESERVED: [&str; 2] = ["look", "files"];

/// Longer than any slug `free` makes, its number included.
const MAX_BYTES: usize = 140;

/// Whether `slug` is one plain folder name of a page. The record can come
/// from another computer, so what it says is checked before it names a folder.
pub(crate) fn is_plain(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= MAX_BYTES
        && slug.chars().all(|c| c.is_alphanumeric() || c == '-')
        && !RESERVED.contains(&slug.to_lowercase().as_str())
}

/// A slug for `title` that is none of `taken` (in lower case), which it joins.
pub(crate) fn free(title: &str, taken: &mut HashSet<String>) -> String {
    let base = slugify(title);
    let mut slug = base.clone();
    let mut n = 2;
    while !is_plain(&slug) || !taken.insert(slug.to_lowercase()) {
        slug = format!("{base}-{n}");
        n += 1;
    }
    slug
}

/// Which of `published` each of `pages` (its id and path) was, each at most
/// once: by note id first, since a note keeps it when it is renamed or moved.
/// A path alone counts only when one of the two has no id: another note may
/// have taken the place of the first.
pub(crate) fn paired(published: &[ItemPage], pages: &[(Option<&str>, &str)]) -> Vec<Option<usize>> {
    type Same = fn(&ItemPage, Option<&str>, &str) -> bool;
    let by: [Same; 3] = [
        |was, id, path| id.is_some() && was.id.as_deref() == id && was.path == path,
        |was, id, _| id.is_some() && was.id.as_deref() == id,
        |was, id, path| was.path == path && (was.id.is_none() || id.is_none()),
    ];
    let mut out = vec![None; pages.len()];
    let mut used = vec![false; published.len()];
    for same in by {
        for (slot, (id, path)) in out.iter_mut().zip(pages) {
            if slot.is_some() {
                continue;
            }
            *slot = (0..published.len()).find(|&i| !used[i] && same(&published[i], *id, path));
            if let Some(i) = *slot {
                used[i] = true;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_slug_is_plain_free_and_never_one_of_the_sites_own_folders() {
        let mut taken = HashSet::from(["road-map".to_owned()]);
        assert_eq!(free("Road map", &mut taken), "road-map-2");
        assert_eq!(free("ROAD MAP", &mut taken), "road-map-3");
        assert_eq!(free("Look", &mut taken), "look-2");
        assert_eq!(free("files", &mut taken), "files-2");
        assert_eq!(free("???", &mut taken), "untitled");
        for bad in ["", "..", "a/b", "Look", "a.b", "a b", "a\\b"] {
            assert!(!is_plain(bad), "{bad}");
        }
    }

    #[test]
    fn a_page_is_found_by_its_id_and_by_its_path_only_without_one() {
        let was = |id: Option<&str>, path: &str| ItemPage {
            id: id.map(str::to_owned),
            path: path.to_owned(),
            ..ItemPage::default()
        };
        let published = [
            was(Some("A"), "a.md"),
            was(Some("B"), "b.md"),
            was(None, "c.md"),
        ];
        let now = [
            (Some("B"), "moved.md"),
            (Some("X"), "a.md"),
            (Some("B"), "b.md"),
            (Some("C"), "c.md"),
        ];
        assert_eq!(paired(&published, &now), [None, None, Some(1), Some(2)]);
    }
}
