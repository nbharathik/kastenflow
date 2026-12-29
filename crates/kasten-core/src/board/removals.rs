//! How many nodes and arrows a batch of board changes takes off, for the
//! guardrail on agents (`max_board_nodes_removed`), and what they were, for
//! undo.

use std::collections::HashSet;

use serde::Serialize;
use serde_json::Value;

use super::{BoardChange, Canvas, field};

/// The nodes and arrows `changes` take off the board, each counted once
/// however many times it is named. Ids that are not on the board are counted
/// too: the batch asks for them, and counting only what is there would make
/// the limit depend on the board's state at the moment. Arrows count like
/// nodes, so a board cannot be stripped of its connections in small calls
/// that each pass.
pub fn removed_by(changes: &[BoardChange]) -> usize {
    changes
        .iter()
        .filter_map(|change| match change {
            BoardChange::Remove { ids } | BoardChange::Unlink { ids } => Some(ids),
            _ => None,
        })
        .flatten()
        .collect::<HashSet<_>>()
        .len()
}

/// The nodes and arrows that a batch took off a board, as the file had them:
/// with the fields of other apps, which this one does not know, so putting
/// them back (`BoardChange::Restore`) brings those back too.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Taken {
    pub nodes: Vec<Value>,
    pub edges: Vec<Value>,
}

impl Taken {
    /// What `before` has and `after` does not.
    pub fn between(before: &Canvas, after: &Canvas) -> Taken {
        let gone = |was: &[Value], is: &[Value]| -> Vec<Value> {
            let left: HashSet<&str> = is.iter().filter_map(|item| field(item, "id")).collect();
            was.iter()
                .filter(|item| field(item, "id").is_some_and(|id| !left.contains(id)))
                .cloned()
                .collect()
        };
        Taken {
            nodes: gone(before.nodes(), after.nodes()),
            edges: gone(before.edges(), after.edges()),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.nodes.is_empty() && self.edges.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::time::Instant;

    #[test]
    fn what_was_taken_off_comes_back_with_the_fields_of_other_apps() {
        let text = r##"{"nodes": [{"id": "a", "type": "file", "file": "a.md", "subpath": "#Part", "x": 0, "y": 0, "width": 1, "height": 1}, {"id": "b", "type": "text", "text": "B", "x": 9, "y": 0, "width": 1, "height": 1}], "edges": [{"id": "e", "fromNode": "a", "toNode": "b", "style": {"width": 3}}]}"##;
        let before = Canvas::parse(text).unwrap();
        let now = Instant { millis: 0 };
        let mut board = before.clone();
        board
            .apply(
                &[BoardChange::Remove {
                    ids: vec!["a".into()],
                }],
                now,
            )
            .unwrap();
        let taken = Taken::between(&before, &board);
        assert_eq!(taken.nodes, before.nodes()[..1]);
        assert_eq!(taken.edges, before.edges(), "the arrows of a node go too");
        board
            .apply(
                &[BoardChange::Restore {
                    nodes: taken.nodes,
                    edges: taken.edges,
                    order: vec![],
                }],
                now,
            )
            .unwrap();
        assert!(Taken::between(&before, &board).is_empty());
        assert_eq!(board.node("a"), before.node("a"));
        assert_eq!(board.edges(), before.edges());
    }

    #[test]
    fn counts_each_id_once_across_the_batch() {
        let remove = |ids: &[&str]| BoardChange::Remove {
            ids: ids.iter().map(|s| (*s).to_owned()).collect(),
        };
        let changes = [
            remove(&["a", "b"]),
            BoardChange::Sticky {
                text: "x".into(),
                x: 0,
                y: 0,
            },
            remove(&["b", "c"]),
        ];
        assert_eq!(removed_by(&changes), 3);
        assert_eq!(removed_by(&changes[1..2]), 0);
        assert_eq!(removed_by(&[]), 0);
    }

    #[test]
    fn arrows_taken_off_count_with_the_nodes() {
        let changes = [
            BoardChange::Remove {
                ids: vec!["a".into()],
            },
            BoardChange::Unlink {
                ids: vec!["e1".into(), "e2".into(), "e1".into()],
            },
        ];
        assert_eq!(removed_by(&changes), 3);
        assert_eq!(removed_by(&changes[1..]), 2);
    }
}
