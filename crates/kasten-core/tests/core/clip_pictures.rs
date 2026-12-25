//! The pictures of a saved page come after the page and take the place of
//! their web addresses, whatever was written in the page meanwhile.

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::clip::WebPicture;
use kasten_core::history::Actor;
use kasten_core::{Kasten, NoteFile};

const CHART: &str = "https://example.com/img/chart.png";
const PHOTO: &str = "https://example.com/img/photo.png";
const PAGE: &str = "<html><head><title>Kiln notes</title></head><body><article><p>Before.</p><p><img src=\"/img/chart.png\" alt=\"A chart\"></p><pre>![A chart](https://example.com/img/chart.png)</pre><p>After.</p><p><img src=\"/img/photo.png\" alt=\"A photo\"></p></article></body></html>";

/// The start of a PNG of `width` by 40: all that is read of one to know it.
fn png(width: u8) -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR\0\0\0".to_vec();
    bytes.push(width);
    bytes.extend_from_slice(&[0, 0, 0, 40, 8, 6, 0, 0, 0]);
    bytes
}

fn picture(address: &str, name: &str, width: u8) -> WebPicture {
    WebPicture {
        address: address.to_owned(),
        name: name.to_owned(),
        bytes: png(width),
    }
}

fn both() -> [WebPicture; 2] {
    [
        picture(CHART, "chart.png", 100),
        picture(PHOTO, "photo.png", 120),
    ]
}

fn saved() -> (common::TempVault, Kasten, NoteFile) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let note = k
        .clip(&Actor::Human, "https://example.com/kiln", PAGE, NOW)
        .unwrap();
    (t, k, note)
}

fn body(note: &NoteFile) -> &str {
    note.text.split_once("\n---\n").unwrap().1
}

#[test]
fn the_pictures_take_the_place_of_their_addresses_in_one_change_that_undo_takes_back() {
    let (t, k, note) = saved();
    let commits = k.log(None, 500).unwrap().len();
    let kept = k
        .keep_pictures(&Actor::Human, &note.meta.path, &both(), NOW)
        .unwrap()
        .unwrap();
    let text = body(&kept);
    assert!(text.contains("![A chart](../assets/chart.png)"), "{text}");
    assert!(text.contains("![A photo](../assets/photo.png)"), "{text}");
    // The same characters in a code block are the page's text.
    assert!(
        text.contains(&format!("```\n![A chart]({CHART})\n```")),
        "{text}"
    );
    assert!(t.vault.root().join("assets/chart.png").is_file());
    let log = k.log(None, 500).unwrap();
    assert_eq!(log.len(), commits + 1);
    assert_eq!(log[0].summary, "pictures: Kiln notes");
    k.undo_commit(&log[0].id, NOW).unwrap();
    assert_eq!(body(&k.read(&note.meta.path).unwrap()), body(&note));
    assert!(!t.vault.root().join("assets/chart.png").exists());
}

#[test]
fn words_written_meanwhile_stay_and_a_picture_taken_out_is_not_kept() {
    let (t, k, note) = saved();
    let mine = body(&note)
        .replace("Before.", "Before, in my words.")
        .replace("![A chart]", "![My name for it]")
        .replace(
            &format!("![A photo]({PHOTO})"),
            &format!("I read {PHOTO} later"),
        );
    k.save_body(&Actor::Human, &note.meta.path, &mine, &note.hash, NOW)
        .unwrap();
    let kept = k
        .keep_pictures(&Actor::Human, &note.meta.path, &both(), NOW)
        .unwrap()
        .unwrap();
    assert_eq!(
        body(&kept),
        // The first one: the same characters in the code block below stay.
        mine.replacen(
            &format!("![My name for it]({CHART})"),
            "![My name for it](../assets/chart.png)",
            1
        )
    );
    assert!(!t.vault.root().join("assets/photo.png").exists());
}

#[test]
fn nothing_is_written_when_the_page_shows_none_of_them() {
    let (t, k, note) = saved();
    k.save_body(
        &Actor::Human,
        &note.meta.path,
        "Only this.\n",
        &note.hash,
        NOW,
    )
    .unwrap();
    // What was typed is committed before the next change, whatever that does.
    k.keep_pictures(&Actor::Human, &note.meta.path, &both(), NOW)
        .unwrap();
    let commits = k.log(None, 500).unwrap().len();
    let kept = k
        .keep_pictures(&Actor::Human, &note.meta.path, &both(), NOW)
        .unwrap();
    assert!(kept.is_none());
    assert_eq!(k.log(None, 500).unwrap().len(), commits);
    assert!(!t.vault.root().join("assets/chart.png").exists());
}

#[test]
fn unsaved_words_in_an_open_page_merge_with_the_pictures() {
    let (_t, k, note) = saved();
    k.keep_pictures(&Actor::Human, &note.meta.path, &both(), NOW)
        .unwrap()
        .unwrap();
    // The window still had the page as it was first saved.
    let typed = body(&note).replace("After.", "After, and more.");
    k.save_body(&Actor::Human, &note.meta.path, &typed, &note.hash, NOW)
        .unwrap();
    let text = k.read(&note.meta.path).unwrap().text;
    assert!(text.contains("After, and more."), "{text}");
    assert!(text.contains("![A chart](../assets/chart.png)"), "{text}");
}
