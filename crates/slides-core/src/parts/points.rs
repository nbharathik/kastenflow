//! A few plain points in place of a list: on lines across the room, or each in a field of its own. The points keep
//! their words with their marks and links. Points that all say something about a name have the name bold, and what is
//! said beside or under it.

use crate::arrange::{are_explained, are_short, entries};
use crate::composites::insets;
use crate::model::{
    Base, Element, Extra, Fill, LineEl, Paragraph, Run, Stroke, Style, Text, TextFit, Theme, VAlign,
};
use crate::resolve::Rect;
use crate::text_fit::needed_height;
use crate::units::points_to_units;

/// A look a few points have.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Points {
    /// A list, larger and with room between the points.
    List,
    /// Each on a line of its own across the room.
    Lines,
    /// Each in a quiet field: side by side, or one under the other where the room is narrow.
    Fields,
}

/// The space between two fields, and between the edge of one and its words.
const BETWEEN: f64 = 16.0;
const INSIDE: f64 = 22.0;
/// The most a line and a flat field are tall, in lines of their words.
const TALL_LINE: f64 = 2.6;
const TALL_FIELD: f64 = 2.2;
/// The most of its height that words take in a line or a flat field.
const AIRY: f64 = 0.88;
/// How much of its room a row of fields is tall, and how tall a field may be for its width.
const FIELDS: f64 = 0.74;
const UPRIGHT: f64 = 1.15;
/// The narrowest field that stands beside others, in the size of the words of a slide.
const NARROW: f64 = 6.0;
/// The share of a line that the name takes when something is said about it.
const NAME: f64 = 0.34;

/// What stands in one place: a point, or a name and what is said about it.
struct Entry {
    first: Vec<Paragraph>,
    said: Vec<Paragraph>,
}

/// The styles the words are tried in, the largest first: a point or a name, and what is said about a name.
const TRIED: [(&str, &str); 2] = [("lead", "body"), ("body", "small")];

fn set(p: &Paragraph, style: &str, bold: bool) -> Paragraph {
    let runs = p.runs.iter().map(|r| Run {
        bold: r.bold || bold,
        ..r.clone()
    });
    Paragraph {
        runs: runs.collect(),
        style: Some(style.to_owned()),
        list: None,
        level: None,
        space_after: Some(0.0),
        ..p.clone()
    }
}

fn read(points: &[Paragraph], (first, second): (&str, &str)) -> Vec<Entry> {
    let named = entries(points).filter(|items| are_explained(items) && are_short(items));
    match named {
        Some(items) => items
            .iter()
            .map(|item| Entry {
                first: vec![set(&Paragraph::plain(&item.title), first, true)],
                said: item
                    .text
                    .iter()
                    .flat_map(|text| text.lines())
                    .map(|line| set(&Paragraph::plain(line), second, false))
                    .collect(),
            })
            .collect(),
        None => points
            .iter()
            .map(|p| Entry {
                first: vec![set(p, first, false)],
                said: Vec::new(),
            })
            .collect(),
    }
}

fn rounded(r: Rect) -> Base {
    let round = |v: f64| (v * 100.0).round() / 100.0;
    Base::new("").place(round(r.x), round(r.y), round(r.w), round(r.h))
}

fn words(paragraphs: Vec<Paragraph>, valign: VAlign, inside: f64) -> Text {
    Text {
        valign: Some(valign),
        insets: Some(insets(inside, inside * 0.8, inside, inside * 0.8)),
        fit: Some(TextFit::Shrink),
        ..Text::from_paragraphs(paragraphs)
    }
}

/// How tall a line or a flat field is: `usual` while the words of all have air there, else what the longest needs, and
/// no more than its `share` of the room.
fn tall<'a>(
    theme: &Theme,
    texts: impl Iterator<Item = (&'a Text, f64)>,
    usual: f64,
    share: f64,
) -> f64 {
    let needs = texts.map(|(text, w)| {
        let first = text.paragraphs.first().and_then(|p| p.style.as_deref());
        needed_height(theme, first.unwrap_or("body"), text, w) / AIRY
    });
    needs.fold(usual, f64::max).min(share)
}

