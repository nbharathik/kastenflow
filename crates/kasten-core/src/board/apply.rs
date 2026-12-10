//! Applying a batch of changes to a board, all or none. Nodes may be named
//! as well as numbered: an id that is on no node stands for the one node a
//! card's title, a section's label, a sticky's words or a link's address
//! says, so one batch can make a sticky and then connect or lay it out by
//! its words. A batch an agent sends also keeps off locked nodes.

use std::borrow::Cow;

use super::arrange::held;
use super::geometry::Rect;
use super::{BoardChange, BoardView, Canvas, field};
use crate::error::{Error, Result};
use crate::time::Instant;

impl Canvas {
    /// Applies `changes` in order, all of them or, when one is refused,
    /// none. Returns the id of what each change that makes something made
    /// or reused, in order.
    pub fn apply(&mut self, changes: &[BoardChange], now: Instant) -> Result<Vec<String>> {
        self.apply_with(changes, now, &|_| None, false)
    }

    /// `apply`, naming cards by the titles `title_of` gives (None for a file
    /// that is not in the vault), and, with `by_agent`, refusing a batch that
    /// changes a locked node.
    pub fn apply_with(
        &mut self,
        changes: &[BoardChange],
        now: Instant,
        title_of: &dyn Fn(&str) -> Option<String>,
        by_agent: bool,
    ) -> Result<Vec<String>> {
        let mut next = self.clone();
        let mut made = Vec::new();
        // What was locked when the batch began stays locked for all of it: a
        // `lock` step that unlocks a node takes effect for the next batch, so
        // one batch cannot unlock a node and change it in the same breath.
        let started: Vec<String> = if by_agent {
            next.locked_ids()
        } else {
            Vec::new()
        };
        for change in changes {
            let change = next.named(change, title_of)?;
            if by_agent {
                next.refuse_locked(&change, &started)?;
            }
            if let Some(id) = next.change(&change, now)? {
                made.push(id);
            }
        }
        *self = next;
        Ok(made)
    }

    fn has_edge(&self, id: &str) -> bool {
        self.edges()
            .iter()
            .any(|edge| field(edge, "id") == Some(id))
    }

