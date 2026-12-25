//! Slides with steps in the file. A PowerPoint animation does not survive a trip
//! through Google Slides or Keynote, so a slide with steps is written as one slide
//! for each state: the slide as it appears, and as it stands after each click. Each
//! of those is drawn as the editor draws that step.

use std::borrow::Cow;

use slides_core::ops::MOST_STEPS;
use slides_core::{Deck, Element, Run, Slide, StepState, Text};

use crate::{Options, Warning};

/// What a slide with steps becomes in the file.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum StepsMode {
    /// One slide for each state, in order: the slide as it appears, then after each click.
    /// The title says which one it is, and the notes carry a marker with the same words.
    #[default]
    Expand,
    /// One slide, as it stands after the last click.
    Final,
    /// One slide with the clicks as PowerPoint animations. A slide with a step PowerPoint has no animation for (see
    /// [`animates`]) is one slide for each state instead, so that no step is lost.
    Animate,
}

/// One slide of the file: a slide of the deck, and the step of it that is drawn.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Page {
    /// Its place in the deck.
    pub slide: usize,
    /// The state of the slide that is drawn: 0 is how it appears and each click is one more.
    pub step: Option<u32>,
}

/// How many clicks of a slide are written. A file made by hand can claim any number, and
/// no slide has more than the format allows.
pub fn clicks_of(slide: &Slide) -> u32 {
    slide.steps.min(MOST_STEPS)
}

/// What a person is told of the hidden and the backup slides: how many stay out of the file, or go
/// in it. Nothing is said of a deck that has none, or when one slide was asked for by itself.
pub fn told_of_hidden(deck: &Deck, options: &Options) -> Option<Warning> {
    let count = deck.slides.iter().filter(|s| options.skips(s)).count();
    let slides = match count {
        0 => return None,
        1 => "1 hidden or backup slide is".to_owned(),
        n => format!("{n} hidden or backup slides are"),
    };
    let message = match (options.include_hidden, options.notes) {
        (false, _) => format!("{slides} not in the file"),
        (true, false) => format!("{slides} in the file: whoever has it can show them"),
        (true, true) => {
            format!("{slides} in the file with their notes: whoever has it can show them")
        }
    };
    Some(Warning {
        slide: None,
        element: None,
        message,
    })
}

/// The pages of the file, in order.
pub fn pages(deck: &Deck, options: &Options) -> Vec<Page> {
    let mut out = Vec::new();
    for (index, slide) in deck.slides.iter().enumerate() {
        let asked = match &options.only {
            Some(id) => slide.id == *id,
            None => options.include_hidden || !(slide.hidden || slide.backup),
        };
        if !asked {
            continue;
        }
        let clicks = clicks_of(slide);
        let states = (0..=clicks).map(|step| Page {
            slide: index,
            step: Some(step),
        });
        match options.steps {
            StepsMode::Expand => out.extend(states),
            StepsMode::Final => out.push(Page {
                slide: index,
                step: Some(clicks),
            }),
            StepsMode::Animate if clicks > 0 && animates(slide) => out.push(Page {
                slide: index,
                step: None,
            }),
            StepsMode::Animate => out.extend(states),
        }
    }
    out
}

/// The number each page shows: its slide's place among those that are shown, as in a talk and in a PDF. A hidden slide
/// is counted where it stands.
pub fn numbers(deck: &Deck, pages: &[Page]) -> Vec<u32> {
    let mut before = 0;
    let of_slides: Vec<u32> = deck
        .slides
        .iter()
        .map(|slide| {
            let number = before + 1;
            before += u32::from(!slide.hidden);
            number
        })
        .collect();
    pages.iter().map(|page| of_slides[page.slide]).collect()
}

fn builds(text: Option<&Text>, clicks: u32) -> bool {
    text.is_some_and(|text| {
        text.paragraphs
            .iter()
            .any(|p| p.step.is_some_and(|step| (1..=clicks).contains(&step)))
    })
}

