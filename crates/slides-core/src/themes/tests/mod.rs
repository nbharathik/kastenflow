//! Checks on the built-in themes.

mod catalog;
mod designs;
mod geometry;
mod lecture;
mod looks;
mod purposes;

use crate::model::{Layout, PlaceholderDef, Theme};
use crate::themes::{all, cards};

/// The designs: every built-in theme that is not kept from an earlier version.
fn designs() -> Vec<Theme> {
    all().into_iter().filter(Theme::is_calm).collect()
}

/// The themes kept from earlier versions.
fn earlier() -> Vec<Theme> {
    all().into_iter().filter(|theme| !theme.is_calm()).collect()
}

/// Runs `check` on every placeholder of every layout of every theme.
fn each_placeholder(mut check: impl FnMut(&Theme, &Layout, &PlaceholderDef)) {
    for theme in all() {
        for layout in &theme.layouts {
            for placeholder in &layout.placeholders {
                check(&theme, layout, placeholder);
            }
        }
    }
}

/// Names a placeholder in a failure message.
fn spot(theme: &Theme, layout: &Layout, placeholder: &PlaceholderDef) -> String {
    format!("{} / {} / {}", theme.name, layout.name, placeholder.role)
}

#[test]
fn a_gallery_lists_every_theme_once_and_knows_the_earlier_ones() {
    let names = |themes: Vec<Theme>| themes.into_iter().map(|t| t.name).collect::<Vec<_>>();
    let listed = |old: bool| {
        cards()
            .into_iter()
            .filter(|c| c.earlier == old)
            .map(|c| c.name)
            .collect::<Vec<_>>()
    };
    assert_eq!(listed(false), names(designs()));
    assert_eq!(listed(true), names(earlier()));
}
