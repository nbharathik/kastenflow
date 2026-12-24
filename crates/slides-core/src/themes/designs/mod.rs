//! The designs a deck starts from. Each is a set of colours, a pair of typefaces, a grid and a few
//! choices about type; everything else follows, so every layout is good in every design. All are flat
//! colours, one accent and a lot of room. Most come light and dark: the same design for a bright room
//! and for a dark one.

mod colors;
mod grid;
mod looks;
mod slots;

use self::grid::{Grid, Rect};
use self::looks::{Looks, USUAL, styles};
use super::fonts;
use super::master::{logo_at, mark, running};
use crate::model::{Align, CALM, Colors, Element, Extra, Fonts, Highlight, Theme, VAlign};

/// What a design is made of besides its colours.
struct Design {
    fonts: Fonts,
    looks: Looks,
    grid: Grid,
    master: Vec<Element>,
}

impl Design {
    fn build(self, name: &str, colors: Colors) -> Theme {
        Theme {
            name: name.to_owned(),
            colors,
            fonts: self.fonts,
            text_styles: styles(&self.looks),
            layouts: self.grid.layouts(),
            master: self.master,
            dimmed_opacity: 0.25,
            highlight: Highlight {
                color: "accent1".to_owned(),
                width: 2.0,
                extra: Extra::new(),
            },
            new_slide_layout: None,
            parts: Some(CALM.to_owned()),
            extra: Extra::new(),
        }
    }
}

/// The grid most designs share: margins of 64, a title of two lines at the head of the slide.
fn usual() -> Grid {
    Grid {
        left: 64.0,
        right: 64.0,
        title: (64.0, 40.0, 832.0, 108.0),
        title_at: VAlign::Top,
        top: 164.0,
        bottom: 480.0,
        label: 34.0,
        content_left: 64.0,
        margin_notes: 0.0,
        cover: 304.0,
        cover_w: 760.0,
        bleed: true,
        under_title: Vec::new(),
        on_cover: Vec::new(),
    }
}

/// The line the number of a slide is set on, and the one under a rule, for a design that names the talk too.
const FOOT: f64 = 490.0;
const UNDER_RULE: f64 = 501.0;

/// The number of the slide, its last figure on the right margin.
fn number(right: f64) -> Element {
    number_on(FOOT, right)
}

fn number_on(line: f64, right: f64) -> Element {
    let at = (960.0 - right - 80.0 + 9.6, line, 80.0, 24.0);
    running("master-number", at, "slideNumber", "‹#›", Align::Right)
}

/// The name of the talk at the foot of a slide, on the left margin.
fn talk_name(left: f64) -> Element {
    let at = (left - 9.6, UNDER_RULE, 420.0, 24.0);
    running("master-talk", at, "deckTitle", "", Align::Left)
}

/// A thin line. A line this thin is drawn as a flat shape, which looks the same everywhere.
fn rule(id: &str, at: Rect, color: &str, alpha: Option<f64>) -> Element {
    mark(id, at, color, alpha)
}

/// White, Inter, a clear blue and nothing else: the one a new deck starts with.
fn plain() -> Design {
    Design {
        fonts: fonts::set("Inter", "Inter", "Roboto Mono"),
        looks: USUAL,
        grid: usual(),
        master: vec![number(64.0)],
    }
}

pub fn light() -> Theme {
    plain().build("Light", colors::white())
}

pub fn dark() -> Theme {
    plain().build("Dark", colors::night())
}

/// A serif for the headings on warm paper, like a well-made book.
fn book() -> Design {
    Design {
        fonts: fonts::set("Cambria", "Lato", "Roboto Mono"),
        looks: Looks {
            title: 36.0,
            display: 52.0,
            weight: None,
            quote_italic: true,
            ..USUAL
        },
        grid: Grid {
            left: 72.0,
            right: 72.0,
            title: (72.0, 42.0, 816.0, 114.0),
            top: 172.0,
            content_left: 72.0,
            cover_w: 720.0,
            ..usual()
        },
        master: vec![number(72.0)],
    }
}

pub(super) fn warm_paper() -> Theme {
    book().build("Warm Paper", colors::paper())
}

pub(super) fn warm_paper_dark() -> Theme {
    book().build("Warm Paper Dark", colors::paper_dark())
}

/// Dark blue titles over a thin rule, in Calibri: what a good firm has used for years.
fn classic_design() -> Design {
    let line = |id: &str, y: f64, w: f64| rule(id, (64.0, y, w, 1.0), "accent1", None);
    Design {
        fonts: fonts::set("Calibri", "Calibri", "Courier New"),
        looks: Looks {
            title: 36.0,
            display: 50.0,
            weight: Some(700.0),
            title_color: "accent1",
            quote_italic: true,
            ..USUAL
        },
        grid: Grid {
            title: (64.0, 30.0, 832.0, 108.0),
            title_at: VAlign::Bottom,
            top: 170.0,
            bleed: false,
            under_title: vec![line("rule-title", 144.0, 832.0)],
            on_cover: vec![line("rule-cover", 312.0, 832.0)],
            ..usual()
        },
        master: vec![number(64.0)],
    }
}

pub(super) fn classic() -> Theme {
    classic_design().build("Classic", colors::navy())
}

pub(super) fn classic_dark() -> Theme {
    classic_design().build("Classic Dark", colors::navy_dark())
}

