//! One more item in a ready-made part, or one fewer.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::geometry::{rect_of, reroute, set_rect, union};
use super::util::{assign_ids, collect_ids, each_mut, element_mut, ids_on, slide_mut};
use super::{Cx, Op, Scope, op_types};
use crate::error::{Error, Result};
use crate::model::{Deck, Element};
use crate::parts::grow::{self, Site};
use crate::resolve::Rect;

op_types! {
    #[derive(Copy)]
    pub enum PartChange {
        Add,
        Remove,
    }

    /// Gives a ready-made part one more item, or takes one away.
    pub struct GrowPart {
        pub slide: String,
        /// The part: its group, or a card grid.
        pub id: String,
        pub change: PartChange,
        /// The place of the item, from 0; the last when absent.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub at: Option<u32>,
    }

    pub struct GrownPart {
        /// The place of the item that was added or taken away, from 0.
        pub item: u32,
        /// The element that holds the new item's name; absent when one was taken away.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub title: Option<String>,
        /// The elements that were made.
        pub ids: Vec<String>,
    }
}

impl Op for GrowPart {
    type Output = GrownPart;
    const NAME: &'static str = "grow_part";
    const ABOUT: &'static str = "Give an agenda, a timeline, steps, a comparison (up to three), a team or a card grid one more item (`change`: `add`), or take one away (`remove`). `at` is the item's place from 0; the end when left out. The other items share the part's room again and keep their words and their look; the new one looks like the one beside it and has words to write over. Refused when the items no longer stand evenly or the part is full.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide)
    }

    fn run(self, cx: &mut Cx) -> Result<GrownPart> {
        let Deck { theme, size, .. } = &*cx.deck;
        let (theme, right) = (theme.clone(), size.w);
        let slide = slide_mut(cx.deck, &self.slide)?;
        let layout = slide.layout.clone();
        let mut taken = ids_on(slide);
        let part = element_mut(slide, &self.id)?;
        let rect = rect_of(&theme, &layout, part)
            .ok_or_else(|| Error::refused("This part has no place on the slide."))?;
        let site = Site { rect, right };
        let at = self.at.map(|at| at as usize);
        let mut before = Default::default();
        collect_ids(part.children(), &mut before);
        let grown = match self.change {
            PartChange::Add => {
                let made = grow::add(&theme, part, at, site).map_err(Error::refused)?;
                let mut ids = Vec::new();
                for e in part.children_mut().into_iter().flatten() {
                    if e.id().is_empty() {
                        assign_ids(std::slice::from_mut(e), &mut taken, cx.ids, false);
                        ids.push(e.id().to_owned());
                    }
                }
                GrownPart {
                    item: made.item as u32,
                    title: Some(
                        part.children()
                            .get(made.title)
                            .map_or(self.id.clone(), |e| e.id().to_owned()),
                    ),
                    ids,
                }
            }
            PartChange::Remove => GrownPart {
                item: grow::remove(&theme, part, at, site).map_err(Error::refused)? as u32,
                title: None,
                ids: Vec::new(),
            },
        };
        // The part keeps its room, and takes in what stands out of it.
        if let Some(all) = holding(part, rect) {
            set_rect(part, all);
        }
        let mut after = Default::default();
        collect_ids(part.children(), &mut after);
        each_mut(&mut slide.elements, &mut |e| {
            if let Element::Connector(c) = e {
                for anchor in [&mut c.from, &mut c.to] {
                    if anchor
                        .as_ref()
                        .is_some_and(|a| before.contains(&a.el) && !after.contains(&a.el))
                    {
                        *anchor = None;
                    }
                }
            }
        });
        reroute(&theme, slide);
        Ok(grown)
    }
}

/// The box of a group with everything it holds; None for what is not a group.
fn holding(part: &Element, rect: Rect) -> Option<Rect> {
    let Element::Group(group) = part else {
        return None;
    };
    let boxes = group.children.iter().filter_map(|e| e.base().rect());
    union(boxes.map(|(x, y, w, h)| Rect { x, y, w, h }).chain([rect]))
}
