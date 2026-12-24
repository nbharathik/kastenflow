//! A lock keeps a node as it is for an agent: no change that names it is made, and the lock is the person's to take off, by
//! a step of its own, in one batch with a change, or by the side.

use super::{NOW, invalid, node, rect};
use crate::board::{BoardChange as C, Canvas};

fn sticky(text: &str, x: i64, y: i64) -> C {
    C::Sticky {
        text: text.into(),
        x,
        y,
    }
}

/// A board with one locked sticky; returns it and the sticky's id.
fn locked_board() -> (Canvas, String) {
    let mut canvas = Canvas::new("T");
    let made = canvas.apply(&[sticky("Keep", 700, 700)], NOW).unwrap();
    canvas
        .apply(
            &[C::Lock {
                ids: made.clone(),
                locked: true,
            }],
            NOW,
        )
        .unwrap();
    (canvas, made[0].clone())
}

#[test]
fn an_agent_cannot_unlock_a_node_by_itself_or_to_change_it() {
    let (mut canvas, keep) = locked_board();
    let none = |_: &str| -> Option<String> { None };
    let unlock = C::Lock {
        ids: vec![keep.clone()],
        locked: false,
    };
    let place = C::Place {
        id: keep.clone(),
        x: 1,
        y: 1,
        width: None,
        height: None,
    };
    let before = canvas.clone();
    for batch in [
        vec![unlock.clone(), place.clone()],
        vec![unlock],
        vec![place],
    ] {
        let why = invalid(canvas.apply_with(&batch, NOW, &none, true));
        assert!(why.contains("locked"), "{why}");
        assert_eq!(canvas, before, "a refused batch changes nothing");
    }
}

#[test]
fn no_change_that_names_a_locked_node_is_made_for_an_agent_and_the_owner_makes_all_of_them() {
    let mut canvas = Canvas::new("T");
    let made = canvas
        .apply(
            &[
                sticky("Keep", 0, 0),
                sticky("Free", 900, 0),
                C::Card {
                    path: "library/a.md".into(),
                    x: 1_800,
                    y: 0,
                    width: None,
                    height: None,
                },
                C::Section {
                    label: "Later".into(),
                    x: 3_000,
                    y: 0,
                    width: 400,
                    height: 400,
                },
            ],
            NOW,
        )
        .unwrap();
    let [keep, free, card, section] = &made[..] else {
        panic!("four nodes: {made:?}");
    };
    canvas
        .apply(
            &[C::Lock {
                ids: vec![keep.clone(), card.clone(), section.clone()],
                locked: true,
            }],
            NOW,
        )
        .unwrap();
    let id = || keep.clone();
    let both = || vec![keep.clone(), free.clone()];
    let changes = [
        C::Place {
            id: id(),
            x: 5,
            y: 5,
            width: None,
            height: None,
        },
        C::Text {
            id: id(),
            text: "Mine".into(),
        },
        C::Color {
            ids: vec![id()],
            color: Some("1".into()),
        },
        C::Reshape {
            id: id(),
            shape: "ellipse".into(),
        },
        C::Size {
            id: id(),
            width: 500,
            height: 500,
        },
        C::Align {
            ids: both(),
            how: "right".into(),
        },
        C::Arrange {
            ids: both(),
            mode: "columns".into(),
            columns: Some(1),
            gap: Some(200),
            direction: None,
        },
        C::CardSize {
            id: card.clone(),
            size: Some("title".into()),
        },
        C::Collapse {
            id: section.clone(),
            collapsed: true,
        },
        C::Text {
            id: section.clone(),
            text: "Now".into(),
        },
        C::Lock {
            ids: both(),
            locked: false,
        },
        C::Remove { ids: vec![id()] },
    ];
    let none = |_: &str| -> Option<String> { None };
    for change in changes {
        let change = [change];
        let before = canvas.clone();
        let why = invalid(canvas.apply_with(&change, NOW, &none, true));
        assert!(why.contains("locked"), "{change:?}: {why}");
        assert_eq!(canvas, before, "{change:?}");
        let mut owner = canvas.clone();
        owner.apply(&change, NOW).unwrap();
        assert_ne!(owner, before, "{change:?} changes the node");
    }
}

#[test]
fn taking_arrows_off_leaves_what_the_board_keeps_about_its_nodes() {
    let (mut canvas, keep) = locked_board();
    canvas
        .apply(
            &[C::Reshape {
                id: keep.clone(),
                shape: "ellipse".into(),
            }],
            NOW,
        )
        .unwrap();
    let before = canvas.clone();
    let none = |_: &str| -> Option<String> { None };
    // A node's id is no arrow: like an arrow already gone, it is skipped.
    let unlink = [C::Unlink { ids: vec![keep] }];
    canvas.apply_with(&unlink, NOW, &none, true).unwrap();
    assert_eq!(canvas, before);
    canvas.apply(&unlink, NOW).unwrap();
    assert_eq!(canvas, before);
}

#[test]
fn the_owner_unlocks_and_changes_a_node_in_one_batch() {
    let (mut canvas, keep) = locked_board();
    canvas
        .apply(
            &[
                C::Lock {
                    ids: vec![keep.clone()],
                    locked: false,
                },
                C::Place {
                    id: keep.clone(),
                    x: 1,
                    y: 1,
                    width: None,
                    height: None,
                },
            ],
            NOW,
        )
        .unwrap();
    assert_eq!(rect(node(&canvas, &keep)).0, 1);
}
