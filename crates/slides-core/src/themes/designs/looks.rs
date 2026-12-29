//! The type of a design: its text styles, from the few choices a design makes. Colours are tokens and
//! fonts are roles, so a deck that changes its accent or its fonts restyles every word with it.

use std::collections::BTreeMap;

use crate::model::TextStyle;

/// What a design chooses about its type.
#[derive(Clone, Copy)]
pub(super) struct Looks {
    /// Points: the title of a slide, the title on the first slide and on a section, and the text.
    pub title: f64,
    pub display: f64,
    pub body: f64,
    /// How heavy headings are; `None` sets them in the regular weight.
    pub weight: Option<f64>,
    /// The colour of titles.
    pub title_color: &'static str,
    /// Quotations lean, as a book sets them; a sans design keeps them upright.
    pub quote_italic: bool,
    /// One figure on a slide of its own.
    pub number: f64,
}

/// The type most designs share: 34 over 22 points.
pub(super) const USUAL: Looks = Looks {
    title: 34.0,
    display: 48.0,
    body: 22.0,
    weight: Some(600.0),
    title_color: "text1",
    quote_italic: false,
    number: 120.0,
};

/// Every heading's letters stand a little closer as they get larger.
fn heading(size: f64, looks: &Looks, color: &str) -> TextStyle {
    TextStyle {
        bold: looks.weight.is_some(),
        weight: looks.weight.filter(|w| *w != 700.0),
        tracking: Some(if size >= 60.0 {
            -0.025
        } else if size >= 40.0 {
            -0.018
        } else {
            -0.01
        }),
        line_spacing: Some(1.12),
        min_size: Some((size * 0.72).round()),
        ..TextStyle::new(size, color, "heading")
    }
}

/// Words in lines: open enough to find the next line, with the space between points and not in them.
fn reading(size: f64, color: &str, space_after: f64, least: f64) -> TextStyle {
    TextStyle {
        line_spacing: Some(1.32),
        space_after: Some(space_after),
        min_size: Some(least.min(size)),
        ..TextStyle::new(size, color, "body")
    }
}

/// A list's marker: small, and quieter than the words.
fn listed(style: TextStyle) -> TextStyle {
    TextStyle {
        bullet_size: Some(0.55),
        bullet_color: Some("text2".to_owned()),
        ..style
    }
}

/// The text styles of a design.
pub(super) fn styles(looks: &Looks) -> BTreeMap<String, TextStyle> {
    let body = looks.body;
    let second = (body * 0.82).round();
    let text = TextStyle {
        levels: vec![second, (body * 0.73).round().max(14.0)],
        ..listed(reading(body, "text1", (body * 0.42).round(), 16.0))
    };
    let table = (body * 0.77).round().clamp(14.0, 20.0);
    [
        ("title", heading(looks.title, looks, looks.title_color)),
        ("display", heading(looks.display, looks, looks.title_color)),
        (
            "subtitle",
            reading((body * 0.95).round(), "text2", 0.0, 16.0),
        ),
        // One line that carries a slide: what a picture or a figure says.
        ("lead", reading((body * 1.2).round(), "text1", 0.0, 16.0)),
        // Words that stand under a heading of their own, as in a step or a date.
        ("small", listed(reading(second, "text1", 4.0, 14.0))),
        // The parts of a talk, each with room around it.
        (
            "agenda",
            listed(reading(
                (body * 1.1).round(),
                "text1",
                (body * 0.7).round(),
                16.0,
            )),
        ),
        // The heading over a column or a part.
        (
            "label",
            TextStyle {
                bold: true,
                weight: looks.weight.or(Some(600.0)).filter(|w| *w != 700.0),
                line_spacing: Some(1.25),
                min_size: Some(16.0_f64.min((body * 0.9).round())),
                ..TextStyle::new((body * 0.9).round(), "text1", "body")
            },
        ),
        ("body", text),
        (
            "table",
            TextStyle {
                line_spacing: Some(1.2),
                tabular: true,
                ..TextStyle::new(table, "text1", "body")
            },
        ),
        (
            "caption",
            TextStyle {
                line_spacing: Some(1.35),
                min_size: Some(12.0),
                tabular: true,
                ..TextStyle::new(14.0, "text2", "body")
            },
        ),
        (
            "reference",
            TextStyle {
                space_after: Some(8.0),
                ..listed(reading(16.0, "text1", 8.0, 12.0))
            },
        ),
        ("citation", TextStyle::new(12.0, "text2", "body")),
        (
            "running",
            TextStyle {
                tabular: true,
                ..TextStyle::new(12.0, "text2", "body")
            },
        ),
        (
            "code",
            TextStyle {
                line_spacing: Some(1.4),
                min_size: Some(12.0),
                ..TextStyle::new(16.0, "text1", "code")
            },
        ),
        (
            "big-number",
            TextStyle {
                line_spacing: Some(1.0),
                min_size: Some(48.0),
                tabular: false,
                ..heading(looks.number, looks, "accent1")
            },
        ),
        (
            "quote",
            TextStyle {
                bold: false,
                weight: None,
                italic: looks.quote_italic,
                line_spacing: Some(1.3),
                min_size: Some(22.0),
                ..heading((looks.title * 0.97).round(), looks, "text1")
            },
        ),
    ]
    .into_iter()
    .map(|(name, style)| (name.to_owned(), style))
    .collect()
}
