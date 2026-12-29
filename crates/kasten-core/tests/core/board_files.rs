//! A board renamed, moved and copied: its title is in the file and gives the
//! file its name, and links, embeds, cards and addresses that named it follow,
//! in one commit that can be taken back whole.

use std::collections::BTreeMap;
use std::fs;

use crate::change_sets::open;
use crate::common::{NOW, TempVault};
use crate::parity::{lock, refused};
use crate::structure::{done, page, pending};
use crate::structure_agent::set_mode;
use kasten_core::agent::AgentOp;
use kasten_core::board::{BoardChange as C, BoardMoved};
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Error, Kasten, Outcome};
use serde_json::json;

const ME: &Actor = &Actor::Human;
const PROJECT: &str = "photo-organiser";

fn text_of(t: &TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

fn exists(t: &TempVault, path: &str) -> bool {
    t.vault.root().join(path).exists()
}

/// Every board, page and deck, by path.
fn everything(t: &TempVault) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for ext in [".md", ".canvas", ".deck"] {
        for file in t.vault.files(ext).unwrap() {
            out.insert(file.path.clone(), text_of(t, &file.path));
        }
    }
    out
}

/// The board “Trip ideas” with a sticky, a page that names it in every way,
/// and a board with a card and words for it. Returns the three paths.
fn seeded(k: &Kasten) -> (String, String, String) {
    let board = k.create_board(ME, "Trip ideas", None, NOW).unwrap();
    let outer = k.create_board(ME, "Atlas", None, NOW).unwrap();
    let sticky = |text: &str| C::Sticky {
        text: text.into(),
        x: 0,
        y: 600,
    };
    k.board_apply(ME, &board, &[sticky("Pack")], NOW).unwrap();
    k.board_apply(
        ME,
        &outer,
        &[
            C::Card {
                path: board.clone(),
                width: None,
                height: None,
                x: 0,
                y: 0,
            },
            sticky("see [[trip-ideas.canvas]]"),
        ],
        NOW,
    )
    .unwrap();
    let holder = page(k, "Holder", None, None).meta.path;
    k.append(
        ME,
        &holder,
        &format!(
            "![[{board}]]\n\nThe [[trip-ideas.canvas|map]] and [a spot](kasten:board/{board}?node=n1), not `[[trip-ideas.canvas]]`."
        ),
        None,
        NOW,
    )
    .unwrap();
    k.commit_edits().unwrap();
    (board, outer, holder)
}

/// What each place says once the board is at `path`.
fn follows(t: &TempVault, moved: &BoardMoved, outer: &str, holder: &str) {
    let path = &moved.path;
    let name = path.rsplit('/').next().unwrap();
    let text = text_of(t, holder);
    assert!(text.contains(&format!("![[{path}]]")), "{text}");
    assert!(text.contains(&format!("[[{name}|map]]")), "{text}");
    assert!(
        text.contains(&format!("(kasten:board/{path}?node=n1)")),
        "{text}"
    );
    assert!(text.contains("not `[[trip-ideas.canvas]]`"), "{text}");
    let map = text_of(t, outer);
    assert!(
        map.contains(&format!("\"file\":\"{path}\""))
            || map.contains(&format!("\"file\": \"{path}\"")),
        "{map}"
    );
    assert!(map.contains(&format!("see [[{name}]]")), "{map}");
    let mut relinked = moved.relinked.clone();
    relinked.sort();
    let mut wanted = vec![outer.to_owned(), holder.to_owned()];
    wanted.sort();
    assert_eq!(relinked, wanted);
}

#[test]
fn a_renamed_board_takes_its_links_embeds_and_cards_along_and_comes_back_whole() {
    let (t, k, _) = open();
    let (board, outer, holder) = seeded(&k);
    let before = everything(&t);

    let moved = k.rename_board(ME, &board, " Summer plans ", NOW).unwrap();
    assert_eq!(moved.path, "library/summer-plans.canvas");
    assert_eq!(moved.moves, [(board.clone(), moved.path.clone())]);
    assert!(!exists(&t, &board));
    assert_eq!(k.board(&moved.path).unwrap().title, "Summer plans");
    assert!(text_of(&t, &moved.path).contains("Pack"));
    follows(&t, &moved, &outer, &holder);

    let last = k.log(None, 1).unwrap().remove(0);
    assert_eq!(last.message.trim(), "rename: Trip ideas → Summer plans");
    k.undo_commit(&last.id, NOW).unwrap();
    assert_eq!(everything(&t), before);
}

#[test]
fn a_board_moves_into_a_project_and_out_of_it() {
    let (t, k, _) = open();
    let (board, outer, holder) = seeded(&k);
    let before = everything(&t);
    let inside = k.move_board(ME, &board, Some(PROJECT), NOW).unwrap();
    assert_eq!(
        inside.path,
        "projects/photo-organiser/boards/trip-ideas.canvas"
    );
    follows(&t, &inside, &outer, &holder);

    let same = k.move_board(ME, &inside.path, Some(PROJECT), NOW).unwrap();
    assert!(same.moves.is_empty() && same.path == inside.path);

    k.move_board(ME, &inside.path, None, NOW).unwrap();
    assert_eq!(everything(&t), before);
    assert!(k.move_board(ME, &board, Some("nowhere"), NOW).is_err());
    assert_eq!(everything(&t), before);
}

