//! Pages that two computers changed in the same place, found by the copy
//! beside them, and settled as one change.

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
use kasten_core::clashes::ClashSide::{Both, Mine, Theirs};
use kasten_core::clashes::{ClashKind, ClashPart, ClashSide, Settled};
use kasten_core::history::Actor;
use kasten_core::{Kasten, Result};

const PAGE: &str = "library/p.md";
const COPY: &str = "library/p (from other computer 2026-10-06 09-30).md";
const HERE: &str = "---\r\nid: A1\r\ntitle: Pea\r\nx-odd:   {a: 1}   # kept\r\ntags: [a]\r\nupdated: 2026-09-23T10:00:00Z\r\n---\r\nOne\r\nTwo\r\nThree\r\nFour\r\nFive";
const THERE: &str = "---\r\nid: B2\r\ntitle: Pea (from other computer 2026-10-06 09-30)\r\nx-odd:   {a: 1}   # kept\r\ntags: [b]\r\nupdated: 2026-09-23T11:00:00Z\r\n---\r\nOne\r\nDos\r\nThree\r\nCuatro\r\nFive";

fn vault(files: &[(&str, &[u8])]) -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    for (path, bytes) in files {
        let file = k.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, bytes).unwrap();
    }
    k.rescan(NOW.millis).unwrap();
    (t, k)
}

fn page() -> (TempVault, Kasten) {
    vault(&[(PAGE, HERE.as_bytes()), (COPY, THERE.as_bytes())])
}

fn bytes(k: &Kasten, path: &str) -> Vec<u8> {
    fs::read(k.root().join(path)).unwrap()
}

fn text(k: &Kasten, path: &str) -> String {
    String::from_utf8(bytes(k, path)).unwrap()
}

fn there(k: &Kasten, path: &str) -> bool {
    k.root().join(path).exists()
}

fn settle(k: &Kasten, copy: &str, choices: &[ClashSide]) -> Result<Settled> {
    let view = k.clash(copy)?;
    let (mine, theirs) = (&view.mine_hash, &view.theirs_hash);
    k.settle_clash(&Actor::Human, copy, mine, theirs, choices, NOW)
}

/// Where the trash has the file that was at `path`.
fn in_trash(k: &Kasten, path: &str) -> Option<String> {
    let folders = fs::read_dir(k.root().join(".trash")).ok()?;
    folders
        .flatten()
        .map(|f| format!(".trash/{}/{path}", f.file_name().to_string_lossy()))
        .find(|p| there(k, p))
}

#[test]
fn lists_what_kastenflow_left_with_its_page_still_there() {
    let board = "library/b (conflict 2026-10-06 09-30).canvas";
    let diagram = "library/d (from other computer 2026-10-06 09-30).drawio";
    let (_t, k) = vault(&[
        (PAGE, HERE.as_bytes()),
        (COPY, THERE.as_bytes()),
        ("library/b.canvas", b"{}"),
        (board, b"{}"),
        ("library/d.drawio", b"<mxfile/>"),
        ("library/d.drawio.svg", b"<svg/>"),
        (diagram, b"<mxfile/>"),
        (
            "library/d.drawio (from other computer 2026-10-06 09-30).svg",
            b"<svg/>",
        ),
        ("library/gone (conflict 2026-10-06 09-30).md", b"x"),
        ("library/p (Ada's conflicted copy 2026-12-24).md", b"x"),
    ]);
    let found = k.clashes().unwrap();
    let found: Vec<_> = found
        .iter()
        .map(|c| (c.copy.as_str(), c.path.as_str(), c.title.as_str(), c.kind))
        .collect();
    assert_eq!(
        found,
        [
            (board, "library/b.canvas", "b", ClashKind::File),
            (diagram, "library/d.drawio", "d", ClashKind::File),
            (COPY, PAGE, "Pea", ClashKind::Text),
        ]
    );
}

#[test]
fn each_place_takes_its_own_choice_and_undo_gives_both_files_back() {
    let (_t, k) = page();
    let view = k.clash(COPY).unwrap();
    assert_eq!(view.clash.title, "Pea");
    let differing: Vec<_> = view
        .parts
        .iter()
        .filter(|p| !matches!(p, ClashPart::Same { .. }))
        .collect();
    assert_eq!(differing.len(), 3, "{differing:?}");

    let settled = settle(&k, COPY, &[Both, Theirs, Both]).unwrap();
    assert_eq!(settled.path, PAGE);
    assert_eq!(
        text(&k, PAGE),
        HERE.replace("[a]", "[a, b]")
            .replace("10:00", "11:00")
            .replace("Two", "Dos")
            .replace("Four", "Four\r\nCuatro")
    );
    assert!(!there(&k, COPY));
    assert_eq!(text(&k, &in_trash(&k, COPY).unwrap()), THERE);
    assert!(k.clashes().unwrap().is_empty());
    let commit = settled.commit.expect("an entry");
    let log = k.log(None, 5).unwrap();
    assert_eq!(
        (&log[0].id, log[0].summary.as_str()),
        (&commit, "settle: Pea")
    );

    assert!(k.undo_commit(&commit, NOW).unwrap().conflict.is_none());
    assert_eq!(
        (text(&k, PAGE), text(&k, COPY)),
        (HERE.into(), THERE.into())
    );
    assert!(in_trash(&k, COPY).is_none());
}

