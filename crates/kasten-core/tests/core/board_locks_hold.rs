//! A node a person locked on a board stays as it is for agents by every way
//! round: taking the lock off, a change that waited while the lock was set,
//! a session taken back, the whole board put in the trash. A person does any
//! of it.

use std::fs;

use crate::change_sets::open;
use crate::common::{NOW, TempVault};
use crate::structure::{commits, done, pending};
use crate::structure_agent::set_mode;
use kasten_core::agent::{AgentOp, Session};
use kasten_core::board::BoardChange as C;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Error, Kasten};
use serde_json::Value;

/// A board a person made with two stickies, the first of them locked;
/// returns its path and the ids of both.
fn board(k: &Kasten) -> (String, String, String) {
    let me = &Actor::Human;
    let path = k.create_board(me, "Plan", None, NOW).unwrap();
    let sticky = |text: &str, x: i64| C::Sticky {
        text: text.into(),
        x,
        y: 0,
    };
    let made = k
        .board_apply(me, &path, &[sticky("Keep", 0), sticky("Free", 600)], NOW)
        .unwrap()
        .made;
    set_lock(k, &path, &made[0], true);
    (path, made[0].clone(), made[1].clone())
}

fn lock(id: &str, locked: bool) -> C {
    C::Lock {
        ids: vec![id.into()],
        locked,
    }
}

/// Locks or unlocks a node, as a person does; committed.
fn set_lock(k: &Kasten, board: &str, id: &str, locked: bool) {
    k.board_apply(&Actor::Human, board, &[lock(id, locked)], NOW)
        .unwrap();
    k.commit_edits().unwrap();
}

fn place(id: &str, x: i64) -> C {
    C::Place {
        id: id.into(),
        x,
        y: 40,
        width: None,
        height: None,
    }
}

fn change(board: &str, changes: Vec<C>) -> AgentOp {
    AgentOp::BoardChanges {
        board: board.into(),
        changes,
        summary: String::new(),
    }
}

fn refused(k: &Kasten, s: &Session, op: &AgentOp) -> String {
    match k.agent_run(s, op, NOW) {
        Err(Error::Invalid(why)) => why,
        other => panic!("expected a refusal, got {other:?}"),
    }
}

fn text(t: &TempVault, board: &str) -> String {
    fs::read_to_string(t.vault.root().join(board)).unwrap()
}

/// The node as the board's file holds it, and whether it is locked.
fn node(t: &TempVault, board: &str, id: &str) -> (Value, bool) {
    let file: Value = serde_json::from_str(&text(t, board)).unwrap();
    let node = file["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == id)
        .unwrap_or_else(|| panic!("no node {id}"))
        .clone();
    let locked = file["x-kasten"]["locked"]
        .as_array()
        .is_some_and(|ids| ids.iter().any(|v| v == id));
    (node, locked)
}

#[test]
fn a_lock_is_taken_off_by_a_person_only_in_every_mode() {
    let (t, k, s) = open();
    let (board, keep, _) = board(&k);
    let before = text(&t, &board);
    let trusted = Session::start("claude-code", NOW);
    k.trust_session(&trusted.id, NOW.millis + 3_600_000)
        .unwrap();
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        set_mode(&k, mode);
        for s in [&s, &trusted] {
            for op in [
                change(&board, vec![lock(&keep, false)]),
                change(&board, vec![lock(&keep, false), place(&keep, 90)]),
                change(&board, vec![place(&keep, 90)]),
            ] {
                let why = refused(&k, s, &op);
                assert!(why.contains("locked"), "{mode:?}: {why}");
            }
        }
        assert_eq!(text(&t, &board), before, "{mode:?}");
    }
    assert!(k.proposals().unwrap().is_empty(), "nothing waits either");

    set_lock(&k, &board, &keep, false);
    done(
        k.agent_run(&s, &change(&board, vec![place(&keep, 90)]), NOW)
            .unwrap(),
    );
    assert_eq!(node(&t, &board, &keep).0["x"], 90);
}

#[test]
fn a_change_that_waited_does_not_reach_a_node_locked_meanwhile() {
    let (t, k, s) = open();
    let (board, keep, _) = board(&k);
    set_lock(&k, &board, &keep, false);
    set_mode(&k, AgentMode::Review);
    let moved = pending(
        k.agent_run(&s, &change(&board, vec![place(&keep, 90)]), NOW)
            .unwrap(),
    );
    set_lock(&k, &board, &keep, true);
    let before = text(&t, &board);
    let why = k
        .accept_proposal(&moved, "me", NOW)
        .unwrap_err()
        .to_string();
    assert!(why.contains("locked"), "{why}");
    assert_eq!(text(&t, &board), before);
    // Unlocked by the person, the same proposal is made.
    set_lock(&k, &board, &keep, false);
    k.accept_proposal(&moved, "me", NOW).unwrap();
    assert_eq!(node(&t, &board, &keep).0["x"], 90);
}