/// Whether some words fit a box as they are, and no word of them is wider than it.
fn fits(theme: &Theme, text: &Text, w: f64, h: f64) -> bool {
    let inside = text.insets.as_ref().map_or(0.0, |i| i.left + i.right);
    let style = |p: &Paragraph| p.style.clone().unwrap_or_else(|| "body".to_owned());
    let longest = text.paragraphs.iter().map(|p| {
        let size = theme.text_style(&style(p)).map_or(22.0, |s| s.size);
        let all: String = p.runs.iter().map(|r| r.t.as_str()).collect();
        let letters = all
            .split_whitespace()
            .map(|word| word.chars().count())
            .max();
        letters.unwrap_or(0) as f64 * points_to_units(size) * 0.6
    });
    let base = text.paragraphs.first().map_or("body".to_owned(), style);
    longest.fold(0.0, f64::max) <= w - inside && needed_height(theme, &base, text, w) <= h
}

fn rule(x: f64, y: f64, w: f64) -> Element {
    let mut base = rounded(Rect { x, y, w, h: 0.0 });
    base.style = Some(Style {
        stroke: Some(Stroke {
            color: "text2".to_owned(),
            width: Some(1.0),
            dash: None,
            alpha: Some(0.55),
            extra: Extra::new(),
        }),
        ..Style::default()
    });
    Element::Line(LineEl {
        base,
        route: None,
        extra: Extra::new(),
    })
}

fn line_of(theme: &Theme, style: &str) -> f64 {
    theme.text_style(style).map_or(38.0, |s| {
        points_to_units(s.size) * s.line_spacing.unwrap_or(1.2)
    })
}

/// Whether the design draws a line of its own under the title: a second one right below it would say nothing.
fn is_ruled(theme: &Theme) -> bool {
    theme.layout("title-only").is_some_and(|layout| {
        let mut elements = layout.elements.iter();
        elements.any(|e| e.id().starts_with("rule") && e.base().w > e.base().h)
    })
}

/// Each point between two thin lines, all equally far apart.
fn lines(theme: &Theme, entries: Vec<Entry>, style: &str, room: Rect) -> Option<Vec<Element>> {
    let (n, is_ruled) = (entries.len() as f64, is_ruled(theme));
    let name_w = room.w * NAME;
    let rows: Vec<Vec<(Text, f64, f64)>> = entries
        .into_iter()
        .map(|entry| {
            let text = |p| words(p, VAlign::Middle, 0.0);
            if entry.said.is_empty() {
                return vec![(text(entry.first), room.x, room.w)];
            }
            let x = name_w + BETWEEN;
            vec![
                (text(entry.first), room.x, name_w),
                (text(entry.said), room.x + x, room.w - x),
            ]
        })
        .collect();
    let texts = || rows.iter().flatten().map(|(text, _, w)| (text, *w));
    let each = tall(
        theme,
        texts(),
        line_of(theme, style) * TALL_LINE,
        room.h / n,
    );
    if !texts().all(|(text, w)| fits(theme, text, w, each * AIRY)) {
        return None;
    }
    let mut out = Vec::new();
    for (i, row) in rows.into_iter().enumerate() {
        let y = room.y + each * i as f64;
        if i > 0 || !is_ruled {
            out.push(rule(room.x, y, room.w));
        }
        let boxes = row.into_iter().map(|(text, x, w)| {
            let place = Rect { x, y, w, h: each };
            Element::text_el(rounded(place), text)
        });
        out.extend(boxes);
    }
    out.push(rule(room.x, room.y + each * n, room.w));
    Some(out)
}

