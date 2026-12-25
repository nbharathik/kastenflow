//! A file and a folder of one name, as when one computer made the file
//! `Recipes` and the other a folder `Recipes`. Only one of them can have the
//! name, and git's index drops the other without a word: so the file goes to
//! a free name beside the folder.

use std::collections::BTreeSet;

/// Every folder that `paths` lie in.
pub(super) fn folders_of<'a>(paths: impl IntoIterator<Item = &'a str>) -> BTreeSet<String> {
    paths
        .into_iter()
        .flat_map(|path| path.match_indices('/').map(|(at, _)| path[..at].to_owned()))
        .collect()
}

/// The first of `Name 2.ext`, `Name 3.ext`… that is not `taken`.
pub(super) fn beside(path: &str, taken: &dyn Fn(&str) -> bool) -> String {
    let name_at = path.rfind('/').map_or(0, |at| at + 1);
    let (stem, ext) = match path[name_at..].rfind('.') {
        Some(dot) if dot > 0 => path.split_at(name_at + dot),
        _ => (path, ""),
    };
    let mut n = 2;
    loop {
        let name = format!("{stem} {n}{ext}");
        if !taken(&name) {
            return name;
        }
        n += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_goes_to_the_first_free_name() {
        let folders = folders_of(["a/b/c.md", "d.md"]);
        assert_eq!(folders.into_iter().collect::<Vec<_>>(), ["a", "a/b"]);
        let taken = |path: &str| path == "a/Plan 2.md" || path == "a.b/Plan 2";
        assert_eq!(beside("a/Plan.md", &taken), "a/Plan 3.md");
        assert_eq!(beside("a.b/Plan", &taken), "a.b/Plan 3");
        assert_eq!(beside(".hidden", &taken), ".hidden 2");
    }
}
