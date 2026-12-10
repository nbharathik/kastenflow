//! Putting nodes in order, for an agent: line them up, space them evenly, lay
//! them out as a grid, columns or a tree along the arrows, fit stickies to
//! their words, size and lock nodes. A section that moves takes with it the
//! nodes inside it. Every step works on nodes already on the board; the
//! caller names them by id, and none named means the whole board.

use std::collections::HashSet;

use serde_json::Value;

use super::arrange_layouts::cells;
use super::checks::{position, size};
use super::edit::no_node;
use super::geometry::Rect;
use super::text_fit::{LEAST, needed_height};
use super::{BoardChange, Canvas, EXTRAS, field};
use crate::error::{Error, Result};

pub(super) const LOCKED: &str = "locked";
const MOST_GAP: i64 = 2_000;

/// Whether `inner` lies wholly within `outer`.
pub(super) fn held(outer: Rect, inner: Rect) -> bool {
    inner.x >= outer.x
        && inner.y >= outer.y
        && inner.right() <= outer.right()
        && inner.bottom() <= outer.bottom()
}

fn union_of(items: &[(String, Rect)]) -> Rect {
    items
        .iter()
        .map(|(_, rect)| *rect)
        .reduce(Rect::union)
        .unwrap_or_default()
}

impl Canvas {
    /// Whether the node `id` is locked.
    pub(super) fn is_locked(&self, id: &str) -> bool {
        self.doc
            .get(EXTRAS)
            .and_then(|extras| extras.get(LOCKED))
            .and_then(Value::as_array)
            .is_some_and(|ids| ids.iter().any(|v| v.as_str() == Some(id)))
    }

    fn set_locked(&mut self, id: &str, locked: bool) -> Result<()> {
        self.node(id).ok_or_else(|| no_node(id))?;
        let ids = self
            .extras_mut()?
            .entry(LOCKED)
            .or_insert_with(|| Value::Array(Vec::new()));
        let Value::Array(ids) = ids else {
            return Err(Error::Invalid(format!("`{EXTRAS}.{LOCKED}` is not a list")));
        };
        let there = ids.iter().any(|v| v.as_str() == Some(id));
        if locked && !there {
            ids.push(id.into());
        } else if !locked {
            ids.retain(|v| v.as_str() != Some(id));
        }
        Ok(())
    }

    /// One of the steps that arrange nodes (`BoardChange::Size`, `Fit`,
    /// `Align`, `Distribute`, `Arrange`, `Lock`).
    pub(super) fn arrange_change(&mut self, change: &BoardChange) -> Result<()> {
        match change {
            BoardChange::Size { id, width, height } => {
                let (width, height) = size(*width, *height)?;
                let node = self.node_mut(id).ok_or_else(|| no_node(id))?;
                node.insert("width".to_owned(), width.into());
                node.insert("height".to_owned(), height.into());
                Ok(())
            }
            BoardChange::Fit { ids } => self.fit(ids),
            BoardChange::Align { ids, how } => self.align(ids, how),
            BoardChange::Distribute { ids, axis } => self.distribute(ids, axis),
            BoardChange::Arrange {
                ids,
                mode,
                columns,
                gap,
                direction,
            } => self.arrange(ids, mode, *columns, *gap, direction.as_deref()),
            BoardChange::Lock { ids, locked } => {
                ids.iter().try_for_each(|id| self.set_locked(id, *locked))
            }
            _ => Ok(()),
        }
    }

    fn is_group(&self, id: &str) -> bool {
        self.node(id)
            .is_some_and(|node| field(node, "type") == Some("group"))
    }

