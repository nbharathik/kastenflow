//! The built-in themes: nine designs, most of them light and dark, and three themes kept from
//! earlier versions.
//!
//! A theme is plain data. A deck copies the one it starts from, so it opens
//! the same wherever it goes and never looks this catalog up again.
//!
//! The designs offer the same layouts under the same names, so a deck can change theme and keep
//! every slide's layout; the earlier themes have the twelve of them there were. Every theme is drawn
//! for a 960 by 540 slide; [`by_name_sized`] refits one to the size of a deck.

mod accent;
mod catalogue;
mod designs;
pub mod earlier;
mod fonts;
mod master;
mod palette;
pub mod purposes;
pub mod samples;
#[cfg(test)]
mod tests;

pub use accent::{is_dark, readable_accent};
pub use catalogue::{ThemeCard, cards};
pub use designs::{dark, light};
pub use fonts::{PAIRS as FONT_PAIRS, pair as font_pair};

use crate::model::{Extra, Size, Theme};
use crate::resize::{Fit, scale_theme};
use crate::units::{SLIDE_HEIGHT, SLIDE_WIDTH};

/// The theme a new deck starts from.
pub const DEFAULT: &str = "Light";

/// Builds one of the themes.
type Build = fn() -> Theme;

/// The built-in themes by name, in the order a picker lists them.
const BUILT_IN: [(&str, Build); 20] = [
    ("Light", designs::light),
    ("Dark", designs::dark),
    ("Classic", designs::classic),
    ("Classic Dark", designs::classic_dark),
    ("Warm Paper", designs::warm_paper),
    ("Warm Paper Dark", designs::warm_paper_dark),
    ("Academic", designs::academic),
    ("Academic Dark", designs::academic_dark),
    ("Lecture", designs::lecture),
    ("Lecture Dark", designs::lecture_dark),
    ("Modern", designs::modern),
    ("Modern Dark", designs::modern_dark),
    ("Minimal", designs::minimal),
    ("Minimal Dark", designs::minimal_dark),
    ("Bold", designs::bold),
    ("Bold Dark", designs::bold_dark),
    ("Report", designs::report),
    ("Serif", earlier::serif),
    ("Pitch", earlier::pitch),
    ("Dark Studio", earlier::dark_studio),
];

/// A lecture's design, which has a place for a logo and a margin for notes.
pub fn lecture() -> Theme {
    designs::lecture()
}

/// Warm paper and serif headings, kept from an earlier version.
pub fn serif() -> Theme {
    earlier::serif()
}

/// The built-in themes, in the order a picker lists them.
pub fn all() -> Vec<Theme> {
    BUILT_IN.iter().map(|(_, build)| build()).collect()
}

/// The built-in theme called `name`, whatever the case it is written in.
pub fn by_name(name: &str) -> Option<Theme> {
    BUILT_IN
        .iter()
        .find(|(known, _)| known.eq_ignore_ascii_case(name))
        .map(|(_, build)| build())
}

/// The size of the slide every built-in theme is drawn for.
pub fn drawn_for() -> Size {
    Size {
        w: SLIDE_WIDTH,
        h: SLIDE_HEIGHT,
        extra: Extra::new(),
    }
}

/// The built-in theme called `name`, refitted to slides of `size`: its slots and master shapes
/// stand where they would on a 960 by 540 slide, stretched to the new one, and its type follows
/// the width. On a 960 by 540 slide it is the theme as it is drawn.
pub fn by_name_sized(name: &str, size: &Size) -> Option<Theme> {
    let mut found = by_name(name)?;
    scale_theme(&mut found, &Fit::between(&drawn_for(), size));
    Some(found)
}

/// The Light theme of versions before the designs had one grid: what a deck made then carries, and is
/// drawn with for good.
pub fn earlier_light() -> Theme {
    earlier::light()
}

/// The name of the slot whose hint is `prompt` in the built-in layouts, so a slot read from another
/// file is known by what it asks for.
pub fn slot_prompted(prompt: &str) -> Option<String> {
    let layouts = light().layouts;
    let mut slots = layouts.iter().flat_map(|l| &l.placeholders);
    slots
        .find(|slot| slot.prompt == prompt.trim())
        .map(|slot| slot.role.clone())
}

/// The name of the built-in layout that is called `label`, for a file that keeps only the label.
pub fn layout_called(label: &str) -> Option<String> {
    let label = label.trim();
    light()
        .layouts
        .into_iter()
        .find(|layout| layout.label.eq_ignore_ascii_case(label))
        .map(|layout| layout.name)
}

/// The nine text styles without a look of their own: what a file from another program starts from.
pub fn plain_text_styles() -> std::collections::BTreeMap<String, crate::model::TextStyle> {
    earlier::text_styles()
}

/// The names of the layouts every design offers. A layout a person makes never takes one of these
/// names, which is how an editor tells the two apart.
pub const BUILT_IN_LAYOUTS: [&str; 19] = [
    "title",
    "section",
    "agenda",
    "title-body",
    "title-only",
    "two-columns",
    "comparison",
    "title-image",
    "image-left",
    "image-full",
    "image-caption",
    "table",
    "chart",
    "big-number",
    "quote",
    "code",
    "references",
    "thanks",
    "blank",
];

/// A theme from before the calm parts: what a deck that was made earlier is drawn with.
#[cfg(test)]
pub(crate) fn before_calm() -> Theme {
    Theme {
        parts: None,
        ..light()
    }
}
