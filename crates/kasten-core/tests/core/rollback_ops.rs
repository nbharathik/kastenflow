//! Ops that write more than one file leave nothing half done, and a move that could not keep a link says so. The
//! refusals are made with what Windows refuses (a read-only file cannot be replaced), so those tests run there.

use crate::common;

#[cfg(windows)]
use std::fs;

use common::{NOW, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Kasten, Kind, NewNote};

fn page(title: &str, project: Option<&str>) -> NewNote {
    NewNote {
        kind: Kind::Page,
        title: title.to_owned(),
        date: "2026-09-24".to_owned(),
        project: project.map(str::to_owned),
        parent: None,
        template: None,
        icon: None,
    }
}

/// A move that has to rewrite a link in a note that cannot be written moves the note anyway and names the note it could
/// not rewrite, so the person is told which note still points at the old place.
#[cfg(windows)]
#[test]
fn a_move_names_the_notes_whose_links_it_could_not_rewrite() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let h = Actor::Human;
    let packing = k.create(&h, &page("Packing", None), NOW).unwrap();
    let notes = k.create(&h, &page("Notes", None), NOW).unwrap();
    k.save_body(
        &h,
        &notes.meta.path,
        "See [[library/packing|Packing]].\n",
        &notes.hash,
        NOW,
    )
    .unwrap();
    let file = t.vault.root().join(&notes.meta.path);
    let text = fs::read_to_string(&file).unwrap();
    let mut permissions = fs::metadata(&file).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&file, permissions.clone()).unwrap();

    let placed = k.move_placed(&h, &packing.meta.path, Some("photo-organiser"));

    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    fs::set_permissions(&file, permissions).unwrap();
    let placed = placed.unwrap();
    assert_eq!(
        placed.note.meta.path,
        "projects/photo-organiser/pages/packing.md"
    );
    assert_eq!(placed.not_relinked, vec![notes.meta.path.clone()]);
    assert!(placed.relinked.is_empty());
    assert_eq!(
        fs::read_to_string(&file).unwrap(),
        text,
        "the note is as it was"
    );
}

/// A related note that was given an id goes back as it was when a later one cannot be, so a refused property leaves no
/// other note changed.
#[cfg(windows)]
#[test]
fn a_property_that_is_refused_leaves_the_notes_it_named_as_they_were() {
    let t = dev_vault();
    let root = t.vault.root();
    let headed = |title: &str| format!("---\ntitle: {title}\ntype: page\n---\nBody of {title}.\n");
    fs::write(root.join("library/alpha-note.md"), headed("Alpha note")).unwrap();
    fs::write(root.join("library/beta-note.md"), headed("Beta note")).unwrap();
    let k = Kasten::open(root).unwrap();
    let h = Actor::Human;
    let paper = k
        .capture(&h, "A paper\n\nSome words", &["paper".to_owned()], NOW)
        .unwrap();

    let alpha = root.join("library/alpha-note.md");
    let beta = root.join("library/beta-note.md");
    let before = fs::read(&alpha).unwrap();
    let mut permissions = fs::metadata(&beta).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&beta, permissions.clone()).unwrap();

    let props = serde_json::json!({ "related": ["Alpha note", "Beta note"] });
    let result = k.update_props(&h, &paper.meta.path, props.as_object().unwrap(), NOW);

    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    fs::set_permissions(&beta, permissions).unwrap();
    assert!(result.is_err());
    assert_eq!(
        fs::read(&alpha).unwrap(),
        before,
        "the first note did not keep the id it was given"
    );
}

/// A Studio's page never leaves its folder, which holds its code and data:
/// they go to the trash together, and come back together.
#[test]
fn a_studio_goes_to_the_trash_and_comes_back_with_its_folder() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let h = Actor::Human;
    let made = k.create_studio(&h, "Lens", Some("blank"), NOW).unwrap();
    let root = t.vault.root();
    let read = |path: &str| fs::read(root.join(path)).ok();
    let before: Vec<_> = made
        .files
        .iter()
        .map(|f| (f.path.clone(), read(&f.path)))
        .collect();
    assert!(before.iter().all(|(_, bytes)| bytes.is_some()));

    let trashed = k.trash(&h, &made.path, NOW).unwrap();
    for (path, _) in &before {
        assert!(!root.join(path).exists(), "{path} went with the page");
    }

    k.restore_trashed(&h, &trashed).unwrap();
    assert!(root.join(&made.path).is_file());
    for (path, bytes) in &before {
        assert!(read(path) == *bytes, "{path}");
    }
    // An ordinary note is still trashed as before.
    let note = k.create(&h, &page("Plain", None), NOW).unwrap();
    k.trash(&h, &note.meta.path, NOW).unwrap();
}