    /// The nodes named, each once, with where they are. All must be there.
    fn picked(&self, ids: &[String]) -> Result<Vec<(String, Rect)>> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for id in ids.iter().filter(|id| seen.insert(id.as_str())) {
            let node = self.node(id).ok_or_else(|| no_node(id))?;
            out.push((id.clone(), Rect::of(node).unwrap_or_default()));
        }
        Ok(out)
    }

    /// Without names, every node a layout may move: all but sections, locked
    /// nodes and pen strokes. With names, those.
    fn to_arrange(&self, ids: &[String]) -> Result<Vec<(String, Rect)>> {
        if !ids.is_empty() {
            return self.picked(ids);
        }
        Ok(self
            .nodes()
            .iter()
            .filter(|node| field(node, "type") != Some("group"))
            .filter_map(|node| {
                let id = field(node, "id")?;
                let free = !self.is_locked(id) && self.drawing_of(id).is_none();
                free.then(|| (id.to_owned(), Rect::of(node).unwrap_or_default()))
            })
            .collect())
    }

    /// The nodes not inside another named section: those move with it.
    fn top_level(&self, items: Vec<(String, Rect)>) -> Vec<(String, Rect)> {
        let sections: Vec<(String, Rect)> = items
            .iter()
            .filter(|(id, _)| self.is_group(id))
            .cloned()
            .collect();
        items
            .into_iter()
            .filter(|(id, rect)| {
                !sections
                    .iter()
                    .any(|(group, outer)| group != id && held(*outer, *rect))
            })
            .collect()
    }

    /// Moves each node's corner to its x, y, and the nodes inside a moved
    /// section by as much as the section moved.
    fn move_to(&mut self, moves: &[(String, i64, i64)]) -> Result<()> {
        let named: HashSet<&str> = moves.iter().map(|(id, _, _)| id.as_str()).collect();
        let mut all: Vec<(String, i64, i64)> = Vec::new();
        for (id, x, y) in moves {
            position(*x, *y)?;
            let old = self
                .node(id)
                .and_then(Rect::of)
                .ok_or_else(|| no_node(id))?;
            // `position` kept x and y within the board and a node's own place is clamped when read: neither sum can overflow.
            let (dx, dy) = (x - old.x, y - old.y);
            if dx == 0 && dy == 0 {
                continue;
            }
            all.push((id.clone(), *x, *y));
            if !self.is_group(id) {
                continue;
            }
            for inner in self.nodes() {
                let (Some(inner_id), Some(rect)) = (field(inner, "id"), Rect::of(inner)) else {
                    continue;
                };
                if inner_id != id
                    && !named.contains(inner_id)
                    && !all.iter().any(|(done, _, _)| done == inner_id)
                    && held(old, rect)
                {
                    // Where it goes is checked as the section's own place is: never beyond the edge of the board.
                    let (nx, ny) = (rect.x.checked_add(dx), rect.y.checked_add(dy));
                    let (nx, ny) = nx.zip(ny).ok_or_else(|| {
                        Error::Invalid(format!("Too far out on the board for {inner_id}"))
                    })?;
                    position(nx, ny)?;
                    all.push((inner_id.to_owned(), nx, ny));
                }
            }
        }
        for (id, x, y) in all {
            let node = self.node_mut(&id).ok_or_else(|| no_node(&id))?;
            node.insert("x".to_owned(), x.into());
            node.insert("y".to_owned(), y.into());
        }
        Ok(())
    }

    fn align(&mut self, ids: &[String], how: &str) -> Result<()> {
        if !matches!(
            how,
            "left" | "centre" | "center" | "right" | "top" | "middle" | "bottom"
        ) {
            return Err(Error::Invalid(format!(
                "Align to left, centre, right, top, middle or bottom, not “{how}”"
            )));
        }
        let items = self.top_level(self.picked(ids)?);
        if items.len() < 2 {
            return Err(Error::Invalid(
                "Aligning needs two or more nodes".to_owned(),
            ));
        }
        let all = union_of(&items);
        let moves: Vec<(String, i64, i64)> = items
            .iter()
            .map(|(id, r)| {
                let (mut x, mut y) = (r.x, r.y);
                match how {
                    "left" => x = all.x,
                    "centre" | "center" => x = all.x + (all.width - r.width) / 2,
                    "right" => x = all.right() - r.width,
                    "top" => y = all.y,
                    "middle" => y = all.y + (all.height - r.height) / 2,
                    _ => y = all.bottom() - r.height,
                }
                (id.clone(), x, y)
            })
            .collect();
        self.move_to(&moves)
    }

    fn distribute(&mut self, ids: &[String], axis: &str) -> Result<()> {
        let horizontal = match axis {
            "horizontal" => true,
            "vertical" => false,
            _ => {
                return Err(Error::Invalid(format!(
                    "Distribute along horizontal or vertical, not “{axis}”"
                )));
            }
        };
        let mut items = self.top_level(self.picked(ids)?);
        if items.len() < 3 {
            return Err(Error::Invalid(
                "Spacing evenly needs three or more nodes".to_owned(),
            ));
        }
        let start = |r: &Rect| if horizontal { r.x } else { r.y };
        let length = |r: &Rect| if horizontal { r.width } else { r.height };
        items.sort_by_key(|(_, r)| 2 * start(r) + length(r));
        let (first, last) = (items[0].1, items[items.len() - 1].1);
        let used: i64 = items.iter().map(|(_, r)| length(r)).sum();
        let span = start(&last) + length(&last) - start(&first);
        let gap = (span - used) / (items.len() as i64 - 1);
        let mut at = start(&first);
        let mut moves = Vec::with_capacity(items.len());
        for (id, r) in &items {
            moves.push(if horizontal {
                (id.clone(), at, r.y)
            } else {
                (id.clone(), r.x, at)
            });
            at += length(r) + gap;
        }
        self.move_to(&moves)
    }

    fn arrange(
        &mut self,
        ids: &[String],
        mode: &str,
        columns: Option<i64>,
        gap: Option<i64>,
        direction: Option<&str>,
    ) -> Result<()> {
        let gap = gap.unwrap_or(40);
        if !(0..=MOST_GAP).contains(&gap) {
            return Err(Error::Invalid(format!(
                "The gap is 0 to {MOST_GAP} px, not {gap}"
            )));
        }
        let mut items = self.top_level(self.to_arrange(ids)?);
        // Reading order; nodes made together, all at one corner, keep theirs.
        items.sort_by_key(|(_, r)| (r.y, r.x));
        if items.is_empty() {
            return Ok(());
        }
        let origin = union_of(&items);
        let n = items.len();
        let moves = match mode {
            "grid" | "columns" => {
                let wide = match (mode, columns) {
                    (_, Some(c)) if !(1..=50).contains(&c) => {
                        return Err(Error::Invalid(format!("1 to 50 columns, not {c}")));
                    }
                    (_, Some(c)) => c as usize,
                    ("grid", None) => (n as f64).sqrt().ceil() as usize,
                    _ => 3,
                };
                cells(&items, (origin.x, origin.y), gap, wide, mode == "columns")
            }
            "tree" => {
                let right = match direction {
                    None | Some("down") => false,
                    Some("right") => true,
                    Some(other) => {
                        return Err(Error::Invalid(format!(
                            "A tree grows down or right, not “{other}”"
                        )));
                    }
                };
                self.tree(&items, (origin.x, origin.y), gap, right)
            }
            _ => {
                return Err(Error::Invalid(format!(
                    "Lay out as grid, columns or tree, not “{mode}”"
                )));
            }
        };
        self.move_to(&moves)
    }

    /// Sets stickies' and shapes' heights to what their words need.
    fn fit(&mut self, ids: &[String]) -> Result<()> {
        for (id, rect) in self.to_arrange(ids)? {
            let node = self.node(&id).ok_or_else(|| no_node(&id))?;
            if field(node, "type") != Some("text") || self.drawing_of(&id).is_some() {
                if ids.is_empty() {
                    continue;
                }
                return Err(Error::Invalid(format!(
                    "Node {id} is not a sticky or a shape, so it has no words to fit"
                )));
            }
            let text = field(node, "text").unwrap_or_default();
            let height = needed_height(text, rect.width, self.shape_of(&id)).max(LEAST);
            let node = self.node_mut(&id).ok_or_else(|| no_node(&id))?;
            node.insert("height".to_owned(), height.into());
        }
        Ok(())
    }
}
