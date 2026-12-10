//! What an agent does to lay a board out: naming nodes by their words, also
//! ones made in the same batch, lining up, spacing, grids and trees, fitting
//! words, locks, and a batch that applies whole or not at all.

use super::{NOW, invalid, node, rect};
use crate::board::{BoardChange as C, Canvas};

fn sticky(text: &str, x: i64, y: i64) -> C {
    C::Sticky {
        text: text.into(),
        x,
        y,
    }
}

fn names(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_owned()).collect()
}

fn arrange(mode: &str) -> C {
    C::Arrange {
        ids: vec![],
        mode: mode.into(),
        columns: None,
        gap: None,
        direction: None,
    }
}

#[test]
fn a_node_made_in_a_batch_can_be_named_by_its_words_later_in_it() {
    let mut canvas = Canvas::new("T");
    let made = canvas
        .apply(
            &[
                sticky("Auth", 0, 0),
                sticky("DB", 0, 0),
                C::Connect {
                    from: "auth".into(),
                    to: " DB ".into(),
                    label: Some("reads".into()),
                    from_side: None,
                    to_side: None,
                },
            ],
            NOW,
        )
        .unwrap();
    assert_eq!(made.len(), 3);
    let edge = &canvas.edges()[0];
    assert_eq!(edge["fromNode"], made[0].as_str());
    assert_eq!(edge["toNode"], made[1].as_str());
}

#[test]
fn an_unknown_or_shared_name_is_refused_and_nothing_changes() {
    let mut canvas = Canvas::new("T");
    canvas
        .apply(&[sticky("Same", 0, 0), sticky("Same", 10, 10)], NOW)
        .unwrap();
    let before = canvas.clone();
    let place = |id: &str| C::Place {
        id: id.into(),
        x: 5,
        y: 5,
        width: None,
        height: None,
    };
    let why = invalid(canvas.apply(&[sticky("New", 1, 1), place("Same")], NOW));
    assert!(why.contains("Several nodes"), "{why}");
    let why = invalid(canvas.apply(&[sticky("New", 1, 1), place("Nope")], NOW));
    assert!(why.contains("No node Nope"), "{why}");
    assert_eq!(canvas, before);
}

#[test]
fn a_grid_fills_rows_and_columns_fill_down() {
    let mut canvas = Canvas::new("T");
    let words = ["a", "b", "c", "d"];
    let mut changes: Vec<C> = words.iter().map(|w| sticky(w, 0, 0)).collect();
    changes.push(arrange("grid"));
    let made = canvas.apply(&changes, NOW).unwrap();
    let at = |i: usize| rect(node(&canvas, &made[i]));
    assert_eq!(at(0), (0, 0, 260, 120));
    assert_eq!(at(1), (300, 0, 260, 120));
    assert_eq!(at(2), (0, 160, 260, 120));
    assert_eq!(at(3), (300, 160, 260, 120));

    let mut down = Canvas::new("T");
    let mut changes: Vec<C> = words.iter().map(|w| sticky(w, 0, 0)).collect();
    changes.push(C::Arrange {
        ids: vec![],
        mode: "columns".into(),
        columns: Some(2),
        gap: Some(20),
        direction: None,
    });
    let made = down.apply(&changes, NOW).unwrap();
    let at = |i: usize| rect(node(&down, &made[i]));
    // Two columns of two, each filled downwards.
    assert_eq!((at(0).0, at(0).1), (0, 0));
    assert_eq!((at(1).0, at(1).1), (0, 140));
    assert_eq!((at(2).0, at(2).1), (280, 0));
    assert_eq!((at(3).0, at(3).1), (280, 140));
}