/// A thesis defence: the section named at the head, the talk and the page at the foot, Times over Arial.
fn thesis() -> Design {
    let section = running(
        "master-section",
        (54.4, 24.0, 600.0, 24.0),
        "sectionTitle",
        "",
        Align::Left,
    );
    Design {
        fonts: fonts::set("Times New Roman", "Arial", "Courier New"),
        looks: Looks {
            title: 34.0,
            display: 46.0,
            body: 20.0,
            weight: Some(700.0),
            quote_italic: true,
            ..USUAL
        },
        grid: Grid {
            title: (64.0, 56.0, 832.0, 108.0),
            top: 176.0,
            bottom: 474.0,
            bleed: false,
            ..usual()
        },
        master: vec![
            section,
            rule(
                "master-rule",
                (64.0, 493.0, 832.0, 0.75),
                "text2",
                Some(0.45),
            ),
            talk_name(64.0),
            number_on(UNDER_RULE, 64.0),
        ],
    }
}

pub(super) fn academic() -> Theme {
    thesis().build("Academic", colors::thesis())
}

pub(super) fn academic_dark() -> Theme {
    thesis().build("Academic Dark", colors::thesis_dark())
}

/// A lecture: a place for the university's logo, and a wide margin beside the text to write in, by
/// hand on the printed slide or with the pen while presenting.
fn teaching() -> Design {
    Design {
        fonts: fonts::set("Lato", "Lato", "Roboto Mono"),
        looks: Looks {
            title: 34.0,
            weight: Some(700.0),
            ..USUAL
        },
        grid: Grid {
            title: (64.0, 40.0, 680.0, 108.0),
            margin_notes: 264.0,
            bleed: false,
            ..usual()
        },
        master: vec![logo_at((784.0, 40.0, 112.0, 44.0)), number(64.0)],
    }
}

/// The line between the text of a lecture's slide and the margin for notes.
fn notes_line(mut theme: Theme) -> Theme {
    let line = rule(
        "rule-notes",
        (656.0, 170.0, 0.75, 310.0),
        "text2",
        Some(0.45),
    );
    for layout in &mut theme.layouts {
        if matches!(layout.name.as_str(), "title-body" | "agenda") {
            layout.elements.push(line.clone());
        }
    }
    theme
}

pub(super) fn lecture() -> Theme {
    notes_line(teaching().build("Lecture", colors::lecture()))
}

pub(super) fn lecture_dark() -> Theme {
    notes_line(teaching().build("Lecture Dark", colors::lecture_dark()))
}

/// For a stage: very large type, few words, one strong red.
fn stage() -> Design {
    Design {
        fonts: fonts::set("Roboto", "Roboto", "Roboto Mono"),
        looks: Looks {
            title: 36.0,
            display: 66.0,
            body: 25.0,
            weight: Some(700.0),
            number: 180.0,
            ..USUAL
        },
        grid: Grid {
            title: (64.0, 40.0, 832.0, 116.0),
            top: 172.0,
            label: 39.0,
            cover: 330.0,
            cover_w: 832.0,
            ..usual()
        },
        master: vec![number(64.0)],
    }
}

pub(super) fn bold() -> Theme {
    stage().build("Bold", colors::stage())
}

pub(super) fn bold_dark() -> Theme {
    stage().build("Bold Dark", colors::stage_dark())
}

/// To be read on paper, not from a screen across a room: smaller type and more of it on a page.
pub(super) fn report() -> Theme {
    let line = |id: &str, y: f64| rule(id, (56.0, y, 848.0, 0.75), "text2", Some(0.45));
    Design {
        fonts: fonts::set("Cambria", "Calibri", "Courier New"),
        looks: Looks {
            title: 28.0,
            display: 44.0,
            body: 18.0,
            weight: Some(700.0),
            quote_italic: true,
            number: 96.0,
            ..USUAL
        },
        grid: Grid {
            left: 56.0,
            right: 56.0,
            title: (56.0, 36.0, 848.0, 90.0),
            top: 138.0,
            content_left: 56.0,
            bottom: 476.0,
            bleed: false,
            ..usual()
        },
        master: vec![
            line("master-rule", 493.0),
            talk_name(56.0),
            number_on(UNDER_RULE, 56.0),
        ],
    }
    .build("Report", colors::report())
}

/// The title in a column of its own at the left, the matter beside it.
fn columns() -> Design {
    Design {
        fonts: fonts::set("Inter", "Lato", "Roboto Mono"),
        looks: Looks {
            title: 28.0,
            ..USUAL
        },
        grid: Grid {
            title: (64.0, 56.0, 264.0, 300.0),
            top: 56.0,
            content_left: 368.0,
            ..usual()
        },
        master: vec![number(64.0)],
    }
}

pub(super) fn modern() -> Theme {
    columns().build("Modern", colors::green())
}

pub(super) fn modern_dark() -> Theme {
    columns().build("Modern Dark", colors::green_dark())
}

/// Wide margins, regular weights and a vermilion used once: as little as a slide can do with.
fn quiet() -> Design {
    Design {
        fonts: fonts::set("Lato", "Lato", "Roboto Mono"),
        looks: Looks {
            title: 36.0,
            display: 54.0,
            weight: None,
            ..USUAL
        },
        grid: Grid {
            left: 112.0,
            right: 112.0,
            title: (112.0, 56.0, 736.0, 114.0),
            top: 186.0,
            content_left: 112.0,
            cover_w: 736.0,
            ..usual()
        },
        master: vec![number(112.0)],
    }
}

pub(super) fn minimal() -> Theme {
    quiet().build("Minimal", colors::vermilion())
}

pub(super) fn minimal_dark() -> Theme {
    quiet().build("Minimal Dark", colors::vermilion_dark())
}
