//! What a page has inside it. A sub-page names its page by id. A project's
//! page also has what lies in the project's folder and is in no other page.

use std::collections::HashSet;

use crate::note::NoteMeta;
use crate::studio::{folder_of_page, page_of_folder};

/// Whether a note can have others inside it.
fn holds(note: &NoteMeta) -> bool {
    matches!(note.kind.as_str(), "page" | "project")
}

/// Whether the page at `path` is `note` or somewhere inside it: below one of
/// its sub-pages, or in the project it is the page of.
pub fn within(notes: &[NoteMeta], note: &NoteMeta, path: &str) -> bool {
    let mut seen = HashSet::new();
    let mut waiting = vec![path.to_owned()];
    while let Some(path) = waiting.pop() {
        if path == note.path {
            return true;
        }
        // A ring of parents, made by hand, ends too.
        if !seen.insert(path.clone()) {
            continue;
        }
        let Some(page) = notes.iter().find(|n| n.path == path) else {
            continue;
        };
        let parent = page
            .parent
            .as_deref()
            .and_then(|id| notes.iter().find(|n| n.id.as_deref() == Some(id)));
        // What is in no page is in its project, whose page may be in one.
        if let Some(project) = page.project.as_deref()
            && !parent.is_some_and(holds)
        {
            waiting.push(page_of_folder(project));
        }
        waiting.extend(parent.map(|parent| parent.path.clone()));
    }
    false
}

/// Those of `notes` that are directly inside the page `holder`, in no order.
pub fn inside(notes: Vec<NoteMeta>, holder: &NoteMeta) -> Vec<NoteMeta> {
    let project = folder_of_page(&holder.path);
    let holders: HashSet<String> = notes
        .iter()
        .filter(|note| project.is_some() && holds(note))
        .filter_map(|note| note.id.clone())
        .collect();
    notes
        .into_iter()
        .filter(|note| {
            if note.path == holder.path {
                return false;
            }
            match note.parent.as_deref() {
                Some(id) if Some(id) == holder.id.as_deref() => true,
                // A parent that is not there, or holds no pages, is none.
                Some(id) if holders.contains(id) => false,
                _ => {
                    project.is_some()
                        && note.project.as_deref() == project
                        && matches!(note.kind.as_str(), "page" | "card")
                }
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::meta_for;

    fn note(path: &str, head: &str) -> NoteMeta {
        meta_for(path, &format!("---\n{head}\n---\n"), 0)
    }

    fn titles(notes: &[NoteMeta], holder: &NoteMeta) -> Vec<String> {
        let mut found: Vec<String> = inside(notes.to_vec(), holder)
            .into_iter()
            .map(|note| note.title)
            .collect();
        found.sort();
        found
    }

    #[test]
    fn a_page_has_its_sub_pages_and_a_project_also_what_is_in_no_page() {
        let notes = [
            note("projects/trip/_project.md", "id: P\ntitle: Trip"),
            note("projects/trip/pages/route.md", "id: R\ntitle: Route"),
            note("projects/trip/pages/stop.md", "title: Stop\nparent: R"),
            note("projects/trip/pages/food.md", "title: Food\nparent: P"),
            note("projects/trip/pages/lost.md", "title: Lost\nparent: GONE"),
            note("projects/trip/cards/idea.md", "title: Idea"),
            note("projects/trip/journal/2026/2026-09-23.md", ""),
            note("projects/other/pages/far.md", "title: Far"),
            note("library/list.md", "title: List\nparent: P"),
        ];
        assert_eq!(
            titles(&notes, &notes[0]),
            ["Food", "Idea", "List", "Lost", "Route"]
        );
        assert_eq!(titles(&notes, &notes[1]), ["Stop"]);
    }

    #[test]
    fn within_goes_up_through_pages_and_projects() {
        let notes = [
            note("library/year.md", "id: Y\ntitle: Year"),
            note("projects/trip/_project.md", "id: P\ntitle: Trip\nparent: Y"),
            note("projects/trip/pages/route.md", "id: R\ntitle: Route"),
            note(
                "projects/trip/pages/stop.md",
                "id: S\ntitle: Stop\nparent: R",
            ),
            note("library/far.md", "id: F\ntitle: Far"),
            note("library/a.md", "id: A\ntitle: A\nparent: B"),
            note("library/b.md", "id: B\ntitle: B\nparent: A"),
        ];
        let within = |of: usize, at: usize| within(&notes, &notes[of], &notes[at].path);
        for at in 0..4 {
            assert!(within(0, at), "all of it is in the year, {at} too");
        }
        assert!(within(1, 3), "a stop of a route is in the trip");
        assert!(within(2, 3));
        assert!(!within(3, 2) && !within(1, 0) && !within(0, 4));
        assert!(
            !within(4, 5),
            "two pages that hold each other are in no third"
        );
        assert!(within(5, 6) && within(6, 5));
    }

    #[test]
    fn a_project_page_without_an_id_still_has_its_pages() {
        let notes = [
            note("projects/trip/_project.md", "title: Trip"),
            note("projects/trip/pages/route.md", "title: Route"),
        ];
        assert_eq!(titles(&notes, &notes[0]), ["Route"]);
        let page = note("library/a.md", "title: A");
        assert!(titles(&notes, &page).is_empty());
    }
}
