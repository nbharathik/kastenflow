//! The pen a part is drawn with: words in the theme's styles, thin lines, dots and picture slots, all
//! placed from the top left of the part's own room.

use crate::composites::insets;
use crate::model::{
    Base, Element, Extra, Fill, ImageEl, Insets, LineEl, ListKind, Paragraph, Run, Stroke, Style,
    Text, TextFit, Theme, VAlign,
};
use crate::resolve::Rect;
use crate::text_fit::needed_height;

/// The part of a theme's type a piece of text is set in.
#[derive(Clone, Copy)]
pub(super) enum Type {
    /// A heading over words.
    Label,
    /// Words under a heading.
    Small,
    Body,
    Agenda,
    /// A line that carries the slide.
    Lead,
    Quote,
    /// Who said it.
    Source,
    Number,
    /// The figure at the head of a step.
    Count,
}

pub(super) struct Pen<'a> {
    theme: &'a Theme,
    /// The room, from its own corner.
    pub w: f64,
    pub h: f64,
    at: (f64, f64),
    out: Vec<Element>,
}

/// Words that end above this share of their room are little.
const LITTLE: f64 = 0.45;

/// How far down one thing alone in its room begins, of the `free` height it leaves: a little above the middle.
pub(super) fn low(free: f64) -> f64 {
    (free * 0.42).max(0.0).round()
}

/// A box without space around its words, so they stand exactly on the grid.
fn flush() -> Insets {
    insets(0.0, 0.0, 0.0, 0.0)
}

impl<'a> Pen<'a> {
    pub fn new(theme: &'a Theme, rect: Rect) -> Pen<'a> {
        Pen {
            theme,
            w: rect.w,
            h: rect.h,
            at: (rect.x, rect.y),
            out: Vec::new(),
        }
    }

    pub fn finish(self) -> Vec<Element> {
        self.out
    }

    /// Moves everything down when the words take little of the room, so that they stand near its middle and the lower
    /// half of the slide is not empty.
    pub fn settle(&mut self) {
        let top = self.at.1;
        let ends = self.out.iter().filter_map(|e| {
            let (Element::Text(t), (_, y, w, _)) = (e, e.base().rect()?) else {
                return None;
            };
            let style = t.text.paragraphs.first()?.style.as_deref()?;
            Some(y - top + needed_height(self.theme, style, &t.text, w))
        });
        let ends = ends.fold(0.0, f64::max);
        if ends >= self.h * LITTLE {
            return;
        }
        let by = low(self.h - ends);
        for base in self.out.iter_mut().map(Element::base_mut) {
            let (Some(y), Some(h)) = (base.y, base.h) else {
                continue;
            };
            let foot = top + self.h;
            // Whole hundredths, so it is read as it was saved.
            base.y = Some(((y + by) * 100.0).round() / 100.0);
            base.h = Some((h.min(foot - y - by).max(0.0) * 100.0).round() / 100.0);
        }
    }

    fn base(&self, x: f64, y: f64, w: f64, h: f64) -> Base {
        let round = |v: f64| (v * 100.0).round() / 100.0;
        Base::new("").place(
            round(self.at.0 + x),
            round(self.at.1 + y),
            round(w),
            round(h.max(1.0)),
        )
    }

    /// The style of a kind of words and the look its runs add. A theme that lacks the style gets the
    /// body's at a size of its own.
    fn look(&self, kind: Type) -> (&'static str, Run) {
        let plain = Run::plain("");
        let body = self
            .theme
            .text_style("body")
            .map_or(22.0, |style| style.size);
        let sized = |share: f64| Run {
            size: Some((body * share).round()),
            ..Run::plain("")
        };
        let bold = |run: Run| Run { bold: true, ..run };
        let has = |name: &str| self.theme.is_calm() && self.theme.text_style(name).is_some();
        match kind {
            Type::Label if has("label") => ("label", plain),
            Type::Label => ("body", bold(sized(0.9))),
            Type::Small if has("small") => ("small", plain),
            Type::Small => ("body", sized(0.8)),
            Type::Body => ("body", plain),
            Type::Agenda if has("agenda") => ("agenda", plain),
            Type::Agenda => ("body", sized(1.1)),
            Type::Lead if has("lead") => ("lead", plain),
            Type::Lead => ("body", sized(1.1)),
            Type::Quote => ("quote", plain),
            Type::Source => ("subtitle", plain),
            Type::Number => ("big-number", plain),
            Type::Count => (
                "title",
                Run {
                    color: Some("accent1".to_owned()),
                    ..plain
                },
            ),
        }
    }

    /// The height a line of `kind` takes, for placing what comes under it.
    pub fn line(&self, kind: Type) -> f64 {
        let (name, look) = self.look(kind);
        let style = self.theme.text_style(name);
        let size = look.size.or(style.map(|s| s.size)).unwrap_or(22.0);
        let spacing = style.and_then(|s| s.line_spacing).unwrap_or(1.2);
        crate::units::points_to_units(size) * spacing
    }

    /// Words, a paragraph for each line of `words`.
    pub fn words(&mut self, kind: Type, words: &str, (x, y, w, h): (f64, f64, f64, f64)) {
        self.set(kind, words, None, (x, y, w, h));
    }

    /// The same as a list.
    pub fn list(
        &mut self,
        kind: Type,
        words: &str,
        list: ListKind,
        (x, y, w, h): (f64, f64, f64, f64),
    ) {
        self.set(kind, words, Some(list), (x, y, w, h));
    }

    fn set(
        &mut self,
        kind: Type,
        words: &str,
        list: Option<ListKind>,
        (x, y, w, h): (f64, f64, f64, f64),
    ) {
        let (style, look) = self.look(kind);
        let paragraphs = words
            .lines()
            .map(|line| Paragraph {
                runs: vec![Run {
                    t: line.to_owned(),
                    ..look.clone()
                }],
                style: Some(style.to_owned()),
                list: list.clone(),
                ..Paragraph::plain("")
            })
            .collect();
        let text = Text {
            valign: Some(VAlign::Top),
            insets: Some(flush()),
            fit: Some(TextFit::Shrink),
            ..Text::from_paragraphs(paragraphs)
        };
        let base = self.base(x, y, w, h);
        self.out.push(Element::text_el(base, text));
    }

    /// A thin line, across or down.
    pub fn rule(&mut self, (x, y): (f64, f64), (dx, dy): (f64, f64)) {
        let mut base = self.base(x, y, dx, dy);
        // A line is as thin as it is long: it has no least height of its own.
        base.h = Some((dy * 100.0).round() / 100.0);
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
        self.out.push(Element::Line(LineEl {
            base,
            route: None,
            extra: Extra::new(),
        }));
    }

    /// A small solid dot whose middle is at `x`, `y`.
    pub fn dot(&mut self, x: f64, y: f64, size: f64) {
        let mut base = self.base(x - size / 2.0, y - size / 2.0, size, size);
        base.style = Some(Style {
            fill: Some(Fill {
                color: "accent1".to_owned(),
                alpha: None,
                extra: Extra::new(),
            }),
            ..Style::default()
        });
        self.out.push(Element::shape(base, "ellipse", None));
    }

    /// A place for a picture.
    pub fn picture(&mut self, alt: &str, (x, y, w, h): (f64, f64, f64, f64)) {
        let mut base = self.base(x, y, w, h);
        base.alt = Some(alt.to_owned());
        self.out.push(Element::Image(ImageEl::slot(base)));
    }
}
