//! What lies on top of what. A board's list of nodes is its stacking, lowest
//! first; sections come before what lies in them, so they stay behind it.

use std::collections::{HashMap, HashSet};

use serde_json::Value;

use super::edit::no_node;
use super::{Canvas, field};
use crate::error::{Error, Result};

const NODES: &str = "nodes";

fn is_section(node: &Value) -> bool {
    field(node, "type") == Some("group")
}

impl Canvas {
    /// Moves nodes, keeping their own order, to the `front` or the `back` of
    /// the others of their sort: a section stays behind the cards. `order`
    /// gives the named nodes the places they have now, in the order named,
    /// which is how either is undone.
    pub(super) fn stack(&mut self, ids: &[String], to: &str) -> Result<()> {
        if let Some(id) = ids.iter().find(|id| self.node(id).is_none()) {
            return Err(no_node(id));
        }
        match to {
            "front" | "back" => {
                self.stack_end(&ids.iter().map(String::as_str).collect(), to == "front");
            }
            "order" => self.stack_as(ids),
            _ => {
                return Err(Error::Invalid(format!(
                    "Nodes go to the front or the back, not “{to}”"
                )));
            }
        }
        Ok(())
    }

    fn stack_end(&mut self, named: &HashSet<&str>, front: bool) {
        let list = self.list_mut(NODES);
        let (moving, mut rest): (Vec<Value>, Vec<Value>) = std::mem::take(list)
            .into_iter()
            .partition(|node| field(node, "id").is_some_and(|id| named.contains(id)));
        let (sections, others): (Vec<Value>, Vec<Value>) = moving.into_iter().partition(is_section);
        let at = if front {
            rest.len()
        } else {
            rest.iter()
                .position(|node| !is_section(node))
                .unwrap_or(rest.len())
        };
        rest.splice(at..at, others);
        let at = if front {
            rest.iter().rposition(is_section).map_or(0, |last| last + 1)
        } else {
            0
        };
        rest.splice(at..at, sections);
        *list = rest;
    }

    fn stack_as(&mut self, ids: &[String]) {
        let mut seen = HashSet::new();
        let wanted: Vec<&String> = ids.iter().filter(|id| seen.insert(id.as_str())).collect();
        let list = self.list_mut(NODES);
        let mut named: HashMap<String, Value> = HashMap::new();
        let mut places = Vec::new();
        for (at, node) in list.iter_mut().enumerate() {
            if let Some(id) = field(node, "id")
                && seen.contains(id)
                && !named.contains_key(id)
            {
                named.insert(id.to_owned(), node.take());
                places.push(at);
            }
        }
        for (at, id) in places.into_iter().zip(wanted) {
            if let Some(node) = named.remove(id) {
                list[at] = node;
            }
        }
    }

    /// Puts `node` back where `order`, the board's list when it was taken off,
    /// had it: right after the nearest node before it that is still there.
    /// False when `order` does not name it.
    pub(super) fn put_in_order(&mut self, node: &Value, order: &[String]) -> bool {
        let Some(was) = field(node, "id").and_then(|id| order.iter().position(|o| o == id)) else {
            return false;
        };
        let list = self.list_mut(NODES);
        let now: HashMap<&str, usize> = list
            .iter()
            .enumerate()
            .filter_map(|(at, node)| Some((field(node, "id")?, at)))
            .collect();
        let at = order[..was]
            .iter()
            .rev()
            .find_map(|id| now.get(id.as_str()))
            .map_or(0, |at| at + 1);
        list.insert(at, node.clone());
        true
    }
}