    /// `change` with every node it names turned into an id. What is on no
    /// node and is no name stays as written, so the change reports it.
    fn named<'a>(
        &self,
        change: &'a BoardChange,
        title_of: &dyn Fn(&str) -> Option<String>,
    ) -> Result<Cow<'a, BoardChange>> {
        use BoardChange as C;
        let mut view: Option<BoardView> = None;
        let mut one = |id: &str| -> Result<String> {
            if id.trim().is_empty() || self.node(id).is_some() || self.has_edge(id) {
                return Ok(id.to_owned());
            }
            let view = view.get_or_insert_with(|| BoardView::with_titles("", self, title_of));
            Ok(view.find(id)?.unwrap_or_else(|| id.to_owned()))
        };
        let mut many =
            |ids: &[String]| -> Result<Vec<String>> { ids.iter().map(|id| one(id)).collect() };
        Ok(Cow::Owned(match change {
            C::Place {
                id,
                x,
                y,
                width,
                height,
            } => C::Place {
                id: many(std::slice::from_ref(id))?.remove(0),
                x: *x,
                y: *y,
                width: *width,
                height: *height,
            },
            C::Text { id, text } => C::Text {
                id: many(std::slice::from_ref(id))?.remove(0),
                text: text.clone(),
            },
            C::CardSize { id, size } => C::CardSize {
                id: many(std::slice::from_ref(id))?.remove(0),
                size: size.clone(),
            },
            C::Collapse { id, collapsed } => C::Collapse {
                id: many(std::slice::from_ref(id))?.remove(0),
                collapsed: *collapsed,
            },
            C::Reshape { id, shape } => C::Reshape {
                id: many(std::slice::from_ref(id))?.remove(0),
                shape: shape.clone(),
            },
            C::Size { id, width, height } => C::Size {
                id: many(std::slice::from_ref(id))?.remove(0),
                width: *width,
                height: *height,
            },
            C::Remove { ids } => C::Remove { ids: many(ids)? },
            C::Wrap { ids, label } => C::Wrap {
                ids: many(ids)?,
                label: label.clone(),
            },
            C::Color { ids, color } => C::Color {
                ids: many(ids)?,
                color: color.clone(),
            },
            C::Fit { ids } => C::Fit { ids: many(ids)? },
            C::Lock { ids, locked } => C::Lock {
                ids: many(ids)?,
                locked: *locked,
            },
            C::Align { ids, how } => C::Align {
                ids: many(ids)?,
                how: how.clone(),
            },
            C::Distribute { ids, axis } => C::Distribute {
                ids: many(ids)?,
                axis: axis.clone(),
            },
            C::Arrange {
                ids,
                mode,
                columns,
                gap,
                direction,
            } => C::Arrange {
                ids: many(ids)?,
                mode: mode.clone(),
                columns: *columns,
                gap: *gap,
                direction: direction.clone(),
            },
            C::Connect {
                from,
                to,
                label,
                from_side,
                to_side,
            } => C::Connect {
                from: many(std::slice::from_ref(from))?.remove(0),
                to: many(std::slice::from_ref(to))?.remove(0),
                label: label.clone(),
                from_side: from_side.clone(),
                to_side: to_side.clone(),
            },
            _ => return Ok(Cow::Borrowed(change)),
        }))
    }

    /// Refuses a change that would alter a locked node. A lock is a guard
    /// against an agent's slips, not against the board's owner, so only a
    /// batch an agent sends is checked.
    fn refuse_locked(&self, change: &BoardChange, started: &[String]) -> Result<()> {
        use BoardChange as C;
        let locked = |id: &str| self.is_locked(id) || started.iter().any(|s| s == id);
        let named: Vec<&str> = match change {
            C::Place { id, .. }
            | C::Text { id, .. }
            | C::CardSize { id, .. }
            | C::Collapse { id, .. }
            | C::Reshape { id, .. }
            | C::Size { id, .. } => vec![id.as_str()],
            C::Remove { ids }
            | C::Color { ids, .. }
            | C::Fit { ids }
            | C::Align { ids, .. }
            | C::Distribute { ids, .. }
            | C::Arrange { ids, .. } => ids.iter().map(String::as_str).collect(),
            _ => return Ok(()),
        };
        if let Some(id) = named.iter().find(|id| locked(id)) {
            return Err(Error::Invalid(format!(
                "Node {id} is locked, so it is left as it is. Unlock it with the lock step only if the person asked you to change it, and change it in a later call: a lock step that unlocks takes effect after the call it is in"
            )));
        }
        // A section that a layout moves takes the nodes inside it along: a locked one is moved just the same by moving what holds
        // it. (A section placed by `place` goes alone; the nodes in it stay.)
        if matches!(
            change,
            C::Align { .. } | C::Distribute { .. } | C::Arrange { .. }
        ) {
            for id in &named {
                if let Some(inner) = self.locked_inside(id, &locked) {
                    return Err(Error::Invalid(format!(
                        "Section {id} holds the locked node {inner}, and moving the section would move it. Move the other nodes one by one, or unlock {inner} with the lock step only if the person asked you to change it"
                    )));
                }
            }
        }
        Ok(())
    }

    /// The first locked node that lies inside the section `id` (none when `id` is no section, or nothing in it is locked).
    fn locked_inside(&self, id: &str, locked: &dyn Fn(&str) -> bool) -> Option<String> {
        let section = self
            .node(id)
            .filter(|n| field(n, "type") == Some("group"))?;
        let outer = Rect::of(section)?;
        self.nodes().iter().find_map(|node| {
            let inner = field(node, "id")?;
            (inner != id && locked(inner) && held(outer, Rect::of(node)?)).then(|| inner.to_owned())
        })
    }

    /// The ids of every locked node.
    fn locked_ids(&self) -> Vec<String> {
        self.nodes()
            .iter()
            .filter_map(|node| field(node, "id"))
            .filter(|id| self.is_locked(id))
            .map(str::to_owned)
            .collect()
    }
}
