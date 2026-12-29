//! Where a page opens (`opens` in its frontmatter) is in the note index, as
//! written, so that a list knows it without opening the file.

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Kasten, NoteMeta};

const PAGE: &str = "library/opens.md";

/// A vault opened with `text` as a page in it.
fn open(text: &str) -> (TempVault, Kasten) {
    let t = dev_vault();
    fs::write(t.vault.root().join(PAGE), text).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn listed(k: &Kasten) -> NoteMeta {
    let notes = k.list().unwrap();
    notes.into_iter().find(|n| n.path == PAGE).unwrap()
}

fn on_disk(k: &Kasten) -> String {
    fs::read_to_string(k.root().join(PAGE)).unwrap()
}

#[test]
fn the_list_has_it_after_each_change_and_undo_brings_it_back() {
    let first = "---\ntitle: Opens\nupdated: 2026-09-24T08:00:00Z\nopens: tab\nx-other:  {a: 1}   # mine\n---\nBody.\n";
    let (_t, k) = open(first);
    assert_eq!(listed(&k).opens.as_deref(), Some("tab"));

    k.set_meta(&Actor::Human, PAGE, "opens", Some("peek-side"), NOW)
        .unwrap();
    assert_eq!(listed(&k).opens.as_deref(), Some("peek-side"));
    assert_eq!(on_disk(&k), first.replace("opens: tab", "opens: peek-side"));
    // Each change is a commit of its own, so that the last one is undone alone.
    k.commit_edits().unwrap();

    k.set_meta(&Actor::Human, PAGE, "opens", None, NOW).unwrap();
    assert_eq!(listed(&k).opens, None);
    assert_eq!(on_disk(&k), first.replace("opens: tab\n", ""));

    k.commit_edits().unwrap();
    let last = k.log(None, 1).unwrap().remove(0);
    k.undo_commit(&last.id, NOW).unwrap();
    assert_eq!(listed(&k).opens.as_deref(), Some("peek-side"));
    assert_eq!(on_disk(&k), first.replace("opens: tab", "opens: peek-side"));
}

#[test]
fn a_value_the_app_does_not_know_is_kept_and_listed_as_written() {
    let (_t, k) = open("---\ntitle: Opens\nopens:  ' Sideways '   # mine\n---\nBody.\n");
    assert_eq!(listed(&k).opens.as_deref(), Some("Sideways"));
    k.set_meta(&Actor::Human, PAGE, "icon", Some("🧪"), NOW)
        .unwrap();
    assert!(on_disk(&k).contains("\nopens:  ' Sideways '   # mine\n"));
    assert_eq!(listed(&k).opens.as_deref(), Some("Sideways"));
}

#[test]
fn a_value_that_is_no_text_is_none_and_hides_nothing_else() {
    for odd in ["7", "true", "[tab]", "{a: tab}", "", "''"] {
        let (_t, k) = open(&format!(
            "---\ntitle: Opens\nopens: {odd}\nlocked: true\n---\nBody.\n"
        ));
        let meta = listed(&k);
        assert_eq!(meta.opens, None, "{odd}");
        assert!(meta.locked && meta.title == "Opens", "{odd}");
        // Left out for the window too, as when the page has no such key.
        assert!(serde_json::to_value(&meta).unwrap().get("opens").is_none());
    }
}
