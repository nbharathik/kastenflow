//! Slides with little on them: a sentence or two set as a statement, and two to five plain points, which have three
//! looks that take turns over a deck. Whoever makes a slide from a page, an outline or a spec asks here, so all of them
//! alternate the same way. No word is changed or left out.

use super::held::{Held, paragraphs_of};
use super::words::said;
use crate::composites::insets;
use crate::model::{Element, ListKind, Paragraph, Run, Slide, Text, TextFit, Theme, VAlign};
use crate::parts::Points;
use crate::resolve::Rect;
use crate::text_fit::needed_height;
use crate::units::points_to_units;

/// The most points that are few, and the most characters of one in a larger list and in a place of its own.
const MOST: usize = 5;
const LARGE_POINT: usize = 80;
const LONG_POINT: usize = 160;
/// The longest sentence that stands over points, in characters.
const OVER: usize = 140;
/// The space under it.
const UNDER_LEAD: f64 = 28.0;
/// The most short lines that are a statement, and the most characters of them all.
const LINES: usize = 3;
const STATEMENT: usize = 200;
/// How much larger than the words of a slide a statement is set, largest first, and the share of its room it may take.
const SIZES: [f64; 3] = [1.9, 1.6, 1.4];
const STATED: f64 = 0.68;
/// The same for the points of a list, by how many there are; more than three have the size of an agenda.
const POINTS: [(usize, f64); 2] = [(2, 1.5), (3, 1.3)];
/// The share of its room a larger list is spread over, and the most space after a point, in lines.
const SPREAD: f64 = 0.84;
const APART: f64 = 1.5;
/// The most of its room it takes as far as can be estimated, so that no page has to shrink it.
const FULL: f64 = 0.94;

/// A sentence over some points, if there is one, and the points.
pub type OverPoints<'a> = (Option<&'a Paragraph>, &'a [Paragraph]);

fn is_plain_line(p: &Paragraph) -> bool {
    p.list.is_none() && p.style.is_none()
}

/// Words that are a few plain points of one level, perhaps under a sentence. A numbered list says an order and a to-do
/// has a tick, so neither is one.
pub fn few_points(words: &[Paragraph]) -> Option<OverPoints<'_>> {
    let (over, points) = match words.split_first() {
        Some((first, rest)) if is_plain_line(first) && said(first).chars().count() <= OVER => {
            (Some(first), rest)
        }
        _ => (None, words),
    };
    let plain = points.iter().all(|p| {
        p.list == Some(ListKind::Bullet)
            && p.list_style.is_none()
            && p.style.is_none()
            && p.level.unwrap_or(0) == 0
            && (1..=LONG_POINT).contains(&said(p).chars().count())
    });
    (plain && (2..=MOST).contains(&points.len())).then_some((over, points))
}

/// How a slide that is there shows its points; none for a slide that is about something else.
fn shown(slide: &Slide) -> Option<Points> {
    let groups = slide.elements.iter().filter_map(|e| match e {
        Element::Group(g) => Some(g.children.as_slice()),
        _ => None,
    });
    for children in groups {
        let is_field = |e: &Element| matches!(e, Element::Shape(s) if s.text.is_some());
        let texts = children.iter().filter(|e| matches!(e, Element::Text(_)));
        if children.iter().filter(|e| is_field(e)).count() > 1 {
            return Some(Points::Fields);
        }
        if texts.count() > 1 && !children.iter().any(is_of_one_thing) {
            return Some(Points::Lines);
        }
    }
    if slide.layout == "two-columns" {
        return Some(Points::Lines);
    }
    let held = Held::of(slide);
    let listed = |at: &usize| {
        let words = paragraphs_of(&slide.elements[*at]);
        words.iter().filter(|p| p.list.is_some()).count() > 1
    };
    let only_words = held.pictures.is_empty() && held.others == 0;
    (only_words && held.texts.iter().any(listed)).then_some(Points::List)
}

/// Whether some words are a figure or a quotation, which is no way to show points.
fn is_of_one_thing(element: &Element) -> bool {
    paragraphs_of(element)
        .iter()
        .any(|p| matches!(p.style.as_deref(), Some("quote" | "big-number")))
}

/// What came before a slide that is being made, as far as its look goes.
#[derive(Clone, Debug, PartialEq)]
pub struct Before {
    /// How many slides right before it are a title and words.
    pub alike: usize,
    /// The looks of points, the one that was not seen for longest first.
    pub turns: [Points; 3],
}

impl Default for Before {
    fn default() -> Before {
        Before::of(&[])
    }
}

impl Before {
    /// What a slide after `slides` follows.
    pub fn of(slides: &[Slide]) -> Before {
        let alike = slides.iter().rev().take_while(|s| {
            let words = |e: &Element| matches!(e, Element::Text(_));
            s.layout == "title-body" && s.elements.len() <= 2 && s.elements.iter().all(words)
        });
        let seen: Vec<Points> = slides.iter().rev().filter_map(shown).collect();
        let mut turns = [Points::List, Points::Lines, Points::Fields];
        // The sort is stable: looks nobody has seen keep their order.
        turns.sort_by_key(|look| {
            let ago = seen.iter().position(|s| s == look);
            std::cmp::Reverse(ago.unwrap_or(usize::MAX))
        });
        Before {
            // Right after a list the next one is shown another way when it can be, and not only after two.
            alike: if seen.first() == Some(&Points::List) {
                alike.count().max(super::pick::ALIKE)
            } else {
                alike.count()
            },
            turns,
        }
    }
}

