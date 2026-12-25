//! Notes and to-dos narrowed in the index are the ones a walk over all of
//! them would keep, in the same order.

use crate::common::dev_vault;

use kasten_core::index::{NoteFilter, TaskFilter};
use kasten_core::{Kasten, NoteMeta};

fn paths(notes: &[NoteMeta]) -> Vec<&str> {
    notes.iter().map(|n| n.path.as_str()).collect()
}

fn tagged(note: &NoteMeta, tag: &str) -> bool {
    note.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
}

#[test]
fn notes_by_tag_project_and_type_are_those_of_the_whole_list() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let mut all = k.list().unwrap();
    all.retain(|n| n.kind != "template");
    let project = "photo-organiser";
    for (tag, project, kind) in [
        (None, None, None),
        (Some("PAPER"), None, None),
        (Some("idea"), Some(project), None),
        (None, Some(project), Some("card")),
        (None, Some(project), Some("project")),
        (Some("nothing-has-this"), None, None),
    ] {
        let mut want: Vec<NoteMeta> = all
            .iter()
            .filter(|n| tag.is_none_or(|tag| tagged(n, tag)))
            .filter(|n| project.is_none_or(|p| n.project.as_deref() == Some(p)))
            .filter(|n| kind.is_none_or(|kind| n.kind == kind))
            .cloned()
            .collect();
        let filter = NoteFilter {
            tag,
            project,
            kind,
            newest: None,
        };
        let found = k.notes_like(&filter).unwrap();
        assert_eq!(paths(&found), paths(&want), "{filter:?}");

        want.sort_by_key(|n| std::cmp::Reverse(n.modified));
        want.truncate(3);
        let newest = NoteFilter {
            newest: Some(3),
            ..filter
        };
        assert_eq!(
            paths(&k.notes_like(&newest).unwrap()),
            paths(&want),
            "{newest:?}"
        );
    }
}

#[test]
fn to_dos_by_tag_project_and_state_are_those_of_the_whole_list() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let notes = k.list().unwrap();
    let all = k.tasks().unwrap();
    assert!(all.iter().any(|r| r.done) && all.iter().any(|r| !r.done));
    for (tag, project, done) in [
        (None, None, None),
        (None, None, Some(true)),
        (None, Some("photo-organiser"), Some(false)),
        // Part of a folder's name is no project.
        (None, Some("photo"), None),
        (Some("idea"), None, None),
        (Some("paper"), Some("photo-organiser"), None),
    ] {
        let want: Vec<_> = all
            .iter()
            .filter(|r| done.is_none_or(|d| r.done == d))
            .filter(|r| project.is_none_or(|p| r.path.starts_with(&format!("projects/{p}/"))))
            .filter(|r| {
                tag.is_none_or(|tag| notes.iter().any(|n| n.path == r.path && tagged(n, tag)))
            })
            .cloned()
            .collect();
        let filter = TaskFilter { tag, project, done };
        let found = k.tasks_like(&filter).unwrap();
        for (id, row) in &found {
            let note = notes.iter().find(|n| n.path == row.path).unwrap();
            assert_eq!(*id, note.id);
        }
        let rows: Vec<_> = found.into_iter().map(|(_, row)| row).collect();
        assert_eq!(rows, want, "{filter:?}");
    }
}
