//! A lock is for the whole of a batch an agent sends: a `lock` step that unlocks a node does not let a later step of the
//! same batch change it.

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
fn an_agent_cannot_unlock_a_node_and_change_it_in_one_batch() {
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
    let why = invalid(canvas.apply_with(&[unlock.clone(), place.clone()], NOW, &none, true));
    assert!(why.contains("locked"), "{why}");
    assert_eq!(
        canvas, before,
        "a refused batch changes nothing, the unlock with it"
    );

    // The unlock on its own is a batch of its own; the next one may change the node.
    canvas.apply_with(&[unlock], NOW, &none, true).unwrap();
    canvas.apply_with(&[place], NOW, &none, true).unwrap();
    assert_eq!(rect(node(&canvas, &keep)).0, 1);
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