#[test]
fn columns_come_out_as_many_as_were_asked_for_when_there_are_nodes_enough() {
    // Nine nodes in four columns are 3, 2, 2 and 2 (filling a column of three first gave three columns).
    let mut canvas = Canvas::new("T");
    let mut changes: Vec<C> = (0..9).map(|i| sticky(&format!("n{i}"), 0, 0)).collect();
    changes.push(C::Arrange {
        ids: vec![],
        mode: "columns".into(),
        columns: Some(4),
        gap: Some(20),
        direction: None,
    });
    let made = canvas.apply(&changes, NOW).unwrap();
    let xs: std::collections::BTreeSet<i64> =
        made.iter().map(|id| rect(node(&canvas, id)).0).collect();
    let counts: Vec<usize> = xs
        .iter()
        .map(|x| {
            made.iter()
                .filter(|id| rect(node(&canvas, id)).0 == *x)
                .count()
        })
        .collect();
    assert_eq!(counts, [3, 2, 2, 2], "{xs:?}");

    // Fewer nodes than columns: one column each, no empty ones.
    let mut few = Canvas::new("T");
    let mut changes: Vec<C> = (0..2).map(|i| sticky(&format!("f{i}"), 0, 0)).collect();
    changes.push(C::Arrange {
        ids: vec![],
        mode: "columns".into(),
        columns: Some(5),
        gap: Some(20),
        direction: None,
    });
    let made = few.apply(&changes, NOW).unwrap();
    assert_ne!(rect(node(&few, &made[0])).0, rect(node(&few, &made[1])).0);
}

#[test]
fn a_tree_puts_children_side_by_side_under_their_parent() {
    let mut canvas = Canvas::new("T");
    let connect = |from: &str, to: &str| C::Connect {
        from: from.into(),
        to: to.into(),
        label: None,
        from_side: None,
        to_side: None,
    };
    let made = canvas
        .apply(
            &[
                sticky("A", 0, 0),
                sticky("B", 0, 0),
                sticky("C", 0, 0),
                connect("A", "B"),
                connect("A", "C"),
                arrange("tree"),
            ],
            NOW,
        )
        .unwrap();
    let at = |i: usize| rect(node(&canvas, &made[i]));
    assert_eq!((at(0).0, at(0).1), (150, 0));
    assert_eq!((at(1).0, at(1).1), (0, 200));
    assert_eq!((at(2).0, at(2).1), (300, 200));

    let mut across = canvas.clone();
    across
        .apply(
            &[C::Arrange {
                ids: vec![],
                mode: "tree".into(),
                columns: None,
                gap: None,
                direction: Some("right".into()),
            }],
            NOW,
        )
        .unwrap();
    let side = |i: usize| rect(node(&across, &made[i]));
    // The parent is left of its children, which stack one above the other.
    assert!(side(0).0 < side(1).0 && side(1).0 == side(2).0 && side(1).1 < side(2).1);
}

#[test]
fn nodes_line_up_and_space_out_evenly() {
    let mut canvas = Canvas::new("T");
    let made = canvas
        .apply(
            &[
                sticky("a", 0, 0),
                sticky("b", 150, 50),
                sticky("c", 1000, 300),
            ],
            NOW,
        )
        .unwrap();
    canvas
        .apply(
            &[C::Align {
                ids: names(&["a", "b", "c"]),
                how: "left".into(),
            }],
            NOW,
        )
        .unwrap();
    for id in &made {
        assert_eq!(rect(node(&canvas, id)).0, 0);
    }
    let mut spaced = Canvas::new("T");
    let made = spaced
        .apply(
            &[
                sticky("a", 0, 0),
                sticky("b", 150, 50),
                sticky("c", 1000, 300),
            ],
            NOW,
        )
        .unwrap();
    spaced
        .apply(
            &[C::Distribute {
                ids: made.clone(),
                axis: "horizontal".into(),
            }],
            NOW,
        )
        .unwrap();
    // Widths 260 each: the ends stay and both gaps are 240.
    let xs: Vec<i64> = made.iter().map(|id| rect(node(&spaced, id)).0).collect();
    assert_eq!(xs, [0, 500, 1000]);
    let why = invalid(spaced.apply(
        &[C::Distribute {
            ids: made[..2].to_vec(),
            axis: "horizontal".into(),
        }],
        NOW,
    ));
    assert!(why.contains("three or more"), "{why}");
}

#[test]
fn a_section_that_moves_takes_its_nodes_along() {
    let mut canvas = Canvas::new("T");
    let made = canvas
        .apply(
            &[
                sticky("Outside", 0, 0),
                C::Section {
                    label: "Group".into(),
                    x: 500,
                    y: 0,
                    width: 400,
                    height: 300,
                },
                sticky("Inside", 550, 100),
            ],
            NOW,
        )
        .unwrap();
    canvas
        .apply(
            &[C::Arrange {
                ids: vec![made[0].clone(), made[1].clone()],
                mode: "grid".into(),
                columns: None,
                gap: None,
                direction: None,
            }],
            NOW,
        )
        .unwrap();
    // The section moved 500 to 300, two nodes wide, so the sticky moved 200 left.
    assert_eq!(rect(node(&canvas, &made[1])).0, 300);
    assert_eq!(rect(node(&canvas, &made[2])), (350, 100, 260, 120));
}

