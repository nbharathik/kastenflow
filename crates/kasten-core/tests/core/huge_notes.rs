//! A Markdown file far larger than a note can be is not read into memory by the vault's bulk scans (the list of notes and the
//! search index): such a file is left out of them, and everything else goes on as it was.

use crate::common::dev_vault;

use std::fs;

use kasten_core::{Kasten, MOST_NOTE_BYTES};

#[test]
fn a_file_over_the_ceiling_is_left_out_of_the_list_and_the_index_and_the_rest_is_there() {
    let t = dev_vault();
    let huge = t.vault.root().join("inbox/huge.md");
    fs::create_dir_all(huge.parent().unwrap()).unwrap();
    let mut text = String::from("---\ntitle: Huge\n---\n");
    text.push_str(&"word ".repeat(MOST_NOTE_BYTES as usize / 5 + 10));
    fs::write(&huge, &text).unwrap();
    assert!(fs::metadata(&huge).unwrap().len() > MOST_NOTE_BYTES);

    let k = Kasten::open(t.vault.root()).unwrap();
    let paths: Vec<String> = k.list().unwrap().into_iter().map(|n| n.path).collect();
    assert!(!paths.iter().any(|p| p == "inbox/huge.md"), "{paths:?}");
    assert!(
        paths.iter().any(|p| p == "library/zettelkasten-method.md"),
        "the other notes are there"
    );
    assert!(
        k.search("word", 20)
            .unwrap()
            .iter()
            .all(|h| h.path != "inbox/huge.md")
    );
    // The file itself is untouched.
    assert_eq!(fs::read_to_string(&huge).unwrap().len(), text.len());
}
