//! What a project holds, counted for the words a person reads before it goes
//! to the trash, and for its one row there.

use std::collections::HashSet;

use serde::Serialize;

use crate::companions;

/// How much a project holds besides its own page. What only belongs to one
/// of these (a page's comments, a smart page's code, a deck's scripts, a
/// diagram's picture) is not counted apart, and hidden files are not counted.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectContents {
    /// Notes of every kind: pages, cards, journal days.
    pub pages: usize,
    pub boards: usize,
    pub decks: usize,
    pub diagrams: usize,
    /// Everything else: pictures, PDFs, sources, data.
    pub files: usize,
}

fn some(count: usize, one: &str, many: &str) -> Option<String> {
    match count {
        0 => None,
        1 => Some(format!("1 {one}")),
        n => Some(format!("{n} {many}")),
    }
}

impl ProjectContents {
    /// Counts what goes with the project whose folder is `folder`: of
    /// `paths`, everything in the folder, and the pages filed elsewhere.
    pub(crate) fn of(folder: &str, paths: &[String]) -> ProjectContents {
        let all: HashSet<&str> = paths.iter().map(String::as_str).collect();
        let mut out = ProjectContents::default();
        for path in paths {
            let inside = path
                .strip_prefix(folder)
                .and_then(|rest| rest.strip_prefix('/'));
            if inside.is_some_and(|rel| rel == "_project.md" || !in_sight(rel))
                || part_of_another(path, &all)
            {
                continue;
            }
            *out.count_of(path) += 1;
        }
        out
    }

    /// The count that the file at `path` belongs to.
    fn count_of(&mut self, path: &str) -> &mut usize {
        if crate::note_name::is_note(path) {
            &mut self.pages
        } else if path.ends_with(".canvas") {
            &mut self.boards
        } else if path.ends_with(".deck") {
            &mut self.decks
        } else if path.ends_with(crate::diagrams::EXT) {
            &mut self.diagrams
        } else {
            &mut self.files
        }
    }

    /// Everything counted.
    pub fn total(&self) -> usize {
        self.pages + self.boards + self.decks + self.diagrams + self.files
    }

    /// `5 pages, 1 whiteboard and 1 deck`; empty when there is nothing.
    pub fn words(&self) -> String {
        let parts: Vec<String> = [
            some(self.pages, "page", "pages"),
            some(self.boards, "whiteboard", "whiteboards"),
            some(self.decks, "deck", "decks"),
            some(self.diagrams, "diagram", "diagrams"),
            some(self.files, "other file", "other files"),
        ]
        .into_iter()
        .flatten()
        .collect();
        match parts.split_last() {
            None => String::new(),
            Some((last, [])) => last.clone(),
            Some((last, before)) => format!("{} and {last}", before.join(", ")),
        }
    }
}

/// Whether the app shows files at this place of a project: nothing hidden,
/// and no packages another tool installed.
fn in_sight(rel: &str) -> bool {
    !rel.split('/')
        .any(|part| part.starts_with('.') || part == "node_modules")
}

/// Whether the file at `path` only belongs to another one of `all`.
fn part_of_another(path: &str, all: &HashSet<&str>) -> bool {
    if companions::is_companion(path) {
        return true;
    }
    let drawn = path
        .strip_suffix(".svg")
        .is_some_and(|source| source.ends_with(crate::diagrams::EXT) && all.contains(source));
    // A script is in the folder named for its deck.
    let scripted = path
        .rsplit_once('/')
        .and_then(|(dir, _)| dir.strip_suffix(crate::deck::SCRIPTS_SUFFIX))
        .is_some_and(|deck| all.contains(format!("{deck}.deck").as_str()));
    drawn || scripted
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_what_a_person_made_and_says_it() {
        let paths: Vec<String> = [
            "projects/trip/_project.md",
            "projects/trip/pages/plan.md",
            "projects/trip/pages/plan.comments.json",
            "projects/trip/pages/app.md",
            "projects/trip/pages/app.smart/data/x.json",
            "projects/trip/boards/map.canvas",
            "projects/trip/decks/talk.deck",
            "projects/trip/decks/talk.scripts/results.js",
            "projects/trip/decks/gone.scripts/results.js",
            "projects/trip/diagrams/flow.drawio",
            "projects/trip/diagrams/flow.drawio.svg",
            "projects/trip/files/photo.jpg",
            "projects/trip/.DS_Store",
            "projects/trip/node_modules/x/readme.md",
            "library/packing.md",
            "library/packing.comments.json",
        ]
        .map(str::to_owned)
        .to_vec();
        let contents = ProjectContents::of("projects/trip", &paths);
        assert_eq!(
            contents,
            ProjectContents {
                pages: 3,
                boards: 1,
                decks: 1,
                diagrams: 1,
                files: 2,
            }
        );
        assert_eq!(
            contents.words(),
            "3 pages, 1 whiteboard, 1 deck, 1 diagram and 2 other files"
        );
        assert_eq!(ProjectContents::default().words(), "");
        let one = ProjectContents {
            boards: 1,
            ..ProjectContents::default()
        };
        assert_eq!(one.words(), "1 whiteboard");
    }
}
