//! Splitting a slide that holds too much: the second half of a text or of a table goes to a new slide.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::slides::after_stack;
use super::util::{element_mut, ids_on, slide_mut};
use super::{Cx, Op, Scope, op_types, steps_in_use};
use crate::error::{Error, Result};
use crate::ids::{ELEMENT, SLIDE};
use crate::model::{Deck, Element, ListKind, Paragraph, Slide, TableEl};

op_types! {
    /// Moves the second half of a text or a table to a new slide.
    pub struct SplitSlide {
        pub slide: String,
        /// The id of the text or the table that holds too much.
        pub element: String,
    }

    pub struct SplitOutput {
        /// The new slide, right after the one that was split.
        pub slide: String,
    }
}

/// Where some items fall into two halves of about the same weight: the index the second one starts at.
fn half_way(weights: &[usize], may_start: impl Fn(usize) -> bool) -> Option<usize> {
    let all: usize = weights.iter().sum();
    (1..weights.len())
        .filter(|at| may_start(*at))
        .min_by_key(|at| (weights[..*at].iter().sum::<usize>() * 2).abs_diff(all))
}

/// Takes the second half of some paragraphs away and gives it: whole points, with what is under them.
fn split_words(paragraphs: &mut Vec<Paragraph>) -> Option<Vec<Paragraph>> {
    let weights: Vec<usize> = paragraphs
        .iter()
        .map(|p| 1 + p.runs.iter().map(|r| r.t.chars().count()).sum::<usize>() / 50)
        .collect();
    let first_level = |at: usize| paragraphs[at].level.unwrap_or(0) == 0;
    let at = half_way(&weights, first_level)?;
    let counted = paragraphs[..at]
        .iter()
        .filter(|p| p.list == Some(ListKind::Number) && p.level.unwrap_or(0) == 0)
        .count();
    let start = paragraphs[0].start.unwrap_or(1);
    let mut rest = paragraphs.split_off(at);
    // A numbered list goes on counting where the first slide stopped.
    if counted > 0 && rest[0].list == Some(ListKind::Number) && rest[0].start.is_none() {
        rest[0].start = Some(start + counted as u32);
    }
    Some(rest)
}

/// Takes the second half of a table's rows away and gives a table of them, under the same header.
fn split_rows(table: &mut TableEl) -> Option<TableEl> {
    let head = usize::from(table.header_row);
    let body = table.rows.len().checked_sub(head).filter(|n| *n >= 2)?;
    if table
        .rows
        .iter()
        .flat_map(|r| &r.cells)
        .any(|c| c.row_span.is_some_and(|n| n > 1))
    {
        return None;
    }
    let mut rest = table.clone();
    let at = head + body.div_ceil(2);
    table.rows.truncate(at);
    rest.rows.drain(head..at);
    Some(rest)
}

/// Takes the second half of an element away and gives an element that holds it.
fn split(element: &mut Element) -> Option<Element> {
    match element {
        Element::Text(t) => {
            let rest = split_words(&mut t.text.paragraphs)?;
            let mut second = t.clone();
            second.text.paragraphs = rest;
            // The new slide has no steps, so nothing on it waits for one.
            for paragraph in &mut second.text.paragraphs {
                paragraph.step = None;
            }
            second.base.step_states.clear();
            second.base.step_fx.clear();
            Some(Element::Text(second))
        }
        Element::Table(t) => split_rows(t).map(Element::Table),
        _ => None,
    }
}

impl Op for SplitSlide {
    type Output = SplitOutput;
    const NAME: &'static str = "split_slide";
    const ABOUT: &'static str = "Split a slide that holds too much. The second half of the text or the table named in `element` moves to a new slide right after it, under the same title; a list is cut between two points and a table between two rows, with its header on both. Everything else, the notes too, stays on the first slide.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide).with_order()
    }

    fn run(self, cx: &mut Cx) -> Result<SplitOutput> {
        let at = cx
            .deck
            .index_of(&self.slide)
            .ok_or_else(|| Error::no_slide(&self.slide))?;
        let slide = slide_mut(cx.deck, &self.slide)?;
        let rest = split(element_mut(slide, &self.element)?).ok_or_else(|| {
            Error::refused("There is nothing to split: it takes a text with two points or a table with two rows.")
        })?;
        let title = slide
            .elements
            .iter()
            .find(|e| e.base().placeholder.as_deref() == Some("title"))
            .filter(|e| e.id() != self.element)
            .cloned();
        slide.steps = slide.steps.min(steps_in_use(slide));
        let old = slide.clone();
        let taken = cx.deck.taken_slide_ids();
        let id = cx.ids.fresh(SLIDE, |c| taken.contains(c));
        let mut made = Slide::new(id.clone(), old.layout);
        made.background = old.background;
        made.backup = old.backup;
        for element in title.into_iter().chain([rest]) {
            let taken = ids_on(&made);
            let mut element = element;
            element.base_mut().id = cx.ids.fresh(ELEMENT, |c| taken.contains(c));
            made.elements.push(element);
        }
        let next = if made.backup {
            at + 1
        } else {
            after_stack(cx.deck, at)
        };
        cx.deck.slides.insert(next, made);
        Ok(SplitOutput { slide: id })
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::model::Element;
    use crate::ops::Engine;

    #[test]
    fn the_second_half_of_a_list_goes_to_a_new_slide_under_the_same_title() {
        let mut engine = Engine::create("t", "Light", 5).expect("a deck");
        let body = "1. one\n2. two\n3. three\n4. four";
        let added = engine
            .apply(
                "add_slide",
                json!({ "layout": "title-body", "content": { "title": "Many", "body": body }, "notes": "Say it" }),
            )
            .expect("a slide")
            .output;
        let (slide, element) = (&added["slide"], &added["elements"]["body"]);
        let out = engine
            .apply("split_slide", json!({ "slide": slide, "element": element }))
            .expect("it splits")
            .output;
        let deck = engine.deck();
        assert_eq!(deck.slides.len(), 3);
        let second = &deck.slides[2];
        assert_eq!(json!(second.id), out["slide"]);
        let said: Vec<String> = second
            .elements
            .iter()
            .map(|e| e.text().map(|t| t.plain_text()).unwrap_or_default())
            .collect();
        assert_eq!(said, ["Many", "three\nfour"]);
        let Element::Text(rest) = &second.elements[1] else {
            panic!("a text");
        };
        assert_eq!(
            rest.text.paragraphs[0].start,
            Some(3),
            "it goes on counting"
        );
        assert_eq!(
            (deck.slides[1].notes.as_str(), second.notes.as_str()),
            ("Say it", "")
        );
        engine.undo().expect("one step");
        assert_eq!(engine.deck().slides.len(), 2);
        let one = json!({ "slide": slide, "element": added["elements"]["title"] });
        assert!(engine.apply("split_slide", one).is_err());
    }
}