#[test]
fn fit_sets_the_height_the_words_need() {
    let mut canvas = Canvas::new("T");
    let long = "word ".repeat(80);
    let made = canvas
        .apply(
            &[
                sticky("Hi", 0, 0),
                sticky(&long, 400, 0),
                C::Fit { ids: vec![] },
            ],
            NOW,
        )
        .unwrap();
    assert_eq!(rect(node(&canvas, &made[0])).3, 60);
    let tall = rect(node(&canvas, &made[1])).3;
    assert!(tall > 120, "{tall}");
    assert_eq!(rect(node(&canvas, &made[1])).2, 260);
}

#[test]
fn a_lock_keeps_an_agent_off_a_node_and_out_of_layouts() {
    let mut canvas = Canvas::new("T");
    let made = canvas
        .apply(
            &[
                sticky("Keep", 700, 700),
                sticky("Free", 0, 0),
                C::Lock {
                    ids: names(&["Keep"]),
                    locked: true,
                },
            ],
            NOW,
        )
        .unwrap();
    let place = C::Place {
        id: made[0].clone(),
        x: 1,
        y: 1,
        width: None,
        height: None,
    };
    let none = |_: &str| -> Option<String> { None };
    let why = invalid(canvas.apply_with(std::slice::from_ref(&place), NOW, &none, true));
    assert!(why.contains("locked"), "{why}");
    assert_eq!(rect(node(&canvas, &made[0])).0, 700);
    // A layout of everything skips the lock.
    canvas
        .apply_with(&[arrange("grid")], NOW, &none, true)
        .unwrap();
    assert_eq!(rect(node(&canvas, &made[0])).0, 700);
    canvas
        .apply_with(
            &[C::Lock {
                ids: made[..1].to_vec(),
                locked: false,
            }],
            NOW,
            &none,
            true,
        )
        .unwrap();
    canvas.apply_with(&[place], NOW, &none, true).unwrap();
    assert_eq!(rect(node(&canvas, &made[0])).0, 1);
}

/// A board with a locked sticky and a free one inside a section, and a sticky far to the right of it; returns the board and the
/// ids (locked, free, section, outside).
fn section_with_a_locked_node() -> (Canvas, String, String, String, String) {
    let mut canvas = Canvas::new("T");
    let made = canvas
        .apply(
            &[
                sticky("Keep", 100, 100),
                sticky("Free", 500, 100),
                C::Wrap {
                    ids: names(&["Keep", "Free"]),
                    label: "Both".into(),
                },
                sticky("Outside", 3_000, 100),
                C::Lock {
                    ids: names(&["Keep"]),
                    locked: true,
                },
            ],
            NOW,
        )
        .unwrap();
    (
        canvas,
        made[0].clone(),
        made[1].clone(),
        made[2].clone(),
        made[3].clone(),
    )
}

/// Lines the section up with `outside` on their right edges: the section moves, and what is in it goes with it.
fn align_right(section: &str, outside: &str) -> C {
    C::Align {
        ids: vec![section.to_owned(), outside.to_owned()],
        how: "right".into(),
    }
}

#[test]
fn an_agent_cannot_move_a_locked_node_by_laying_out_the_section_around_it() {
    let (mut canvas, keep, _free, section, outside) = section_with_a_locked_node();
    let none = |_: &str| -> Option<String> { None };
    let before = rect(node(&canvas, &keep));
    for how in [
        align_right(&section, &outside),
        C::Arrange {
            ids: vec![section.clone(), outside.clone()],
            mode: "columns".into(),
            columns: Some(1),
            gap: None,
            direction: None,
        },
    ] {
        let why = invalid(canvas.apply_with(std::slice::from_ref(&how), NOW, &none, true));
        assert!(
            why.contains("locked node") && why.contains("section"),
            "{why}"
        );
    }
    assert_eq!(rect(node(&canvas, &keep)), before, "nothing moved");
    // The board's owner is not held to its own lock: the section takes the locked node along.
    canvas
        .apply(&[align_right(&section, &outside)], NOW)
        .unwrap();
    assert_ne!(rect(node(&canvas, &keep)), before);
}

