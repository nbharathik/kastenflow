//! What lies on top of what: taken off and put back, to the front and the back.

use super::super::BoardChange;
use super::*;

const BOARD: &str = r#"{"nodes": [
  {"id": "g", "type": "group", "x": 0, "y": 0, "width": 900, "height": 900},
  {"id": "a", "type": "text", "text": "A", "x": 0, "y": 0, "width": 400, "height": 400, "theirs": 1},
  {"id": "b", "type": "text", "text": "B", "x": 9, "y": 9, "width": 90, "height": 90},
  {"id": "c", "type": "text", "text": "C", "x": 20, "y": 20, "width": 90, "height": 90}
], "edges": []}"#;

fn stack(ids: &[&str], to: &str) -> BoardChange {
    BoardChange::Stack {
        ids: ids.iter().map(|id| (*id).to_owned()).collect(),
        to: to.to_owned(),
    }
}

#[test]
fn what_lay_under_comes_back_under() {
    let mut canvas = Canvas::parse(BOARD).unwrap();
    let before = canvas.clone();
    let order = canvas.node_ids();
    let off = |id: &str| BoardChange::Remove {
        ids: vec![id.into()],
    };
    canvas.apply(&[off("a"), off("g")], NOW).unwrap();
    let nodes = before.nodes()[..2].to_vec();
    let mut back = canvas.clone();
    back.apply(
        &[BoardChange::Restore {
            nodes: nodes.clone(),
            edges: vec![],
            order: order.clone(),
        }],
        NOW,
    )
    .unwrap();
    assert_eq!(back, before);

    // With a neighbour gone and another node come, it goes after the nearest left.
    canvas.apply(&[off("b")], NOW).unwrap();
    canvas.add_text("New", Some((0, 0)), NOW);
    canvas
        .apply(
            &[BoardChange::Restore {
                nodes,
                edges: vec![],
                order,
            }],
            NOW,
        )
        .unwrap();
    assert_eq!(canvas.node_ids()[..3], ["g", "a", "c"]);
}

#[test]
fn to_the_front_to_the_back_and_as_it_was() {
    let mut canvas = Canvas::parse(BOARD).unwrap();
    let before = canvas.clone();
    canvas.apply(&[stack(&["a", "b"], "front")], NOW).unwrap();
    assert_eq!(canvas.node_ids(), ["g", "c", "a", "b"]);
    canvas.apply(&[stack(&["b"], "back")], NOW).unwrap();
    assert_eq!(
        canvas.node_ids(),
        ["g", "b", "c", "a"],
        "a section stays behind"
    );
    canvas.apply(&[stack(&["g"], "front")], NOW).unwrap();
    assert_eq!(canvas.node_ids()[0], "g");
    canvas
        .apply(&[stack(&["g", "a", "b", "c"], "order")], NOW)
        .unwrap();
    assert_eq!(canvas, before);
    assert!(invalid(canvas.apply(&[stack(&["a"], "up")], NOW)).contains("front"));
    assert!(invalid(canvas.apply(&[stack(&["z"], "front")], NOW)).contains("z"));
}