#[test]
fn all_of_one_side() {
    let (_t, k) = page();
    settle(&k, COPY, &[Mine; 3]).unwrap();
    assert_eq!(text(&k, PAGE), HERE, "not even its time changes");
    assert!(!there(&k, COPY) && in_trash(&k, COPY).is_some());

    let (_t, k) = page();
    settle(&k, COPY, &[Theirs; 3]).unwrap();
    let as_page = THERE
        .replace("B2", "A1")
        .replace(" (from other computer 2026-10-06 09-30)", "");
    assert_eq!(text(&k, PAGE), as_page);
}

#[test]
fn without_a_history_the_page_as_it_was_is_in_the_trash() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    fs::write(k.root().join(PAGE), HERE).unwrap();
    fs::write(k.root().join(COPY), THERE).unwrap();
    assert!(!k.has_history());
    let settled = settle(&k, COPY, &[Theirs; 3]).unwrap();
    assert_eq!(settled.commit, None);
    assert_eq!(text(&k, &in_trash(&k, PAGE).unwrap()), HERE);
    assert_eq!(text(&k, &in_trash(&k, COPY).unwrap()), THERE);
}

#[test]
fn a_page_that_changed_meanwhile_is_left_alone() {
    for changed in [PAGE, COPY] {
        let (_t, k) = page();
        let view = k.clash(COPY).unwrap();
        fs::write(k.root().join(changed), "Newer\n").unwrap();
        let before = (bytes(&k, PAGE), bytes(&k, COPY));
        let err = k
            .settle_clash(
                &Actor::Human,
                COPY,
                &view.mine_hash,
                &view.theirs_hash,
                &[Theirs; 3],
                NOW,
            )
            .unwrap_err();
        assert!(err.to_string().contains("changed meanwhile"), "{err}");
        assert_eq!((bytes(&k, PAGE), bytes(&k, COPY)), before);
        assert!(in_trash(&k, COPY).is_none());
    }
    // Choices that do not fit write nothing either.
    let (_t, k) = page();
    assert!(settle(&k, COPY, &[Mine]).is_err());
    assert!(k.clash(PAGE).is_err());
    assert_eq!(
        (text(&k, PAGE), text(&k, COPY)),
        (HERE.into(), THERE.into())
    );
}

#[test]
fn a_step_that_fails_puts_everything_back() {
    // The place where the page goes in the trash is taken by a file.
    let (_t, k) = page();
    let _ = fs::remove_dir_all(k.root().join(".trash"));
    let view = k.clash(COPY).unwrap();
    fs::write(k.root().join(".trash"), "in the way").unwrap();
    let (mine, theirs) = (&view.mine_hash, &view.theirs_hash);
    assert!(
        k.settle_clash(&Actor::Human, COPY, mine, theirs, &[Theirs; 3], NOW)
            .is_err()
    );
    assert_eq!(
        (text(&k, PAGE), text(&k, COPY)),
        (HERE.into(), THERE.into())
    );
}

#[test]
fn a_later_step_that_fails_puts_the_earlier_ones_back() {
    let diagram = "library/d (from other computer 2026-10-06 09-30).drawio";
    let picture = "library/d (from other computer 2026-10-06 09-30).drawio.svg";
    // Where the picture should go is a folder: by then both sources moved.
    let (_t, k) = vault(&[
        ("library/d.drawio", b"mine"),
        (diagram, b"theirs"),
        (picture, b"their picture"),
        ("library/d.drawio.svg/x.txt", b"in the way"),
    ]);
    assert!(settle(&k, diagram, &[Theirs]).is_err());
    assert_eq!(text(&k, "library/d.drawio"), "mine");
    assert_eq!(text(&k, diagram), "theirs");
    assert_eq!(text(&k, picture), "their picture");
    assert!(in_trash(&k, "library/d.drawio").is_none());
}

#[test]
fn comments_on_the_copy_go_to_the_trash_with_it() {
    let comments = COPY.replace(".md", ".comments.json");
    let (_t, k) = vault(&[
        (PAGE, HERE.as_bytes()),
        (COPY, THERE.as_bytes()),
        (&comments, b"{}"),
    ]);
    let settled = settle(&k, COPY, &[Mine; 3]).unwrap();
    assert!(!there(&k, &comments) && in_trash(&k, &comments).is_some());
    k.undo_commit(&settled.commit.unwrap(), NOW).unwrap();
    assert_eq!(text(&k, &comments), "{}");
}

