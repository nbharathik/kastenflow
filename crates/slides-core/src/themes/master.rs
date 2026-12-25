//! The elements a theme draws on every slide, under the slide's own: the number of the slide, the
//! words that run along its edges, a place for a logo, and thin rules.

use crate::model::{Align, Base, Element, Extra, Fill, ImageEl, Paragraph, Run, Style, Text};

/// Where a logo goes. It is empty because the deck's owner brings the image; the theme ships none.
pub(super) fn logo_at((x, y, w, h): (f64, f64, f64, f64)) -> Element {
    let mut base = Base::new("master-logo").place(x, y, w, h);
    base.alt = Some("Logo".to_owned());
    Element::Image(ImageEl {
        base,
        src: String::new(),
        crop: None,
        mask: None,
        extra: Extra::new(),
    })
}

/// A line of small quiet words along an edge of the slide that stands for a field: the number of the
/// slide, the name of the deck, the name of the section. `sample` is what a build that does not know
/// the field shows in its place.
pub(super) fn running(
    id: &str,
    (x, y, w, h): (f64, f64, f64, f64),
    field: &str,
    sample: &str,
    align: Align,
) -> Element {
    let paragraph = Paragraph {
        runs: vec![Run {
            field: Some(field.to_owned()),
            ..Run::plain(sample)
        }],
        align: Some(align),
        style: Some("running".to_owned()),
        ..Paragraph::plain("")
    };
    Element::text_el(
        Base::new(id).place(x, y, w, h),
        Text::from_paragraphs(vec![paragraph]),
    )
}

/// The number of the slide in a box 80 by 24 units whose top left is at `x`, `y`.
pub(super) fn slide_number_at(x: f64, y: f64) -> Element {
    let run = Run {
        field: Some("slideNumber".to_owned()),
        ..Run::plain("‹#›")
    };
    let paragraph = Paragraph {
        runs: vec![run],
        align: Some(Align::Right),
        style: Some("caption".to_owned()),
        ..Paragraph::plain("")
    };
    Element::text_el(
        Base::new("master-number").place(x, y, 80.0, 24.0),
        Text::from_paragraphs(vec![paragraph]),
    )
}

/// A flat rectangle in a theme colour, without an outline: the stripes, bars and marks that give a
/// theme its look. `alpha` lets the paper show through, for a line that should be quiet.
pub(super) fn mark(
    id: &str,
    (x, y, w, h): (f64, f64, f64, f64),
    color: &str,
    alpha: Option<f64>,
) -> Element {
    let mut base = Base::new(id).place(x, y, w, h);
    base.style = Some(Style {
        fill: Some(Fill {
            color: color.to_owned(),
            alpha,
            extra: Extra::new(),
        }),
        ..Style::default()
    });
    Element::shape(base, "rect", None)
}
