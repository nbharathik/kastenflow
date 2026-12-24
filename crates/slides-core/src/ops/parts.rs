//! Putting a ready-made part on a slide.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::geometry::rect_of;
use super::util::{assign_ids, ids_on, slide_mut};
use super::{Cx, Op, Scope, op_types};
use crate::error::{Error, Result};
use crate::model::{Deck, Element, Slide, Theme};
use crate::parts::{self, PartItem, PartKind};
use crate::resolve::Rect;

op_types! {
    /// Puts a ready-made part on a slide.
    pub struct AddPart {
        pub slide: String,
        pub part: PartKind,
        /// Its entries; words to write over when absent.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        pub items: Vec<PartItem>,
        /// Where it goes; the room under the slide's title when absent.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub area: Option<super::pages::PageArea>,
    }

    pub struct AddedPart {
        /// The group's id.
        pub id: String,
    }
}

/// Whether nothing was ever put in this slot, so a part may take its place.
fn is_bare(element: &Element) -> bool {
    let empty = match element {
        Element::Text(t) => t.text.is_blank(),
        _ => false,
    };
    empty && element.base().placeholder.is_some()
}

fn meets(a: Rect, b: Rect) -> bool {
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/// Takes away the empty text slots a part is laid over: nothing is in them, and they would only ask to be filled.
/// The title's slot stays.
fn clear_under(theme: &Theme, slide: &mut Slide, area: Rect) {
    let layout = slide.layout.clone();
    slide.elements.retain(|e| {
        !(is_bare(e)
            && e.base().placeholder.as_deref() != Some("title")
            && rect_of(theme, &layout, e).is_some_and(|r| meets(r, area)))
    });
}

impl Op for AddPart {
    type Output = AddedPart;
    const NAME: &'static str = "add_part";
    const ABOUT: &'static str = "Put a ready-made part on a slide, in the theme's type and on its grid: `agenda`, `timeline`, `steps`, `comparison`, `two-by-two`, `team`, `quote` or `key-number`. Each of `items` has a `title` (the step, the date, the person, the figure, the quotation) and a `text` (what is said about it, a line for each point). It takes the room under the title, so use it on a slide with a title and nothing else; `title-only` is the layout for it. The result is a group of ordinary text boxes and lines.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide)
    }

    fn run(self, cx: &mut Cx) -> Result<AddedPart> {
        if self.items.len() > self.part.most() {
            return Err(Error::bad_input(
                Self::NAME,
                format!(
                    "a {} holds at most {} entries; split the rest onto another slide",
                    self.part.label().to_lowercase(),
                    self.part.most()
                ),
            ));
        }
        let Deck { theme, size, .. } = &*cx.deck;
        let theme = theme.clone();
        let area = match &self.area {
            Some(area) => Rect::from(area),
            None => parts::room(&theme, (size.w, size.h)),
        };
        let slide = slide_mut(cx.deck, &self.slide)?;
        clear_under(&theme, slide, area);
        let mut part = parts::part(&theme, self.part, &self.items, area);
        let mut taken = ids_on(slide);
        assign_ids(std::slice::from_mut(&mut part), &mut taken, cx.ids, false);
        let id = part.id().to_owned();
        slide.elements.push(part);
        Ok(AddedPart { id })
    }
}
