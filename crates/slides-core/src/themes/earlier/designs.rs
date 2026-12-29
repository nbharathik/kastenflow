//! Pitch and Dark Studio. Each is drawn for a 960 by 540 slide with flat colours only: a palette, a
//! pair of typefaces the editor bundles, a master of stripes and marks, the room a layout leaves for
//! them, and the sizes of the type.

use super::layouts::{Frame, twelve};
use super::styles::{Type, text_styles_of};
use crate::model::{Colors, Element, Extra, Fonts, Highlight, Layout, Theme};
use crate::themes::master::{mark, slide_number_at};
use crate::themes::{fonts, palette};

/// What a designed theme is made of.
struct Design {
    name: &'static str,
    colors: Colors,
    fonts: Fonts,
    frame: Frame,
    kind: Type,
    master: Vec<Element>,
}

impl Design {
    fn build(self) -> Theme {
        let layouts: Vec<Layout> = twelve(&self.frame);
        Theme {
            name: self.name.to_owned(),
            colors: self.colors,
            fonts: self.fonts,
            text_styles: text_styles_of(&self.kind),
            layouts,
            master: self.master,
            dimmed_opacity: 0.25,
            highlight: Highlight {
                color: "accent1".to_owned(),
                width: 2.0,
                extra: Extra::new(),
            },
            new_slide_layout: None,
            parts: None,
            extra: Extra::new(),
        }
    }
}

/// Type that is not the classic four's: the sizes that follow, bold or italic as given.
fn kind(title: f64, display: f64, subtitle: f64, body: f64, big_number: f64, quote: f64) -> Type {
    Type {
        title,
        title_bold: true,
        display,
        display_bold: true,
        subtitle,
        body,
        big_number,
        big_number_bold: true,
        quote,
        quote_italic: true,
    }
}

/// Midnight blue with an amber stripe down the right edge.
pub fn pitch() -> Theme {
    Design {
        name: "Pitch",
        colors: palette::pitch(),
        fonts: fonts::roboto_lato(),
        frame: Frame {
            left: 64.0,
            right: 96.0,
            top: 28.0,
            title_h: 112.0,
            gap: 12.0,
            bottom: 492.0,
            mid: 272.0,
        },
        kind: kind(38.0, 50.0, 22.0, 22.0, 120.0, 34.0),
        master: vec![
            mark("master-stripe", (936.0, 0.0, 24.0, 540.0), "accent1", None),
            mark(
                "master-stripe-foot",
                (936.0, 492.0, 24.0, 48.0),
                "accent4",
                None,
            ),
            slide_number_at(840.0, 500.0),
        ],
    }
    .build()
}

/// Near-black with cyan corner marks, like the frame of a viewfinder.
pub fn dark_studio() -> Theme {
    let corner = |id: &str, rect| mark(id, rect, "accent1", None);
    Design {
        name: "Dark Studio",
        colors: palette::dark_studio(),
        fonts: fonts::sans(),
        frame: Frame {
            left: 72.0,
            right: 72.0,
            top: 36.0,
            title_h: 108.0,
            gap: 10.0,
            bottom: 488.0,
            mid: 272.0,
        },
        kind: kind(36.0, 48.0, 20.0, 22.0, 112.0, 32.0),
        master: vec![
            corner("master-corner-tr-h", (900.0, 32.0, 28.0, 2.0)),
            corner("master-corner-tr-v", (926.0, 32.0, 2.0, 28.0)),
            corner("master-corner-bl-h", (32.0, 506.0, 28.0, 2.0)),
            corner("master-corner-bl-v", (32.0, 480.0, 2.0, 28.0)),
            slide_number_at(860.0, 500.0),
        ],
    }
    .build()
}
