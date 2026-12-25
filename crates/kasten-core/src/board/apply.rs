//! Applying a batch of changes to a board, all or none. Nodes may be named
//! as well as numbered: an id that is on no node stands for the one node a
//! card's title, a section's label, a sticky's words or a link's address
//! says, so one batch can make a sticky and then connect or lay it out by
//! its words. A batch an agent sends also keeps off locked nodes (locks.rs).

use std::borrow::Cow;

use super::locks::Stop;
use super::{BoardChange, BoardView, Canvas, field};
use crate::error::Result;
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
    /// changes or unlocks a locked node.
    pub fn apply_with(
        &mut self,
        changes: &[BoardChange],
        now: Instant,
        title_of: &dyn Fn(&str) -> Option<String>,
        by_agent: bool,
    ) -> Result<Vec<String>> {
        let (next, made) = self.after(changes, now, title_of, by_agent)?;
        *self = next;
        Ok(made)
    }

    /// The board as `changes` leave it, and the ids of what they made.
    pub(super) fn after(
        &self,
        changes: &[BoardChange],
        now: Instant,
        title_of: &dyn Fn(&str) -> Option<String>,
        by_agent: bool,
    ) -> std::result::Result<(Canvas, Vec<String>), Stop> {
        let mut next = self.clone();
        let mut made = Vec::new();
        for change in changes {
            let change = next.named(change, title_of)?;
            if by_agent {
                next.refuse_locked(&change)?;
            }
            if let Some(id) = next.change(&change, now)? {
                made.push(id);
            }
        }
        if by_agent {
            self.refuse_unkept(&next)?;
        }
        Ok((next, made))
    }

    pub(super) fn has_edge(&self, id: &str) -> bool {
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
            C::Stack { ids, to } => C::Stack {
                ids: many(ids)?,
                to: to.clone(),
            },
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
}
