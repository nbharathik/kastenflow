//! A note whose frontmatter does not parse as YAML is not rewritten by a tag or
//! property edit: reading it gives no tags and no props, so writing from that
//! would drop the ones the file holds. The edit is refused with a plain
//! sentence and the file stays byte for byte.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Error, Kasten};
use serde_json::{Map, json};

const TAGGED: &str = "library/broken-tags.md";
const PROPPED: &str = "library/broken-props.md";
const TAGGED_TEXT: &str =
    "---\ntitle: Broken tags\ntype: card\ntags: [a, b]\nbad: [unclosed\n---\nBody.\n";
const PROPPED_TEXT: &str = "---\ntitle: Broken props\ntype: card\nprops: {status: Idea, venue: CHI}\nbad: [unclosed\n---\nBody.\n";

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    fs::write(t.vault.root().join(TAGGED), TAGGED_TEXT).unwrap();
    fs::write(t.vault.root().join(PROPPED), PROPPED_TEXT).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn text_of(t: &common::TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

fn plain(err: &Error) -> String {
    match err {
        Error::Invalid(words) => words.clone(),
        other => panic!("not a plain refusal: {other:?}"),
    }
}

#[test]
fn adding_a_tag_to_a_note_with_broken_yaml_is_refused_and_the_file_is_untouched() {
    let (t, k) = open();
    let err = k
        .set_tags(&Actor::Human, TAGGED, &["c".to_owned()], &[], NOW)
        .unwrap_err();
    assert!(plain(&err).contains("frontmatter"), "{err}");
    assert_eq!(text_of(&t, TAGGED), TAGGED_TEXT);
}

#[test]
fn tagging_many_refuses_the_whole_when_one_note_has_broken_yaml() {
    let (t, k) = open();
    let other = "library/zettelkasten-method.md";
    let other_before = text_of(&t, other);
    let paths = vec![other.to_owned(), TAGGED.to_owned()];
    let err = k
        .add_tag_to_many(&Actor::Human, &paths, "c", NOW)
        .unwrap_err();
    assert!(plain(&err).contains("frontmatter"), "{err}");
    assert_eq!(text_of(&t, TAGGED), TAGGED_TEXT);
    assert_eq!(text_of(&t, other), other_before);
}

#[test]
fn setting_a_property_on_a_note_with_broken_yaml_is_refused_and_the_file_is_untouched() {
    let (t, k) = open();
    let mut props = Map::new();
    props.insert("status".to_owned(), json!("Done"));
    let err = k
        .update_props(&Actor::Human, PROPPED, &props, NOW)
        .unwrap_err();
    assert!(plain(&err).contains("frontmatter"), "{err}");
    assert_eq!(text_of(&t, PROPPED), PROPPED_TEXT);
}