/// Words in one style, with nothing before them, and as large as `size` says when it is not the style's own.
fn set(p: &Paragraph, style: &str, size: Option<f64>) -> Paragraph {
    let runs = p.runs.iter().map(|r| Run {
        size: r.size.or(size),
        ..r.clone()
    });
    Paragraph {
        runs: runs.collect(),
        style: Some(style.to_owned()),
        list: None,
        ..p.clone()
    }
}

/// One to three short lines alone under a title, or one point: large, in the middle of the `room` they have. None for
/// more than that, and in an earlier design, which has no such look.
pub fn statement(theme: &Theme, words: &[Paragraph], room: (f64, f64)) -> Option<Text> {
    let plain = match words {
        [only] => {
            only.style.is_none()
                && only.level.unwrap_or(0) == 0
                && only.list_style.is_none()
                && only.list != Some(ListKind::Number)
        }
        many => (1..=LINES).contains(&many.len()) && many.iter().all(is_plain_line),
    };
    let long: usize = words.iter().map(|p| said(p).chars().count()).sum();
    if !plain || !(1..=STATEMENT).contains(&long) || !theme.is_calm() {
        return None;
    }
    let (body, _) = (theme.text_style("body")?, theme.text_style("lead")?);
    let of = |size: Option<f64>| {
        let last = words.len() - 1;
        let lines = words.iter().enumerate().map(|(n, p)| Paragraph {
            space_after: (n < last).then(|| (body.size * 0.6).round()),
            ..set(p, "lead", size)
        });
        Text {
            valign: Some(VAlign::Middle),
            fit: Some(TextFit::Shrink),
            ..Text::from_paragraphs(lines.collect())
        }
    };
    let sizes = SIZES.iter().map(|share| Some((body.size * share).round()));
    sizes
        .map(of)
        .find(|text| needed_height(theme, "lead", text, room.0) <= room.1 * STATED)
        .or_else(|| Some(of(None)))
}

/// A few short points as a list that is larger and spread over the `room` it has, under its sentence when there is one.
/// None when they are too many or too long for that.
pub fn spread(theme: &Theme, words: &[Paragraph], room: (f64, f64)) -> Option<Text> {
    let (over, points) = few_points(words)?;
    let short = points
        .iter()
        .all(|p| said(p).chars().count() <= LARGE_POINT);
    if !short || !theme.is_calm() {
        return None;
    }
    let (style, _) = (theme.text_style("agenda")?, theme.text_style("lead")?);
    let body = theme.text_style("body")?.size;
    let larger = POINTS.iter().find(|(n, _)| points.len() <= *n);
    let of = |after: f64, size: Option<f64>| {
        let lead = over.map(|p| Paragraph {
            space_after: Some(after.max(18.0)),
            ..set(p, "lead", None)
        });
        let points = points.iter().map(|p| Paragraph {
            list: p.list.clone(),
            space_after: Some(after),
            ..set(p, "agenda", size)
        });
        Text {
            // Two points alone are a statement, and stand where one does.
            valign: Some(if words.len() == 2 {
                VAlign::Middle
            } else {
                VAlign::Top
            }),
            fit: Some(TextFit::Shrink),
            ..Text::from_paragraphs(lead.into_iter().chain(points).collect())
        }
    };
    let sizes = [larger.map(|(_, share)| (body * share).round()), None];
    sizes.into_iter().find_map(|size| {
        let bare = needed_height(theme, "agenda", &of(0.0, size), room.0);
        let free = (room.1 * SPREAD - bare) / points_to_units(1.0) / words.len() as f64;
        let own = size.unwrap_or(style.size);
        let most = own * style.line_spacing.unwrap_or(1.2) * APART;
        let text = of(free.clamp((own * 0.35).min(most), most).round(), size);
        (needed_height(theme, "agenda", &text, room.0) <= room.1 * FULL).then_some(text)
    })
}

/// A sentence at the top of `area`, on its edge, and the room left under it. It is larger than a point while it takes
/// one line; a longer one is as large as the words under it.
pub fn over(theme: &Theme, sentence: &Paragraph, area: Rect) -> (Element, Rect) {
    let text = |style: &str| Text {
        insets: Some(insets(0.0, 0.0, 0.0, 0.0)),
        valign: Some(VAlign::Top),
        fit: Some(TextFit::Shrink),
        ..Text::from_paragraphs(vec![set(sentence, style, None)])
    };
    let tall = |style: &str| needed_height(theme, style, &text(style), area.w);
    let one_line = theme
        .text_style("lead")
        .map(|s| points_to_units(s.size) * 1.6);
    let style = if one_line.is_some_and(|most| tall("lead") <= most) {
        "lead"
    } else {
        "body"
    };
    let h = tall(style).min(area.h * 0.4).ceil();
    let round = |v: f64| (v * 100.0).round() / 100.0;
    let place =
        crate::model::Base::new("").place(round(area.x), round(area.y), round(area.w), round(h));
    let taken = h + UNDER_LEAD;
    let left = Rect {
        y: area.y + taken,
        h: (area.h - taken).max(1.0),
        ..area
    };
    (Element::text_el(place, text(style)), left)
}

#[cfg(test)]
#[path = "few_tests.rs"]
mod tests;
