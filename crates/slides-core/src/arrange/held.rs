//! What a slide holds, read before it is given another look.

use crate::model::{Element, Paragraph, Slide};

/// What a slide holds, by where it is in the stack.
#[derive(Default)]
pub(super) struct Held {
    pub(super) title: Option<usize>,
    pub(super) texts: Vec<usize>,
    pub(super) pictures: Vec<usize>,
    /// Shapes, tables, charts: a slide with these was arranged by hand.
    pub(super) others: usize,
}

/// Whether an element is a slot of the slide's layout that nothing has been put in.
pub(crate) fn is_empty_slot(element: &Element) -> bool {
    let empty = match element {
        Element::Text(t) => t.text.says_nothing(),
        Element::Image(i) => i.src.trim().is_empty(),
        _ => false,
    };
    empty && element.base().placeholder.is_some()
}

impl Held {
    pub(super) fn of(slide: &Slide) -> Held {
        let mut held = Held::default();
        for (at, e) in slide.elements.iter().enumerate() {
            if is_empty_slot(e) {
                continue;
            }
            let is_title = matches!(e.base().placeholder.as_deref(), Some("title"));
            match e {
                Element::Text(_) if is_title && held.title.is_none() => held.title = Some(at),
                Element::Text(t) if !t.text.says_nothing() => held.texts.push(at),
                Element::Image(i) if !i.src.trim().is_empty() => held.pictures.push(at),
                _ => held.others += 1,
            }
        }
        held
    }
}

pub(super) fn paragraphs_of(element: &Element) -> &[Paragraph] {
    match element {
        Element::Text(t) => &t.text.paragraphs,
        _ => &[],
    }
}

/// Whether an element comes in or changes at a step: a look that makes something else of its words
/// would lose that.
pub(super) fn has_steps(element: &Element) -> bool {
    let base = element.base();
    !base.step_states.is_empty()
        || !base.step_fx.is_empty()
        || paragraphs_of(element).iter().any(|p| p.step.is_some())
}
