//! The layouts of the designs, worked out from one grid.
//!
//! Everything that begins a line stands on the same edge: a title, the words under it, a picture, a
//! table. A text box keeps a little space between its edge and its words, so a slot for words is
//! placed that much further out and the words themselves are on the line. Words stand at the top of
//! their room and a slide fills from there, so the eye finds the first word in the same place on every
//! slide.

use super::slots::{Slot, bare, bullets, ground, layout, picture, slot};
use crate::model::{Element, Layout, ListKind, PlaceholderDef, VAlign};
use crate::units::{SLIDE_HEIGHT, SLIDE_WIDTH};

/// A box: x, y, width and height in slide units.
pub(super) type Rect = (f64, f64, f64, f64);

/// How far the top of a line's letters is under the top of the line: a picture beside words starts here.
const LETTERS: f64 = 8.0;
/// Space between two columns.
const GUTTER: f64 = 48.0;
/// Where a picture that runs off the slide begins, on a layout that shares the slide with words.
const HALF: f64 = 496.0;

/// Where a design lets words and pictures go, in slide units.
pub(super) struct Grid {
    pub left: f64,
    pub right: f64,
    /// The room of a title's words on a slide with something under it.
    pub title: Rect,
    /// Whether that title stands on the foot of its room, over a rule, or at the head of it.
    pub title_at: VAlign,
    /// Where the words under a title start, and where everything ends.
    pub top: f64,
    pub bottom: f64,
    /// The room for one line of a heading over a column.
    pub label: f64,
    /// Where the words under a title start from the left: further in than the title when it has a column of its own.
    pub content_left: f64,
    /// Space kept free at the right of running text, for notes by hand.
    pub margin_notes: f64,
    /// The line a cover's title stands on, and how wide it may be.
    pub cover: f64,
    pub cover_w: f64,
    /// Whether a picture beside words runs to the edges of the slide.
    pub bleed: bool,
    /// Drawn on every slide that has a title over something, under it: a rule.
    pub under_title: Vec<Element>,
    /// Drawn on the slides that open the talk and its parts.
    pub on_cover: Vec<Element>,
}

const TITLE: Slot = Slot(
    "title",
    "title",
    "Click to add the one thing this slide says",
);

impl Grid {
    fn width(&self) -> f64 {
        SLIDE_WIDTH - self.left - self.right
    }

    /// The room under a title, for words.
    fn words(&self) -> Rect {
        let w = SLIDE_WIDTH - self.right - self.content_left;
        (self.content_left, self.top, w, self.bottom - self.top)
    }

    /// The room under a title for something with an edge of its own: it starts where the letters would.
    fn thing(&self) -> Rect {
        let (x, y, w, h) = self.words();
        (x, y + LETTERS, w, h - LETTERS)
    }

    fn title(&self) -> PlaceholderDef {
        slot(&TITLE, self.title, self.title_at.clone())
    }

    /// The left and the right half of `(x, y, w, h)`.
    fn halves((x, y, w, h): Rect) -> (Rect, Rect) {
        let half = (w - GUTTER) / 2.0;
        ((x, y, half, h), (x + half + GUTTER, y, half, h))
    }

    fn with_rule(&self, name: &str, label: &str, slots: Vec<PlaceholderDef>) -> Layout {
        Layout {
            elements: self.under_title.clone(),
            ..layout(name, label, slots)
        }
    }

    /// The layouts, in the order a picker lists them.
    pub(super) fn layouts(&self) -> Vec<Layout> {
        vec![
            self.cover(
                "title",
                "Title",
                Slot("title", "display", "Click to add the title of the talk"),
                Slot(
                    "subtitle",
                    "subtitle",
                    "Click to add your name, the place and the date",
                ),
            ),
            // A part of the talk begins on the design's second ground, so it is not taken for the first slide.
            Layout {
                background: Some(ground("bg2")),
                ..self.cover(
                    "section",
                    "Section",
                    Slot("title", "display", "Click to add the name of this part"),
                    Slot(
                        "subtitle",
                        "subtitle",
                        "Click to add one line on what it is about",
                    ),
                )
            },
            self.agenda(),
            self.title_body(),
            self.title_only(),
            self.two_columns(),
            self.comparison(),
            self.beside("title-image", "Picture right", true),
            self.beside("image-left", "Picture left", false),
            image_full(self),
            self.image_caption(),
            self.table(),
            self.chart(),
            self.big_number(),
            self.quote(),
            self.code(),
            self.references(),
            self.cover(
                "thanks",
                "Thanks",
                Slot("title", "display", "Click to add a word of thanks"),
                Slot("subtitle", "subtitle", "Click to add how to reach you"),
            ),
            layout("blank", "Blank", vec![]),
        ]
    }

