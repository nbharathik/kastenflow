//! A picture of an area of a web page: one commit with the picture, its
//! sidecar and a card that shows it; undo takes back all of it, and what is
//! no picture writes nothing.

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::clip::{AreaPicture, Target};
use kasten_core::history::Actor;

const URL: &str = "https://example.com/guide/slip-box";

/// The start of a PNG of 100 by 40: all that is read of one to know it.
fn png() -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
    bytes.extend_from_slice(&[0, 0, 0, 100, 0, 0, 0, 40, 8, 6, 0, 0, 0]);
    bytes
}

fn picture() -> AreaPicture {
    AreaPicture {
        url: URL.to_owned(),
        title: "Slip-box [basics]".to_owned(),
        png: png(),
        day: Some("2026-09-20".to_owned()),
        via: "extension".to_owned(),
        tags: vec!["reading".to_owned()],
    }
}

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

#[test]
fn an_area_becomes_a_card_with_its_picture_in_one_commit_that_undo_takes_back() {
    let (t, k) = open();
    let commits = k.log(None, 500).unwrap().len();
    let note = k
        .capture_picture(&Actor::Human, &picture(), &Target::Inbox, NOW)
        .unwrap();
    assert_eq!(note.meta.tags, ["capture", "reading"]);
    assert_eq!(note.meta.props["url"], URL);
    assert_eq!(note.meta.props["via"], "extension");
    assert_eq!(note.meta.props["captured"], "2026-09-20");
    assert!(
        note.text.ends_with(concat!(
            "---\n![Part of Slip-box basics](../assets/example-com-2026-09-20.png)\n\n",
            "Picture from [example.com](https://example.com/guide/slip-box) on 2026-09-20.\n"
        )),
        "{}",
        note.text
    );
    let file = t.vault.root().join("assets/example-com-2026-09-20.png");
    assert_eq!(std::fs::read(&file).unwrap(), png());
    let log = k.log(None, 500).unwrap();
    assert_eq!(log.len(), commits + 1);
    k.undo_commit(&log[0].id, NOW).unwrap();
    assert!(!file.exists());
    assert!(!t.vault.root().join(&note.meta.path).exists());
}

#[test]
fn a_picture_goes_to_a_project_and_the_same_one_twice_is_one_file() {
    let (_t, k) = open();
    let place = Target::Project("photo-organiser".to_owned());
    let first = k
        .capture_picture(&Actor::Human, &picture(), &place, NOW)
        .unwrap();
    assert!(first.meta.path.starts_with("projects/photo-organiser/"));
    let second = k
        .capture_picture(&Actor::Human, &picture(), &Target::Inbox, NOW)
        .unwrap();
    assert!(first.text.contains("/assets/example-com-2026-09-20.png)"));
    assert!(
        second
            .text
            .contains("(../assets/example-com-2026-09-20.png)")
    );
}

#[test]
fn what_is_no_png_or_has_no_place_writes_nothing() {
    let (_t, k) = open();
    let commits = k.log(None, 500).unwrap().len();
    let notes = k.list().unwrap().len();
    let refused = |change: &dyn Fn(&mut AreaPicture), target: Target| {
        let mut one = picture();
        change(&mut one);
        assert!(
            k.capture_picture(&Actor::Human, &one, &target, NOW)
                .is_err()
        );
    };
    refused(
        &|p| p.png = b"<svg xmlns=\"x\"></svg>".to_vec(),
        Target::Inbox,
    );
    refused(
        &|p| p.png = b"\xff\xd8\xff\xe0 a photo".to_vec(),
        Target::Inbox,
    );
    refused(&|p| p.png = b"\x89PNG\r\n\x1a\n".to_vec(), Target::Inbox);
    refused(&|p| p.day = Some("yesterday](x)".to_owned()), Target::Inbox);
    refused(&|p| p.url = "file:///etc/passwd".to_owned(), Target::Inbox);
    refused(&|_| {}, Target::Project("no-such".to_owned()));
    let page = Target::Page {
        path: "inbox/x.md".to_owned(),
        heading: None,
    };
    refused(&|_| {}, page);
    assert_eq!(k.log(None, 500).unwrap().len(), commits);
    assert_eq!(k.list().unwrap().len(), notes);
}