/// The words of each point in one text.
fn joined(entries: Vec<Entry>, valign: VAlign) -> Vec<Text> {
    let one = |entry: Entry| {
        let mut all = entry.first;
        if let (Some(name), false) = (all.last_mut(), entry.said.is_empty()) {
            name.space_after = Some(6.0);
        }
        all.extend(entry.said);
        words(all, valign.clone(), INSIDE)
    };
    entries.into_iter().map(one).collect()
}

/// Shapes in the quiet colour of the theme, each with its words.
fn filled(texts: Vec<Text>, first: Rect, (dx, dy): (f64, f64)) -> Vec<Element> {
    let field = |(i, text): (usize, Text)| {
        let i = i as f64;
        let mut base = rounded(Rect {
            x: first.x + dx * i,
            y: first.y + dy * i,
            ..first
        });
        base.style = Some(Style {
            fill: Some(Fill {
                color: "bg2".to_owned(),
                alpha: None,
                extra: Extra::new(),
            }),
            ..Style::default()
        });
        Element::shape(base, "rect", Some(text))
    };
    texts.into_iter().enumerate().map(field).collect()
}

/// Each point in a field, side by side while they are wide enough.
fn beside(theme: &Theme, entries: Vec<Entry>, _: &str, room: Rect) -> Option<Vec<Element>> {
    let n = entries.len() as f64;
    let texts = joined(entries, VAlign::Top);
    let body = theme.text_style("body").map_or(22.0, |s| s.size);
    let w = (room.w - BETWEEN * (n - 1.0)) / n;
    let h = (room.h * FIELDS).min(w * UPRIGHT);
    let wide = w >= points_to_units(body) * NARROW;
    let first = Rect { w, h, ..room };
    (wide && texts.iter().all(|t| fits(theme, t, w, h)))
        .then(|| filled(texts, first, (w + BETWEEN, 0.0)))
}

/// Each point in a flat field, one under the other.
fn stacked(theme: &Theme, entries: Vec<Entry>, style: &str, room: Rect) -> Option<Vec<Element>> {
    let n = entries.len() as f64;
    let gap = BETWEEN * 0.625;
    let is_named = entries.iter().any(|e| !e.said.is_empty());
    let usual = line_of(theme, style) * if is_named { TALL_LINE } else { TALL_FIELD };
    let mut texts = joined(entries, VAlign::Middle);
    for text in &mut texts {
        text.insets = Some(insets(INSIDE, 0.0, INSIDE, 0.0));
    }
    let share = (room.h - gap * (n - 1.0)) / n;
    let h = tall(theme, texts.iter().map(|t| (t, room.w)), usual, share);
    texts
        .iter()
        .all(|t| fits(theme, t, room.w, h * AIRY))
        .then(|| filled(texts, Rect { h, ..room }, (0.0, h + gap)))
}

/// A way to draw points: in the theme, their words, the style these are set in, and their room.
type Draw = fn(&Theme, Vec<Entry>, &str, Rect) -> Option<Vec<Element>>;

/// The points in the look asked for, in `room`, in the largest type that fits; none when they do not fit it, for a list
/// (which is one text box and nothing to draw) and in an earlier design, which has no such looks.
pub fn points(
    theme: &Theme,
    look: Points,
    paragraphs: &[Paragraph],
    room: Rect,
) -> Option<Vec<Element>> {
    let ways: &[Draw] = match look {
        Points::List => &[],
        Points::Lines => &[lines],
        Points::Fields => &[beside, stacked],
    };
    let is_new = theme.is_calm() && TRIED.iter().all(|(a, _)| theme.text_style(a).is_some());
    if !is_new || paragraphs.is_empty() {
        return None;
    }
    ways.iter()
        .flat_map(|draw| TRIED.iter().map(move |tried| (draw, *tried)))
        .find_map(|(draw, tried)| draw(theme, read(paragraphs, tried), tried.0, room))
}