/// Whether a step changes an element, or what it holds, in a way of its own.
fn changes(el: &Element, clicks: u32) -> bool {
    let stated = (0..=clicks).any(|step| el.base().state_at(step) != StepState::Normal);
    let held = match el {
        Element::Table(t) => t
            .rows
            .iter()
            .flat_map(|row| &row.cells)
            .any(|cell| builds(Some(&cell.text), clicks)),
        Element::Connector(c) => builds(c.label.as_ref(), clicks),
        Element::Code(c) => !c.focus.is_empty(),
        Element::StepLabel(_) => true,
        _ => builds(el.text(), clicks),
    };
    stated
        || held
        || slides_core::shows_field(el, "stepLabel")
        || el.children().iter().any(|child| changes(child, clicks))
}

/// Whether PowerPoint can play all the steps of a slide: things that come and go, and the paragraphs of a text that
/// come one after the other. It dims and outlines nothing, and moves nothing inside a group or a table.
pub fn animates(slide: &Slide) -> bool {
    let clicks = clicks_of(slide);
    slide.elements.iter().all(|el| {
        let states = || (0..=clicks).map(|step| el.base().state_at(step));
        if states().any(|s| !matches!(s, StepState::Normal | StepState::Hidden)) {
            return false;
        }
        match el {
            Element::Text(_) | Element::Shape(_) => !slides_core::shows_field(el, "stepLabel"),
            _ => {
                let mut still = el.clone();
                still.base_mut().step_states.clear();
                !changes(&still, clicks)
            }
        }
    })
}

/// Whether a slide is written as more than one page.
fn is_expanded(slide: &Slide, mode: StepsMode) -> bool {
    clicks_of(slide) > 0
        && match mode {
            StepsMode::Expand => true,
            StepsMode::Final => false,
            StepsMode::Animate => !animates(slide),
        }
}

/// Puts `suffix` after the last words of a title, in the look they have.
fn add_suffix(text: &mut Text, suffix: &str) {
    let last = text
        .paragraphs
        .iter_mut()
        .rev()
        .find(|paragraph| paragraph.runs.iter().any(|run| !run.t.is_empty()));
    let Some(paragraph) = last else {
        return;
    };
    let Some(words) = paragraph.runs.iter().rev().find(|run| !run.t.is_empty()) else {
        return;
    };
    let more = Run {
        t: suffix.to_owned(),
        link: None,
        code: false,
        math: false,
        field: None,
        ..words.clone()
    };
    paragraph.runs.push(more);
}

/// Which page of its slide this is, from 1, and how many there are; None for a slide that is one page.
pub fn page_of(slide: &Slide, page: &Page, mode: StepsMode) -> Option<(u32, u32)> {
    let step = page.step.filter(|_| is_expanded(slide, mode))?;
    Some((step + 1, clicks_of(slide) + 1))
}

/// The slide as one of its pages draws it. On a page of a slide that is written as several,
/// the title says which: `Title (2/5)`. That is in the file only; the deck keeps its title. Between
/// slides that are animated the pages follow each other as the clicks do, and their titles stay.
pub fn page_slide<'a>(slide: &'a Slide, page: &Page, mode: StepsMode) -> Cow<'a, Slide> {
    if mode == StepsMode::Animate {
        return without_unseen(slide, page);
    }
    let Some((k, n)) = page_of(slide, page, mode) else {
        return Cow::Borrowed(slide);
    };
    let suffix = format!(" ({k}/{n})");
    let mut shown = slide.clone();
    let title = shown.elements.iter_mut().find_map(|element| match element {
        Element::Text(text) if text.base.placeholder.as_deref() == Some("title") => {
            Some(&mut text.text)
        }
        _ => None,
    });
    if let Some(title) = title {
        add_suffix(title, &suffix);
    }
    Cow::Owned(shown)
}

/// The slide without what no click ever shows, which a slide that is animated would show all the time.
fn without_unseen<'a>(slide: &'a Slide, page: &Page) -> Cow<'a, Slide> {
    let unseen = |el: &Element| {
        (0..=clicks_of(slide)).all(|step| el.base().state_at(step) == StepState::Hidden)
    };
    if page.step.is_some() || !slide.elements.iter().any(unseen) {
        return Cow::Borrowed(slide);
    }
    let mut shown = slide.clone();
    shown.elements.retain(|el| !unseen(el));
    Cow::Owned(shown)
}

#[cfg(test)]
mod tests;
