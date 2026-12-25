//! A slide made again from its page, in the place of the one that is there: the words, pictures and notes are the
//! page's, and what a person set about the slide stays (its id, comments, steps, transition, whether it is hidden).

use std::collections::{HashMap, HashSet};
use std::mem::discriminant;

use super::made_of;
use crate::ids::{ELEMENT, IdGen};
use crate::model::{Element, Slide, Text};
use crate::ops::{MOST_STEPS, ids_on, remap_anchors, steps_required};

/// The text an element says itself, to pass its paragraphs' steps on.
fn text_mut(element: &mut Element) -> Option<&mut Text> {
    match element {
        Element::Text(e) => Some(&mut e.text),
        Element::Shape(e) => e.text.as_mut(),
        _ => None,
    }
}

/// The steps of the lines pass to the lines in the same places. A list that comes up line by line goes on doing so with
/// the lines the page added.
fn pass_line_steps(old: &Element, new: &mut Element) {
    let (Some(old), Some(new)) = (old.text(), text_mut(new)) else {
        return;
    };
    let before: Vec<Option<u32>> = old.paragraphs.iter().map(|p| p.step).collect();
    let counts = match before.as_slice() {
        [.., Some(a), Some(b)] if *b == a + 1 => Some(*b),
        _ => None,
    };
    for (n, paragraph) in new.paragraphs.iter_mut().enumerate() {
        let more = (n + 1).saturating_sub(before.len()) as u32;
        paragraph.step = match before.get(n) {
            Some(step) => *step,
            None => counts.map(|last| (last + more).min(MOST_STEPS)),
        };
    }
}

/// Pairs the new elements with the old ones they stand for (the same slot of the layout, else the next of the same
/// kind), and gives each the id, steps, morph pair and lock of its own.
fn pass_on(
    old: &[Element],
    new: &mut [Element],
    used: &mut HashSet<String>,
    ids: &mut IdGen,
    renamed: &mut HashMap<String, String>,
) {
    let mut free: Vec<&Element> = old.iter().collect();
    for element in new {
        let slot = element.base().placeholder.clone();
        let mate = free
            .iter()
            .position(|o| {
                o.base().placeholder == slot && discriminant::<Element>(o) == discriminant(element)
            })
            .map(|at| free.remove(at));
        let id = match mate {
            Some(mate) => mate.id().to_owned(),
            None => ids.fresh(ELEMENT, |id| used.contains(id)),
        };
        used.insert(id.clone());
        renamed.insert(element.id().to_owned(), id.clone());
        if let Some(mate) = mate {
            pass_line_steps(mate, element);
            let from = mate.base();
            let base = element.base_mut();
            base.step_states = from.step_states.clone();
            base.step_fx = from.step_fx.clone();
            base.morph_id = from.morph_id.clone();
            base.locked = from.locked;
        }
        element.base_mut().id = id;
        let below = mate.map_or(&[][..], Element::children);
        if let Some(children) = element.children_mut() {
            pass_on(below, children, used, ids, renamed);
        }
    }
}

/// `fresh`, the slide the page makes now, in the place of `old`.
pub(crate) fn remade(old: &Slide, mut fresh: Slide, ids: &mut IdGen) -> Slide {
    let mut used = ids_on(old);
    let mut renamed = HashMap::new();
    pass_on(
        &old.elements,
        &mut fresh.elements,
        &mut used,
        ids,
        &mut renamed,
    );
    remap_anchors(&mut fresh.elements, &renamed);
    // A ground a person gave the slide stays; one that came with its old look goes with it.
    let by_hand = old
        .talk
        .as_ref()
        .is_none_or(|talk| talk.made != made_of(old));
    let ground = old.background.clone().filter(|_| by_hand);
    let mut slide = Slide {
        layout: fresh.layout,
        elements: fresh.elements,
        notes: fresh.notes,
        background: fresh.background.or(ground),
        talk: fresh.talk,
        steps: 0,
        ..old.clone()
    };
    slide.steps = steps_required(&slide).min(MOST_STEPS);
    // What it is now is what it was made as, so that the next change by hand shows.
    let made = made_of(&slide);
    if let Some(talk) = slide.talk.as_mut() {
        talk.made = made;
        if let Some(before) = &old.talk {
            talk.extra = before.extra.clone();
        }
    }
    slide
}
