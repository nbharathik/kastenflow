//! What a locked node is kept from: an agent does not change it, take it off
//! the board or unlock it. A lock is the person's, against an agent's slips
//! and an agent's good reasons alike; the board's owner does all of it, so only
//! what an agent sends is checked.

use serde_json::{Map, Value};

use super::arrange::held;
use super::geometry::Rect;
use super::{BoardChange, Canvas, EXTRAS, field};
use crate::error::{Error, Result};
use crate::time::Instant;

/// Why a batch of changes is not made: a lock, which holds whatever else is so,
/// or anything else that is wrong with it.
pub(super) enum Stop {
    Locked(String),
    Wrong(Error),
}

impl From<Error> for Stop {
    fn from(err: Error) -> Stop {
        Stop::Wrong(err)
    }
}

impl From<Stop> for Error {
    fn from(stop: Stop) -> Error {
        match stop {
            Stop::Locked(why) => Error::Invalid(why),
            Stop::Wrong(err) => err,
        }
    }
}

fn locked(id: &str) -> Stop {
    Stop::Locked(format!(
        "Node {id} is locked, so it stays as it is and locked for agents. Only the person unlocks it, with “Unlock from assistants” in its menu on the board: ask them if it has to change"
    ))
}

impl Canvas {
    /// The ids of every locked node.
    pub(crate) fn locked_nodes(&self) -> Vec<String> {
        self.nodes()
            .iter()
            .filter_map(|node| field(node, "id"))
            .filter(|id| self.is_locked(id))
            .map(str::to_owned)
            .collect()
    }

    /// Whether a locked card shows the file at `path`.
    pub(crate) fn locked_card_of(&self, path: &str) -> bool {
        self.nodes().iter().any(|node| {
            field(node, "file") == Some(path)
                && field(node, "id").is_some_and(|id| self.is_locked(id))
        })
    }

    /// The file the card `id` shows, if it is one.
    pub(crate) fn file_on(&self, id: &str) -> Option<&str> {
        field(self.node(id)?, "file")
    }

    /// Refuses `changes` when an agent sends them and one is on a locked node.
    /// What else may be wrong with them is found when they are made.
    pub(crate) fn refuse_on_locked(
        &self,
        changes: &[BoardChange],
        now: Instant,
        title_of: &dyn Fn(&str) -> Option<String>,
    ) -> Result<()> {
        match self.after(changes, now, title_of, true) {
            Err(Stop::Locked(why)) => Err(Error::Invalid(why)),
            _ => Ok(()),
        }
    }

    /// Refuses a change that would alter or unlock a locked node.
    pub(super) fn refuse_locked(&self, change: &BoardChange) -> std::result::Result<(), Stop> {
        use BoardChange as C;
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
            | C::Stack { ids, .. }
            | C::Lock { ids, locked: false }
            | C::Align { ids, .. }
            | C::Distribute { ids, .. }
            | C::Arrange { ids, .. } => ids.iter().map(String::as_str).collect(),
            _ => return Ok(()),
        };
        if let Some(id) = named.iter().find(|id| self.is_locked(id)) {
            return Err(locked(id));
        }
        // A section that a layout moves takes the nodes inside it along: a locked one is moved just the same by moving what holds
        // it. (A section placed by `place` goes alone; the nodes in it stay.)
        if matches!(
            change,
            C::Align { .. } | C::Distribute { .. } | C::Arrange { .. }
        ) {
            for id in &named {
                if let Some(inner) = self.locked_inside(id) {
                    return Err(Stop::Locked(format!(
                        "Section {id} holds the locked node {inner}, and moving the section would move it. Move the other nodes one by one, or ask the person to unlock {inner}"
                    )));
                }
            }
        }
        Ok(())
    }

    /// Refuses `next` when a node locked here is not the same there, by
    /// whatever change that was.
    pub(super) fn refuse_unkept(&self, next: &Canvas) -> std::result::Result<(), Stop> {
        match self
            .locked_nodes()
            .iter()
            .find(|id| self.kept_of(id) != next.kept_of(id))
        {
            Some(id) => Err(locked(id)),
            None => Ok(()),
        }
    }

    /// Everything the board holds of the node `id` that its lock keeps: the
    /// node, and what `x-kasten` says under its id. None when it is not on the
    /// board. The file a card shows is left out: the card follows its note when
    /// that is renamed or moved.
    pub(crate) fn kept_of(&self, id: &str) -> Option<Value> {
        let mut node = self.node(id)?.clone();
        if let Some(node) = node.as_object_mut() {
            node.shift_remove("file");
        }
        let mut said = Map::new();
        let extras = self.doc.get(EXTRAS).and_then(Value::as_object);
        for (key, value) in extras.into_iter().flatten() {
            let of_node = match value {
                Value::Object(by_id) => by_id.get(id).cloned(),
                Value::Array(ids) => ids
                    .iter()
                    .any(|v| v.as_str() == Some(id))
                    .then_some(Value::Bool(true)),
                _ => None,
            };
            if let Some(of_node) = of_node {
                said.insert(key.clone(), of_node);
            }
        }
        Some(Value::Array(vec![node, Value::Object(said)]))
    }

    /// The first locked node that lies inside the section `id` (none when `id` is no section, or nothing in it is locked).
    fn locked_inside(&self, id: &str) -> Option<String> {
        let section = self
            .node(id)
            .filter(|n| field(n, "type") == Some("group"))?;
        let outer = Rect::of(section)?;
        self.nodes().iter().find_map(|node| {
            let inner = field(node, "id")?;
            (inner != id && self.is_locked(inner) && held(outer, Rect::of(node)?))
                .then(|| inner.to_owned())
        })
    }
}