#[test]
fn a_name_that_is_taken_gets_a_free_one_and_nothing_is_lost() {
    let (t, k, _) = open();
    let (board, _, holder) = seeded(&k);
    let taken = k.create_board(ME, "Summer plans", None, NOW).unwrap();
    let kept = text_of(&t, &taken);
    let moved = k.rename_board(ME, &board, "Summer plans", NOW).unwrap();
    assert_eq!(moved.path, "library/summer-plans-2.canvas");
    assert_eq!(text_of(&t, &taken), kept);
    // A title two boards have now is no name for either: the links say the file.
    assert!(text_of(&t, &holder).contains("[[summer-plans-2.canvas|map]]"));

    let there = k
        .create_board(ME, "Summer plans", Some(PROJECT), NOW)
        .unwrap();
    let into = k.move_board(ME, &taken, Some(PROJECT), NOW).unwrap();
    assert!(into.path.ends_with("boards/summer-plans-2.canvas"));
    assert!(exists(&t, &there) && exists(&t, &into.path));
}

#[test]
fn a_title_that_names_the_same_file_changes_only_the_title() {
    let (t, k, _) = open();
    let (board, ..) = seeded(&k);
    let moved = k.rename_board(ME, &board, "Trip: ideas!", NOW).unwrap();
    assert_eq!(moved.path, board);
    assert!(moved.moves.is_empty());
    assert_eq!(k.board(&board).unwrap().title, "Trip: ideas!");
    for bad in ["  ", "a [b]", "a|b", "two\nlines"] {
        let result = k.rename_board(ME, &board, bad, NOW);
        assert!(matches!(result, Err(Error::Invalid(_))), "{bad}");
    }
    assert!(k.rename_board(ME, "library/none.canvas", "X", NOW).is_err());
    assert!(exists(&t, &board));
}

#[test]
fn a_copy_has_all_of_the_board_and_leaves_the_page_to_the_map_it_was_made_from() {
    let (t, k, _) = open();
    let (board, ..) = seeded(&k);
    k.board_apply(
        ME,
        &board,
        &[C::Source {
            source: Some(json!({ "page": "01ABC" })),
        }],
        NOW,
    )
    .unwrap();
    let before = text_of(&t, &board);
    let copy = k.duplicate_board(ME, &board, NOW).unwrap();
    assert_eq!(copy, "library/trip-ideas-copy.canvas");
    assert_eq!(text_of(&t, &board), before);
    let made = text_of(&t, &copy);
    assert!(made.contains("Pack") && !made.contains("01ABC"), "{made}");
    assert_eq!(k.board(&copy).unwrap().title, "Trip ideas copy");
    let second = k.duplicate_board(ME, &board, NOW).unwrap();
    assert_eq!(k.board(&second).unwrap().title, "Trip ideas copy 2");
}

#[test]
fn an_agent_renames_moves_and_copies_a_board_but_not_past_a_lock() {
    let (_t, k, s) = open();
    let (board, outer, holder) = seeded(&k);
    let rename = |path: &str, title: &str| AgentOp::RenameBoard {
        path: path.into(),
        title: title.into(),
    };
    let named = done(k.agent_run(&s, &rename(&board, "Summer"), NOW).unwrap());
    let path = named["path"].as_str().unwrap().to_owned();
    let mv = |path: &str, project: Option<&str>| AgentOp::MoveBoard {
        path: path.into(),
        project: project.map(str::to_owned),
    };
    let moved = done(k.agent_run(&s, &mv(&path, Some(PROJECT)), NOW).unwrap());
    let path = moved["path"].as_str().unwrap().to_owned();
    assert!(path.starts_with("projects/photo-organiser/boards/"));
    let copied = k.agent_run(&s, &AgentOp::DuplicateBoard { path: path.clone() }, NOW);
    assert!(matches!(copied.unwrap(), Outcome::Done { .. }));
    assert!(refused(&k, &s, &rename(&holder, "X")).contains("not a whiteboard"));

    // Words a person locked on another board are not rewritten by an agent.
    let words = k.board(&outer).unwrap().nodes[1].id.clone();
    let hold = |locked| {
        let change = C::Lock {
            ids: vec![words.clone()],
            locked,
        };
        k.board_apply(ME, &outer, &[change], NOW).unwrap();
    };
    hold(true);
    assert!(refused(&k, &s, &rename(&path, "Again")).contains("A locked note on the board"));
    hold(false);
    lock(&k, &holder);
    assert!(refused(&k, &s, &mv(&path, None)).contains("is locked and names"));
}

#[test]
fn a_board_rename_waits_in_review() {
    let (_t, k, s) = open();
    let (board, ..) = seeded(&k);
    set_mode(&k, AgentMode::Review);
    let op = AgentOp::RenameBoard {
        path: board.clone(),
        title: "Summer".into(),
    };
    let id = pending(k.agent_run(&s, &op, NOW).unwrap());
    assert_eq!(k.board(&board).unwrap().title, "Trip ideas");
    let diff = k.proposals().unwrap()[0].diff.clone();
    assert!(
        diff.contains("Rename the whiteboard “Trip ideas” to “Summer”"),
        "{diff}"
    );
    k.accept_proposal(&id, "me", NOW).unwrap();
    assert_eq!(k.board("library/summer.canvas").unwrap().title, "Summer");
}