#[test]
fn a_section_with_nothing_locked_in_it_still_moves_for_an_agent() {
    let (mut canvas, keep, free, section, outside) = section_with_a_locked_node();
    let none = |_: &str| -> Option<String> { None };
    canvas
        .apply_with(
            &[C::Lock {
                ids: vec![keep],
                locked: false,
            }],
            NOW,
            &none,
            true,
        )
        .unwrap();
    let was = rect(node(&canvas, &free));
    canvas
        .apply_with(&[align_right(&section, &outside)], NOW, &none, true)
        .unwrap();
    assert_ne!(
        rect(node(&canvas, &free)),
        was,
        "what is in the section went with it"
    );
}

#[test]
fn moving_a_section_never_puts_a_node_inside_it_beyond_the_edge_of_the_board() {
    // A board as wide as boards go: lining the section up with a node at its right end moves it by a whole board's width,
    // which would take the node inside it past the edge.
    let text = r#"{"nodes":[
{"id":"g1","type":"group","label":"Wide","x":0,"y":0,"width":1099511627776,"height":1000},
{"id":"n1","type":"text","text":"In","x":100,"y":10,"width":200,"height":50},
{"id":"z","type":"text","text":"Far","x":1099511627776,"y":0,"width":1099511627776,"height":50}],
"edges":[]}"#;
    let mut canvas = Canvas::parse(text).unwrap();
    let before = canvas.clone();
    let why = invalid(canvas.apply(&[align_right("g1", "z")], NOW));
    assert!(why.contains("Too far"), "{why}");
    assert_eq!(canvas, before, "a refused change changes nothing");
}

#[test]
fn an_obsidian_canvas_keeps_every_field_through_a_layout() {
    let text = r##"{"nodes":[
{"id":"n1","type":"text","text":"Hi","x":0,"y":0,"width":200,"height":60,"color":"#ff0000","extra":1},
{"id":"n2","type":"file","file":"Notes/a.md","subpath":"#Head","x":300,"y":0,"width":200,"height":60},
{"id":"g1","type":"group","label":"G","background":"img.png","backgroundStyle":"cover","x":-50,"y":-50,"width":900,"height":500}],
"edges":[{"id":"e1","fromNode":"n1","fromSide":"right","fromEnd":"arrow","toNode":"n2","toSide":"left","label":"to"}],
"metadata":{"a":1}}"##;
    let mut canvas = Canvas::parse(text).unwrap();
    canvas
        .apply(
            &[C::Arrange {
                ids: names(&["n1", "n2"]),
                mode: "columns".into(),
                columns: Some(1),
                gap: None,
                direction: None,
            }],
            NOW,
        )
        .unwrap();
    let back = Canvas::parse(&canvas.to_text()).unwrap();
    assert_eq!(rect(node(&back, "n2")).1, 100);
    assert_eq!(node(&back, "n1")["extra"], 1);
    assert_eq!(node(&back, "n2")["subpath"], "#Head");
    assert_eq!(node(&back, "g1")["backgroundStyle"], "cover");
    assert_eq!(back.edges()[0]["fromEnd"], "arrow");
    assert_eq!(back.to_value()["metadata"]["a"], 1);
}

#[test]
fn bad_modes_and_numbers_are_refused() {
    let mut canvas = Canvas::new("T");
    canvas
        .apply(&[sticky("a", 0, 0), sticky("b", 0, 0)], NOW)
        .unwrap();
    for change in [
        arrange("spiral"),
        C::Arrange {
            ids: vec![],
            mode: "grid".into(),
            columns: Some(0),
            gap: None,
            direction: None,
        },
        C::Arrange {
            ids: vec![],
            mode: "tree".into(),
            columns: None,
            gap: None,
            direction: Some("up".into()),
        },
        C::Align {
            ids: names(&["a", "b"]),
            how: "diagonal".into(),
        },
        C::Size {
            id: "a".into(),
            width: 0,
            height: 10,
        },
    ] {
        assert!(canvas.apply(&[change], NOW).is_err());
    }
}
