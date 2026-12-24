//! What goes to the trash with something, and comes back with it: the pages
//! below a page, and everything in the folder of a project. The trash, its
//! list and putting back all ask here, so what went together is shown as one
//! thing and comes back as one.

use std::collections::{HashMap, HashSet};

use crate::note::NoteMeta;
use crate::studio::folder_of_page;

/// Files (vault paths, with the metadata of those that are notes) and which
/// of them belong together.
pub(crate) struct Together<'a> {
    files: Vec<(&'a str, Option<&'a NoteMeta>)>,
    /// The notes with this id as their parent.
    children: HashMap<&'a str, Vec<usize>>,
    /// The folder names of the projects whose page is among the files.
    projects: HashSet<&'a str>,
}

impl<'a> Together<'a> {
    pub(crate) fn new(files: Vec<(&'a str, Option<&'a NoteMeta>)>) -> Together<'a> {
        let mut children: HashMap<&str, Vec<usize>> = HashMap::new();
        let mut projects = HashSet::new();
        for (i, (path, meta)) in files.iter().copied().enumerate() {
            // A project goes and comes back by its own page alone, whatever a
            // parent written by hand in its header says: trashing one page
            // must never take a project along unseen.
            if let Some(name) = folder_of_page(path) {
                projects.insert(name);
            } else if let Some(parent) = meta.and_then(|m| m.parent.as_deref()) {
                children.entry(parent).or_default().push(i);
            }
        }
        Together {
            files,
            children,
            projects,
        }
    }

    /// The files that go with the one at `top`, itself first: for a project's
    /// page everything in its folder, and the pages below any of these,
    /// wherever they are filed.
    pub(crate) fn with(&self, top: usize) -> Vec<usize> {
        let mut seen = HashSet::from([top]);
        let mut out = vec![top];
        if let Some(name) = folder_of_page(self.files[top].0) {
            out.extend(
                (0..self.files.len())
                    .filter(|&i| project_of(self.files[i].0) == Some(name) && seen.insert(i)),
            );
        }
        let mut next = 0;
        while next < out.len() {
            let id = self.files[out[next]].1.and_then(|m| m.id.as_deref());
            for &child in id
                .and_then(|id| self.children.get(id))
                .into_iter()
                .flatten()
            {
                if seen.insert(child) {
                    out.push(child);
                }
            }
            next += 1;
        }
        out
    }

    /// The files to show, each with those that go with it: a file in the
    /// folder of a project that is here is part of it, and a page below one
    /// that is shown is not shown apart. Parents that loop, which only hand
    /// edits make, are all shown, so nothing is ever out of sight.
    pub(crate) fn shown(&self) -> Vec<(usize, Vec<usize>)> {
        let own: Vec<(usize, Vec<usize>)> = (0..self.files.len())
            .filter(|&i| !self.in_a_project(self.files[i].0))
            .map(|i| (i, self.with(i)))
            .collect();
        let sets: HashMap<usize, HashSet<usize>> = own
            .iter()
            .filter(|(_, with)| with.len() > 1)
            .map(|(i, with)| (*i, with.iter().copied().collect()))
            .collect();
        let above = |i: usize| {
            sets.iter()
                .filter(move |(j, with)| **j != i && with.contains(&i))
                .map(|(j, _)| *j)
        };
        own.iter()
            .filter(|(i, _)| above(*i).all(|j| sets.get(i).is_some_and(|own| own.contains(&j))))
            .cloned()
            .collect()
    }

    /// Whether `path` is in the folder of a project that is among the files,
    /// and is not its page.
    fn in_a_project(&self, path: &str) -> bool {
        folder_of_page(path).is_none()
            && project_of(path).is_some_and(|name| self.projects.contains(name))
    }
}

/// The folder name of the project whose folder holds `path`.
fn project_of(path: &str) -> Option<&str> {
    path.strip_prefix("projects/")?
        .split_once('/')
        .map(|(name, _)| name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::meta_for;

    /// (path, id, parent) for each note.
    fn notes(of: &[(&str, &str, &str)]) -> Vec<NoteMeta> {
        of.iter()
            .map(|(path, id, parent)| {
                meta_for(path, &format!("---\nid: {id}\nparent: {parent}\n---\n"), 0)
            })
            .collect()
    }

    fn with(all: &[NoteMeta], path: &str) -> Vec<String> {
        let top = all.iter().position(|n| n.path == path).unwrap();
        Together::new(all.iter().map(|n| (n.path.as_str(), Some(n))).collect())
            .with(top)
            .into_iter()
            .map(|i| all[i].path.clone())
            .collect()
    }

    #[test]
    fn a_project_takes_its_folder_and_the_pages_below_it_and_no_other_project() {
        let all = notes(&[
            ("projects/a/_project.md", "A", "X"),
            ("projects/a/pages/loose.md", "L", ""),
            ("library/under-loose.md", "U", "L"),
            ("library/deeper.md", "D", "U"),
            ("projects/b/_project.md", "B", "A"),
            ("projects/b/pages/x.md", "X", ""),
            ("library/other.md", "O", ""),
        ]);
        assert_eq!(
            with(&all, "projects/a/_project.md"),
            [
                "projects/a/_project.md",
                "projects/a/pages/loose.md",
                "library/under-loose.md",
                "library/deeper.md"
            ]
        );
        // A page a project was filed under by hand goes alone.
        assert_eq!(
            with(&all, "projects/b/pages/x.md"),
            ["projects/b/pages/x.md"]
        );
    }

    #[test]
    fn what_is_part_of_something_shown_is_not_shown_apart() {
        let all = notes(&[
            ("projects/a/_project.md", "A", ""),
            ("projects/a/pages/loose.md", "L", ""),
            ("library/under-loose.md", "U", "L"),
            ("projects/left/pages/alone.md", "P", ""),
            ("library/loop-1.md", "1", "2"),
            ("library/loop-2.md", "2", "1"),
        ]);
        let mut files: Vec<(&str, Option<&NoteMeta>)> =
            all.iter().map(|n| (n.path.as_str(), Some(n))).collect();
        files.push(("projects/a/boards/map.canvas", None));
        let shown: Vec<&str> = Together::new(files.clone())
            .shown()
            .into_iter()
            .map(|(i, _)| files[i].0)
            .collect();
        assert_eq!(
            shown,
            [
                "projects/a/_project.md",
                "projects/left/pages/alone.md",
                "library/loop-1.md",
                "library/loop-2.md"
            ]
        );
    }
}