/// Two boards, and a third with a card for the copy.
fn boards() -> (TempVault, Kasten, &'static str) {
    let copy = "library/b (from other computer 2026-10-06 09-30).canvas";
    let shows = format!(
        "{{\"nodes\":[{{\"id\":\"n\",\"type\":\"file\",\"file\":\"{copy}\",\"x\":0,\"y\":0,\"width\":10,\"height\":10}}],\"edges\":[]}}"
    );
    let (t, k) = vault(&[
        ("library/b.canvas", b"{\"nodes\":[],\"edges\":[],\"m\":1}"),
        (copy, b"{\"nodes\":[],\"edges\":[],\"t\":1}"),
        ("library/shows.canvas", shows.as_bytes()),
        ("library/b 2.canvas", b"{}"),
    ]);
    (t, k, copy)
}

#[test]
fn a_board_is_settled_whole() {
    let mine = "{\"nodes\":[],\"edges\":[],\"m\":1}";
    let theirs = "{\"nodes\":[],\"edges\":[],\"t\":1}";
    let board = "library/b.canvas";
    for side in [Mine, Theirs, Both] {
        let (_t, k, copy) = boards();
        let shows = text(&k, "library/shows.canvas");
        let view = k.clash(copy).unwrap();
        assert_eq!((view.clash.kind, view.parts.len()), (ClashKind::File, 0));
        let settled = settle(&k, copy, &[side]).unwrap();
        assert!(!there(&k, copy));
        match side {
            Mine => {
                assert_eq!(text(&k, board), mine);
                assert_eq!(text(&k, &in_trash(&k, copy).unwrap()), theirs);
            }
            Theirs => {
                assert_eq!(text(&k, board), theirs);
                assert_eq!(text(&k, &in_trash(&k, board).unwrap()), mine);
            }
            Both => {
                assert_eq!(text(&k, board), mine);
                assert_eq!(text(&k, "library/b 3.canvas"), theirs);
                assert!(text(&k, "library/shows.canvas").contains("library/b 3.canvas"));
            }
        }
        assert!(k.clashes().unwrap().is_empty());
        let undone = k.undo_commit(&settled.commit.unwrap(), NOW).unwrap();
        assert!(undone.conflict.is_none());
        assert_eq!(
            (text(&k, board), text(&k, copy)),
            (mine.into(), theirs.into())
        );
        assert_eq!(text(&k, "library/shows.canvas"), shows);
        assert!(!there(&k, "library/b 3.canvas"));
    }
}

#[test]
fn a_diagram_takes_its_picture_along_and_a_photo_is_a_file_like_any() {
    let diagram = "library/d (from other computer 2026-10-06 09-30).drawio";
    let picture = "library/d.drawio (from other computer 2026-10-06 09-30).svg";
    let photo = "assets/x (from other computer 2026-10-06 09-30).png";
    let (_t, k) = vault(&[
        ("library/d.drawio", b"mine"),
        ("library/d.drawio.svg", b"my picture"),
        (diagram, b"theirs"),
        (picture, b"their picture"),
        ("assets/x.png", &[0xff, 0, 1]),
        (photo, &[0xff, 0, 2]),
    ]);
    settle(&k, diagram, &[Theirs]).unwrap();
    assert_eq!(text(&k, "library/d.drawio"), "theirs");
    assert_eq!(text(&k, "library/d.drawio.svg"), "their picture");
    assert!(!there(&k, diagram) && !there(&k, picture));

    let settled = settle(&k, photo, &[Both]).unwrap();
    assert_eq!(bytes(&k, "assets/x.png"), [0xff, 0, 1]);
    assert_eq!(bytes(&k, "assets/x 2.png"), [0xff, 0, 2]);
    k.undo_commit(&settled.commit.unwrap(), NOW).unwrap();
    assert_eq!(bytes(&k, photo), [0xff, 0, 2]);
}

#[test]
fn other_text_is_settled_place_by_place_too() {
    let copy = "library/t (from other computer 2026-10-06 09-30).tex";
    let (_t, k) = vault(&[("library/t.tex", b"a\nb\nc\n"), (copy, b"a\nB\nc\n")]);
    let view = k.clash(copy).unwrap();
    assert_eq!(
        (view.clash.kind, view.clash.title.as_str()),
        (ClashKind::Text, "t.tex")
    );
    settle(&k, copy, &[Both]).unwrap();
    assert_eq!(text(&k, "library/t.tex"), "a\nb\nB\nc\n");
}
