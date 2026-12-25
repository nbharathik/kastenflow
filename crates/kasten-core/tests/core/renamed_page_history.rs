//! A page that got another name or went to another folder keeps its history:
//! its earlier versions are listed, read, named and put back under the name it
//! has now, whether it was renamed in KastenFlow or by another program.

use std::fs;

use kasten_core::Kasten;
use kasten_core::history::Actor;

use crate::common::{NOW, TempVault, dev_vault};

const PAGE: &str = "library/zettelkasten-method.md";
const ME: Actor = Actor::Human;

fn open(t: &TempVault) -> Kasten {
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    k
}

/// Another program writes `text` at the end of the page; the new version's commit.
fn write_more(t: &TempVault, k: &Kasten, path: &str, text: &str) -> String {
    let file = t.vault.root().join(path);
    fs::write(&file, fs::read_to_string(&file).unwrap() + text).unwrap();
    k.commit_external().unwrap();
    k.log(Some(path), 1).unwrap()[0].id.clone()
}

fn ids(k: &Kasten, path: &str) -> Vec<String> {
    let log = k.log(Some(path), 100).unwrap();
    log.into_iter().map(|c| c.id).collect()
}

#[test]
fn a_renamed_page_lists_reads_and_puts_back_the_versions_from_before() {
    let t = dev_vault();
    let k = open(&t);
    let first = write_more(&t, &k, PAGE, "\nThe first words.\n");
    let old = fs::read_to_string(t.vault.root().join(PAGE)).unwrap();
    write_more(&t, &k, PAGE, "\nThe second words.\n");
    let before = ids(&k, PAGE);

    let now = k
        .rename(&ME, PAGE, "Notes in boxes", NOW)
        .unwrap()
        .note
        .meta
        .path;
    assert_ne!(now, PAGE);
    let after = ids(&k, &now);
    assert_eq!(
        after.len(),
        before.len() + 1,
        "the rename and all from before"
    );
    assert!(after.ends_with(&before));
    // And once more, after the page was written in under its new name.
    let last = write_more(&t, &k, &now, "\nThe third words.\n");
    assert_eq!(ids(&k, &now)[0], last);
    assert!(ids(&k, &now).ends_with(&before));

    assert_eq!(k.file_at(&first, &now).unwrap().as_deref(), Some(&*old));
    k.restore_version(&ME, &now, &first, NOW).unwrap();
    assert_eq!(fs::read_to_string(t.vault.root().join(&now)).unwrap(), old);
    assert!(!t.vault.root().join(PAGE).exists());
}

#[test]
fn a_page_another_program_renamed_and_changed_is_known_by_its_id() {
    let t = dev_vault();
    let k = open(&t);
    write_more(&t, &k, PAGE, "\nThe first words.\n");
    let before = ids(&k, PAGE);
    let root = t.vault.root();
    fs::rename(root.join(PAGE), root.join("inbox/boxes.md")).unwrap();
    write_more(&t, &k, "inbox/boxes.md", "\nMore, in the same step.\n");
    assert!(ids(&k, "inbox/boxes.md").ends_with(&before));
}

#[test]
fn a_page_in_the_place_of_another_has_only_its_own_history() {
    let t = dev_vault();
    let k = open(&t);
    let first = write_more(&t, &k, PAGE, "\nThe first words.\n");
    let old = fs::read_to_string(t.vault.root().join(PAGE)).unwrap();
    let moved = k
        .rename(&ME, PAGE, "Notes in boxes", NOW)
        .unwrap()
        .note
        .meta
        .path;
    // Another page is made where the first one was.
    let file = t.vault.root().join(PAGE);
    fs::write(
        &file,
        "---\nid: 01J00000000000000000000NEW\ntype: page\n---\nAnother page.\n",
    )
    .unwrap();
    k.commit_external().unwrap();

    assert_eq!(k.file_at(&first, &moved).unwrap().as_deref(), Some(&*old));
    assert!(ids(&k, &moved).contains(&first));
}

#[test]
fn the_names_given_to_versions_stay_with_a_renamed_page() {
    let t = dev_vault();
    let k = open(&t);
    let first = write_more(&t, &k, PAGE, "\nThe first words.\n");
    let named = k
        .name_version(&ME, PAGE, "Before the committee", None, NOW)
        .unwrap();
    let other = "inbox/look-at-json-canvas-spec.md";
    k.name_version(&ME, other, "Another page's", None, NOW)
        .unwrap();
    let now = k
        .rename(&ME, PAGE, "Notes in boxes", NOW)
        .unwrap()
        .note
        .meta
        .path;
    // A version from before the rename can be given a name too.
    let later = k
        .name_version(&ME, &now, "The first", Some(&first), NOW)
        .unwrap();

    let names = k.named_versions(&now).unwrap();
    let names: Vec<&str> = names.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(names, [&*later, &*named]);
    assert_eq!(k.named_versions(other).unwrap().len(), 1);
}