#[test]
fn a_session_is_not_taken_back_over_a_node_that_is_locked_now() {
    let (t, k, _) = open();
    let (board, keep, free) = board(&k);
    set_lock(&k, &board, &keep, false);
    let run = |changes: Vec<C>| {
        let s = Session::start("claude-code", NOW);
        done(k.agent_run(&s, &change(&board, changes), NOW).unwrap());
        s
    };
    let undo = |s: &Session| AgentOp::UndoSession {
        session: s.id.clone(),
    };
    let moved = run(vec![place(&keep, 90)]);
    let other = run(vec![place(&free, 900)]);
    // The agent locks the other one itself: from then on that lock holds too.
    let locked = run(vec![lock(&free, true)]);
    set_lock(&k, &board, &keep, true);
    let before = text(&t, &board);
    for s in [&moved, &other, &locked] {
        let why = refused(&k, s, &undo(s));
        assert!(why.contains("locked"), "{why}");
        assert_eq!(text(&t, &board), before);
    }

    // A lock on one node leaves what was done to the others to be taken back.
    set_lock(&k, &board, &free, false);
    done(k.agent_run(&other, &undo(&other), NOW).unwrap());
    assert_eq!(node(&t, &board, &free).0["x"], 600);
    assert_eq!(node(&t, &board, &keep).0["x"], 90);

    // A person takes back what was done to the locked one.
    let undone = k.undo_session(&moved.id, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{:?}", undone.conflict);
    let (back, still) = node(&t, &board, &keep);
    assert_eq!((back["x"].as_i64(), still), (Some(0), true));
}

#[test]
fn a_board_that_holds_a_locked_node_goes_to_the_trash_by_a_person_only() {
    let (t, k, s) = open();
    let (path, ..) = board(&k);
    let trash = AgentOp::Trash {
        path: path.clone(),
        reason: None,
    };
    let count = commits(&k);
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        set_mode(&k, mode);
        let why = refused(&k, &s, &trash);
        assert!(why.contains("locked"), "{mode:?}: {why}");
    }
    assert!(t.vault.root().join(&path).exists());
    assert_eq!(commits(&k), count);
    k.trash(&Actor::Human, &path, NOW).unwrap();
    assert!(!t.vault.root().join(&path).exists());

    // One with nothing locked on it goes as before.
    let plain = k.create_board(&Actor::Human, "Plain", None, NOW).unwrap();
    done(
        k.agent_run(
            &s,
            &AgentOp::Trash {
                path: plain.clone(),
                reason: None,
            },
            NOW,
        )
        .unwrap(),
    );
    assert!(!t.vault.root().join(&plain).exists());
}

#[test]
fn an_agent_still_works_around_a_locked_node() {
    let (t, k, s) = open();
    let (board, keep, free) = board(&k);
    let before = node(&t, &board, &keep);
    done(
        k.agent_run(
            &s,
            &change(
                &board,
                vec![
                    place(&free, 900),
                    C::Sticky {
                        text: "New".into(),
                        x: 0,
                        y: 900,
                    },
                    C::Connect {
                        from: "Free".into(),
                        to: "Keep".into(),
                        label: None,
                        from_side: None,
                        to_side: None,
                    },
                    C::Arrange {
                        ids: vec![],
                        mode: "grid".into(),
                        columns: None,
                        gap: None,
                        direction: None,
                    },
                    lock("New", true),
                    // Said again of a node that is locked: nothing changes.
                    lock(&keep, true),
                    // Not an arrow, so nothing is taken off.
                    C::Unlink {
                        ids: vec![keep.clone()],
                    },
                ],
            ),
            NOW,
        )
        .unwrap(),
    );
    assert_eq!(node(&t, &board, &keep), before);
    done(
        k.agent_run(
            &s,
            &AgentOp::Connect {
                board: board.clone(),
                from: "New".into(),
                to: "Keep".into(),
                label: Some("needs".into()),
            },
            NOW,
        )
        .unwrap(),
    );
    assert_eq!(node(&t, &board, &keep), before);
}

/// A page with a locked card on a board, and a second page.
fn carded(k: &Kasten) -> (String, String) {
    let me = &Actor::Human;
    let page = |title: &str| {
        let new = kasten_core::NewNote {
            kind: kasten_core::Kind::Page,
            title: title.into(),
            date: "2026-09-24".into(),
            project: None,
            parent: None,
            template: None,
            icon: None,
        };
        k.create(me, &new, NOW).unwrap().meta.path
    };
    let (shown, other) = (page("Shown"), page("Other"));
    let board = k.create_board(me, "Cards", None, NOW).unwrap();
    let card = C::Card {
        path: shown.clone(),
        x: 0,
        y: 0,
        width: None,
        height: None,
    };
    let made = k.board_apply(me, &board, &[card], NOW).unwrap().made;
    set_lock(k, &board, &made[0], true);
    (shown, other)
}

#[test]
fn the_page_of_a_locked_card_is_not_taken_from_under_it() {
    let (t, k, s) = open();
    let (shown, other) = carded(&k);
    let trash = |path: &str| AgentOp::Trash {
        path: path.into(),
        reason: None,
    };
    let merge = AgentOp::MergeNotes {
        into: other.clone(),
        from: vec![shown.clone()],
    };
    for op in [trash(&shown), merge] {
        let why = refused(&k, &s, &op);
        assert!(why.contains("locked card"), "{why}");
        assert!(t.vault.root().join(&shown).exists());
    }
    done(k.agent_run(&s, &trash(&other), NOW).unwrap());
    k.trash(&Actor::Human, &shown, NOW).unwrap();
}
