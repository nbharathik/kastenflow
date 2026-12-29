//! What only the deck as a whole shows: the same slide again and again. It is worked out once from the
//! deck's own elements, cheaply, and what it finds is said on one slide, so a slide checked alone and a
//! slide checked with its deck have the same issues.

use std::collections::{BTreeMap, HashSet};

use crate::model::{Deck, Element, Paragraph, Slide};

use super::super::scene::is_blank;
use super::{Found, Sink};

/// Layouts of slides that are not the talk's content: they open, divide and close it.
pub(super) const ASIDES: [&str; 5] = ["title", "section", "agenda", "references", "thanks"];
/// This many slides alike in a row are a pattern an audience notices.
const ROW: usize = 3;
/// A deck with fewer content slides is too short to say anything about.
const LEAST_CONTENT: usize = 5;
/// This share of the content slides, in tenths, is nearly every one of them.
const NEARLY_ALL: usize = 8;

/// What the pass over the deck found, by the id of the slide it is said on.
#[derive(Default)]
pub struct Flow<'a> {
    /// The slide's number in the deck and the length of the run it is the third of.
    rows: BTreeMap<&'a str, (usize, usize)>,
    /// The first slide of points, how many there are, and how many content slides.
    bullets: Option<(&'a str, usize, usize)>,
}

fn is_point(p: &Paragraph) -> bool {
    p.list.is_some() && p.runs.iter().any(|r| !r.t.trim().is_empty())
}

/// Whether a slide is a title and points, with nothing to look at.
fn is_points(slide: &Slide) -> bool {
    let picture = slide.background.as_ref().and_then(|b| b.image.as_deref());
    if picture.is_some_and(|i| !i.trim().is_empty()) {
        return false;
    }
    let (mut titled, mut points) = (false, 0);
    for element in &slide.elements {
        match element {
            Element::Text(t) if is_blank(&t.text) => {}
            Element::Text(t) if t.base.placeholder.as_deref() == Some("title") => titled = true,
            Element::Text(t) => {
                points += t.text.paragraphs.iter().filter(|p| is_point(p)).count();
            }
            // An empty picture slot shows nothing, and a line or a source is nothing to look at.
            Element::Image(i) if i.src.trim().is_empty() => {}
            Element::Line(_) | Element::Citation(_) => {}
            _ => return false,
        }
    }
    titled && points >= 2
}

/// Whether a slide goes on from the one before: a copy changed a little, for a Morph or to build something up,
/// keeps the ids of its elements.
fn goes_on(before: &Slide, slide: &Slide) -> bool {
    let ids: HashSet<&str> = before.elements.iter().map(Element::id).collect();
    slide.elements.iter().any(|e| ids.contains(e.id()))
}

impl<'a> Flow<'a> {
    pub fn of(deck: &'a Deck) -> Flow<'a> {
        // The slides of the show, each thing that is built up over several slides once: with its number in the deck.
        let mut shown: Vec<(usize, &Slide, bool)> = Vec::new();
        let mut before: Option<&Slide> = None;
        for (at, slide) in deck.slides.iter().enumerate() {
            if slide.hidden || slide.backup || slide.elements.is_empty() {
                continue;
            }
            if !before.is_some_and(|b| goes_on(b, slide)) {
                shown.push((at + 1, slide, is_points(slide)));
            }
            before = Some(slide);
        }

        let mut flow = Flow::default();
        for run in shown.chunk_by(|(_, a, a_points), (_, b, b_points)| {
            *a_points && *b_points && a.layout == b.layout
        }) {
            if run.len() >= ROW && !ASIDES.contains(&run[0].1.layout.as_str()) {
                flow.rows.insert(&run[ROW - 1].1.id, (run[0].0, run.len()));
            }
        }
        let content = || {
            shown
                .iter()
                .filter(|(_, s, _)| !ASIDES.contains(&s.layout.as_str()))
        };
        let points = content().filter(|(_, _, points)| *points).count();
        let all = content().count();
        if all >= LEAST_CONTENT && points * 10 >= all * NEARLY_ALL {
            flow.bullets = content()
                .find(|(_, _, points)| *points)
                .map(|(_, slide, _)| (slide.id.as_str(), points, all));
        }
        flow
    }

    /// Says on `slide` what was found for it.
    pub fn say(&self, slide: &Slide, sink: &mut Sink) {
        if let Some((first, length)) = self.rows.get(slide.id.as_str()) {
            sink.add(Found {
                rule: "same-layout",
                order: 0,
                key: "slide",
                rank: 0.0,
                element: None,
                message: format!("From slide {first} on, {length} slides in a row are a title and points in the same layout."),
                hint: "Give one of them another shape: show its points as steps, a table or two columns (rearrange_slide), or put it beside a picture (apply_layout, then place_image).",
            });
        }
        if let Some((_, points, all)) = self.bullets.filter(|(id, ..)| *id == slide.id) {
            sink.add(Found {
                rule: "only-bullets",
                order: 0,
                key: "deck",
                rank: 0.0,
                element: None,
                message: format!("{points} of the deck's {all} content slides are only a title and points, with nothing to look at."),
                hint: "Show what can be shown: a picture (place_image), a diagram (add_diagram), a chart or a table (add_elements), or a timeline or steps (add_part). Move what you will say aloud into the notes (set_notes).",
            });
        }
    }
}
