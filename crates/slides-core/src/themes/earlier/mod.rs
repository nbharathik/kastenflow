//! The themes of earlier versions that have no successor among the designs: Serif, Pitch and Dark
//! Studio. They are kept as they were, for whoever has grown fond of one. A deck made with any
//! earlier theme carries its own copy and never asks here.

mod designs;
mod layouts;
mod styles;

pub use designs::{dark_studio, pitch};
pub(super) use styles::text_styles;

use super::master::slide_number_at;
use super::{fonts, palette};
use crate::model::{Colors, Extra, Fonts, Highlight, Theme};

/// Warm paper and serif headings, set in the fonts PowerPoint ships with.
pub(super) fn serif() -> Theme {
    plain("Serif", palette::serif(), fonts::serif())
}

/// The white theme decks started from before the designs: what those decks still carry.
pub fn light() -> Theme {
    plain("Light", palette::light(), fonts::sans())
}

/// The twelve layouts and the nine text styles in some colours and fonts, with a slide number and
/// nothing else on the master.
fn plain(name: &str, colors: Colors, fonts: Fonts) -> Theme {
    Theme {
        name: name.to_owned(),
        colors,
        fonts,
        text_styles: text_styles(),
        layouts: layouts::twelve(&layouts::PLAIN),
        master: vec![slide_number_at(860.0, 500.0)],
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