    /// A large title and a line under it. The title stands on a line and grows upward from it, so the
    /// line under it is always in the same place.
    fn cover(&self, name: &str, label: &str, title: Slot, under: Slot) -> Layout {
        // Two lines of the largest title a design sets, 66 points.
        let title_h = 212.0;
        let title_at = (self.left, self.cover - title_h, self.cover_w, title_h);
        let under_at = (self.left, self.cover + 20.0, self.cover_w.min(640.0), 84.0);
        Layout {
            hide_master: true,
            elements: self.on_cover.clone(),
            ..layout(
                name,
                label,
                vec![
                    slot(&title, title_at, VAlign::Bottom),
                    slot(&under, under_at, VAlign::Top),
                ],
            )
        }
    }

    /// Running text, short of the room for notes when a design keeps one.
    fn text_room(&self) -> Rect {
        let (x, y, w, h) = self.words();
        (x, y, w - self.margin_notes, h)
    }

    fn agenda(&self) -> Layout {
        let (x, y, w, h) = self.text_room();
        let parts = PlaceholderDef {
            list: Some(ListKind::Number),
            ..slot(
                &Slot(
                    "body",
                    "agenda",
                    "Click to add the parts of the talk, one on each line",
                ),
                (x, y, w.min(640.0), h),
                VAlign::Top,
            )
        };
        self.with_rule("agenda", "Agenda", vec![self.title(), parts])
    }

    fn title_body(&self) -> Layout {
        let body = bullets(
            "body",
            "Click to add three or four short points",
            self.text_room(),
        );
        self.with_rule("title-body", "Text", vec![self.title(), body])
    }

    fn title_only(&self) -> Layout {
        self.with_rule("title-only", "Title only", vec![self.title()])
    }

    fn two_columns(&self) -> Layout {
        let (left, right) = Self::halves(self.words());
        self.with_rule(
            "two-columns",
            "Two columns",
            vec![
                self.title(),
                bullets("body", "Click to add the first column", left),
                bullets("body2", "Click to add the second column", right),
            ],
        )
    }

    /// Two columns, each with a heading over its text.
    fn comparison(&self) -> Layout {
        let (x, y, w, h) = self.words();
        let (label, label2) = Self::halves((x, y, w, self.label));
        let under = self.label + 10.0;
        let (body, body2) = Self::halves((x, y + under, w, h - under));
        self.with_rule(
            "comparison",
            "Comparison",
            vec![
                self.title(),
                slot(
                    &Slot("label", "label", "Click to name the first"),
                    label,
                    VAlign::Top,
                ),
                slot(
                    &Slot("label2", "label", "Click to name the second"),
                    label2,
                    VAlign::Top,
                ),
                bullets("body", "Click to add what speaks for it", body),
                bullets("body2", "Click to add what speaks for it", body2),
            ],
        )
    }

    /// Words beside a picture. In a design whose pictures run off the slide the words have the other
    /// half to themselves, title and all; in the others the picture stands under the title.
    fn beside(&self, name: &str, label: &str, right: bool) -> Layout {
        let points = "Click to add what to see in the picture";
        if !self.bleed {
            let (left_half, right_half) = Self::halves(self.words());
            let (left_thing, right_thing) = Self::halves(self.thing());
            let (words, picture_at) = if right {
                (left_half, right_thing)
            } else {
                (right_half, left_thing)
            };
            let slots = vec![
                self.title(),
                bullets("body", points, words),
                picture(picture_at),
            ];
            return self.with_rule(name, label, slots);
        }
        let wide = SLIDE_WIDTH - HALF;
        let edge = 48.0;
        let (x, picture_x) = if right {
            (self.left, HALF)
        } else {
            (wide + edge, 0.0)
        };
        let w = HALF - self.left - edge;
        let (_, title_y, _, _) = self.title;
        // Half as wide, so a title takes three lines where it took two.
        let title_h = 154.0;
        let body_y = title_y + title_h + 10.0;
        Layout {
            hide_master: right,
            ..layout(
                name,
                label,
                vec![
                    slot(&TITLE, (x, title_y, w, title_h), VAlign::Top),
                    bullets("body", points, (x, body_y, w, self.bottom - body_y)),
                    picture((picture_x, 0.0, wide, SLIDE_HEIGHT)),
                ],
            )
        }
    }

    /// A picture as large as the margins allow, with a line or two under it.
    fn image_caption(&self) -> Layout {
        let strip = 44.0;
        // Under the logo, in the design that has a place for one.
        let y = if self.margin_notes > 0.0 {
            100.0
        } else {
            self.title.1
        };
        let strip_y = self.bottom - strip;
        layout(
            "image-caption",
            "Picture with caption",
            vec![
                picture((self.left, y, self.width(), strip_y - 12.0 - y)),
                slot(
                    &Slot(
                        "caption",
                        "caption",
                        "Click to add what the picture shows and who made it",
                    ),
                    (self.left, strip_y, self.width(), strip),
                    VAlign::Top,
                ),
            ],
        )
    }

    /// The room for a table or a chart over a line that says where its figures are from.
    fn with_source(&self, role: Slot) -> (PlaceholderDef, PlaceholderDef) {
        let line = 38.0;
        let (x, y, w, h) = self.thing();
        let thing = PlaceholderDef {
            style: Some("body".to_owned()),
            ..bare(&role, (x, y, w, h - line - 6.0))
        };
        let from = Slot(
            "caption",
            "caption",
            "Click to add where the figures are from",
        );
        (
            thing,
            slot(&from, (x, self.bottom - line, w, line), VAlign::Top),
        )
    }

    fn table(&self) -> Layout {
        let (table, source) = self.with_source(Slot("table", "body", "Click to add a table"));
        self.with_rule("table", "Table", vec![self.title(), table, source])
    }

    fn chart(&self) -> Layout {
        let (chart, source) = self.with_source(Slot("chart", "body", "Click to add a chart"));
        let title = PlaceholderDef {
            prompt: "Click to add what the chart shows, in one sentence".to_owned(),
            ..self.title()
        };
        self.with_rule("chart", "Chart", vec![title, chart, source])
    }

    /// One figure, as large as it gets, and what it counts.
    fn big_number(&self) -> Layout {
        // Room for the largest number a design sets, 180 points, on one line, clear of a logo above it.
        let number_h = 256.0;
        let y = 348.0;
        layout(
            "big-number",
            "Big number",
            vec![
                slot(
                    &Slot("number", "big-number", "Click to add a number"),
                    (self.left, y - number_h, self.width(), number_h),
                    VAlign::Bottom,
                ),
                slot(
                    &Slot("label", "lead", "Click to add what it counts"),
                    (self.left, y + 10.0, self.width().min(640.0), 122.0),
                    VAlign::Top,
                ),
            ],
        )
    }

    /// A quotation with its source under it, narrower than a paragraph: a long line of large type is
    /// hard to follow.
    fn quote(&self) -> Layout {
        let y = 344.0;
        let h = 252.0;
        let w = self.width().min(720.0);
        layout(
            "quote",
            "Quote",
            vec![
                slot(
                    &Slot("quote", "quote", "Click to add the words"),
                    (self.left, y - h, w, h),
                    VAlign::Bottom,
                ),
                slot(
                    &Slot("caption", "subtitle", "Click to add who said it, and where"),
                    (self.left, y + 20.0, self.width(), 64.0),
                    VAlign::Top,
                ),
            ],
        )
    }

    fn code(&self) -> Layout {
        let code = slot(
            &Slot("code", "code", "Click to add code"),
            self.thing(),
            VAlign::Top,
        );
        self.with_rule("code", "Code", vec![self.title(), code])
    }

    fn references(&self) -> Layout {
        let works = Slot(
            "body",
            "reference",
            "Click to add the works you used, one on each line",
        );
        self.with_rule(
            "references",
            "References",
            vec![self.title(), slot(&works, self.words(), VAlign::Top)],
        )
    }
}

/// A picture across the whole slide, with one line under it.
fn image_full(grid: &Grid) -> Layout {
    let foot = 108.0;
    let picture_h = SLIDE_HEIGHT - foot;
    let made = layout(
        "image-full",
        "Full picture",
        vec![
            picture((0.0, 0.0, SLIDE_WIDTH, picture_h)),
            slot(
                &Slot("title", "lead", "Click to add one line about the picture"),
                (grid.left, picture_h + 16.0, grid.width() - 96.0, 62.0),
                VAlign::Top,
            ),
        ],
    );
    // The foot is the picture's: nothing the design draws on every slide fits beside its line.
    Layout {
        hide_master: true,
        ..made
    }
}
