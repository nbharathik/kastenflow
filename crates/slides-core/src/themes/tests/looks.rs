//! Colours, fonts and text styles: what each theme promises, that it can be
//! read, and that a theme survives being written and read back.

use crate::model::{Highlight, Theme, is_color, is_hex};
use crate::themes::{FONT_PAIRS, all, by_name, font_pair, readable_accent};

use super::{designs, earlier};

/// The names of the ten colours, in the order of `PALETTES`.
const TOKENS: [&str; 10] = [
    "text1", "text2", "bg1", "bg2", "accent1", "accent2", "accent3", "accent4", "accent5",
    "accent6",
];

const PALETTES: [(&str, [&str; 10]); 3] = [
    (
        "Serif",
        [
            "#2b2118", "#6b5d4d", "#fffdf8", "#f3efe6", "#8c2f39", "#1f6f8b", "#c58b1b", "#3f7d4a",
            "#b5541b", "#5b4a8a",
        ],
    ),
    (
        "Pitch",
        [
            "#f8fafc", "#aab6cc", "#0b1b3a", "#142a52", "#ffb703", "#3ddc97", "#ff6b6b", "#4cc9f0",
            "#b794f6", "#f4a261",
        ],
    ),
    (
        "Dark Studio",
        [
            "#f4f4f5", "#a1a1aa", "#09090b", "#18181b", "#22d3ee", "#a78bfa", "#fbbf24", "#34d399",
            "#fb7185", "#60a5fa",
        ],
    ),
];

/// The nine text styles of the earlier themes: name, points, colour token, font role, bold, italic.
const STYLES: [(&str, f64, &str, &str, bool, bool); 9] = [
    ("title", 36.0, "text1", "heading", true, false),
    ("subtitle", 20.0, "text2", "body", false, false),
    ("body", 22.0, "text1", "body", false, false),
    ("caption", 14.0, "text2", "body", false, false),
    ("code", 16.0, "text1", "code", false, false),
    ("citation", 10.0, "text2", "body", false, false),
    ("display", 44.0, "text1", "heading", true, false),
    ("big-number", 96.0, "accent1", "heading", true, false),
    ("quote", 32.0, "text1", "heading", false, true),
];

#[test]
fn an_earlier_theme_keeps_its_palette() {
    for (name, hexes) in PALETTES {
        let theme = by_name(name).expect("a built-in theme");
        for (token, hex) in TOKENS.into_iter().zip(hexes) {
            assert_eq!(theme.colors.token(token), Some(hex), "{name}: {token}");
        }
    }
}

#[test]
fn every_token_resolves_to_a_six_digit_lowercase_hex_colour() {
    for theme in all() {
        for token in TOKENS {
            let hex = theme
                .colors
                .token(token)
                .unwrap_or_else(|| panic!("{}: `{token}` has no colour", theme.name));
            assert!(
                is_hex(hex) && hex.len() == 7 && hex == hex.to_lowercase(),
                "{}: {token} is `{hex}`",
                theme.name
            );
            assert_eq!(
                theme.resolve_color(token).as_deref(),
                Some(hex),
                "{}: {token}",
                theme.name
            );
        }
    }
}

#[test]
fn an_earlier_theme_keeps_its_nine_text_styles() {
    for theme in earlier() {
        let names: Vec<&str> = theme.text_styles.keys().map(String::as_str).collect();
        let mut expected: Vec<&str> = STYLES.iter().map(|style| style.0).collect();
        expected.sort_unstable();
        assert_eq!(names, expected, "{}", theme.name);
        for (name, size, color, font, bold, italic) in STYLES {
            let style = theme.text_style(name).expect("a style");
            // Serif sets the classic sizes; the other two have always chosen their own.
            if theme.name == "Serif" {
                let found = (style.size, style.bold, style.italic);
                assert_eq!(found, (size, bold, italic), "{name}");
            }
            let found = (style.color.as_str(), style.font.as_str());
            assert_eq!(found, (color, font), "{} / {name}", theme.name);
            let spacing = (style.line_spacing, style.space_before, style.space_after);
            let expected = if name == "body" {
                (Some(1.15), None, Some(6.0))
            } else {
                (None, None, None)
            };
            assert_eq!(spacing, expected, "{} / {name}", theme.name);
        }
    }
}

/// The type of a design steps down from the title to the caption, nothing on a slide is set under 12
/// points, and what shrinks stops at a size it names.
#[test]
fn a_designs_type_keeps_its_order_of_sizes_and_is_big_enough_to_read() {
    for theme in designs() {
        let size = |name: &str| theme.text_style(name).map_or(0.0, |s| s.size);
        let name = &theme.name;
        assert!(size("display") > size("title"), "{name}");
        assert!(size("title") > size("lead"), "{name}");
        assert!(
            size("lead") > size("body") && size("body") > size("small"),
            "{name}"
        );
        assert!(size("small") > size("caption"), "{name}");
        if name == "Report" {
            assert_eq!((size("title"), size("body")), (28.0, 18.0));
        } else {
            // The title of Modern has a narrow column to itself.
            let least = if name.starts_with("Modern") {
                28.0
            } else {
                30.0
            };
            assert!(size("title") >= least && size("body") >= 20.0, "{name}");
        }
        for (style_name, style) in &theme.text_styles {
            let least = style.min_size.unwrap_or(style.size);
            assert!(
                (12.0..=style.size).contains(&least),
                "{name} / {style_name}"
            );
            assert!(
                style.levels.iter().all(|level| *level >= 12.0),
                "{name} / {style_name}"
            );
            assert_eq!(style.align, None, "{name} / {style_name} sets an alignment");
        }
    }
}

#[test]
fn text_styles_and_the_highlight_name_colour_tokens_not_hex_values() {
    for theme in all() {
        for (name, style) in &theme.text_styles {
            assert!(
                is_color(&style.color) && !is_hex(&style.color),
                "{} / {name} colours itself `{}`",
                theme.name,
                style.color
            );
            assert!(
                matches!(style.font.as_str(), "heading" | "body" | "code"),
                "{} / {name} is set in `{}`",
                theme.name,
                style.font
            );
        }
        let color = &theme.highlight.color;
        assert!(
            is_color(color) && !is_hex(color),
            "{}: the highlight is `{color}`",
            theme.name
        );
    }
}

#[test]
fn every_theme_dims_to_a_quarter_and_highlights_with_a_two_unit_accent_outline() {
    for theme in all() {
        assert_eq!(theme.dimmed_opacity, 0.25, "{}", theme.name);
        assert_eq!(
            theme.highlight,
            Highlight {
                color: "accent1".to_owned(),
                width: 2.0,
                extra: crate::model::Extra::new(),
            },
            "{}",
            theme.name
        );
    }
}

#[test]
fn every_font_pair_is_bundled_and_can_be_asked_for_by_name() {
    for (name, heading, body) in FONT_PAIRS {
        let fonts = font_pair(name).unwrap_or_else(|| panic!("no pair `{name}`"));
        assert_eq!(
            (fonts.heading.family.as_str(), fonts.body.family.as_str()),
            (heading, body)
        );
        for family in [heading, body] {
            assert!(
                crate::lint::BUNDLED
                    .iter()
                    .any(|b| b.eq_ignore_ascii_case(family)),
                "{name} names `{family}`"
            );
        }
    }
}

#[test]
fn an_accent_too_pale_for_the_paper_is_moved_until_it_reads() {
    for theme in designs() {
        let colors = &theme.colors;
        assert_eq!(
            readable_accent(colors, &colors.accent1).as_ref(),
            Some(&colors.accent1),
            "{}: one that reads stays",
            theme.name
        );
        for wish in ["#ffd400", "#1b3a63", "#8ab4f5"] {
            let found = readable_accent(colors, wish).expect("a colour");
            for paper in [&colors.bg1, &colors.bg2] {
                let ratio = contrast(&found, paper);
                assert!(
                    ratio >= 4.5,
                    "{}: {wish} became {found}, {ratio:.2}:1",
                    theme.name
                );
            }
        }
    }
}

#[test]
fn every_family_a_theme_names_is_one_the_editor_bundles_or_that_one_it_does_stands_in_for() {
    for theme in all() {
        let fonts = &theme.fonts;
        for family in [
            &fonts.heading.family,
            &fonts.body.family,
            &fonts.code.family,
        ] {
            assert!(
                crate::lint::BUNDLED
                    .iter()
                    .any(|bundled| bundled.eq_ignore_ascii_case(family)),
                "{} names `{family}`, which nothing draws the same everywhere",
                theme.name
            );
        }
    }
}

#[test]
fn every_font_falls_back_to_a_generic_family_of_its_kind() {
    for theme in all() {
        let fonts = &theme.fonts;
        for (role, font) in [
            ("heading", &fonts.heading),
            ("body", &fonts.body),
            ("code", &fonts.code),
        ] {
            let allowed: &[&str] = if role == "code" {
                &["monospace"]
            } else {
                &["sans-serif", "serif"]
            };
            let last = font.fallback.last().map(String::as_str);
            assert!(
                last.is_some_and(|name| allowed.contains(&name)),
                "{} / {role}: {:?} ends with no generic family",
                theme.name,
                font.fallback
            );
        }
    }
}

#[test]
fn serifs_proprietary_fonts_fall_back_first_to_the_open_ones_that_measure_the_same() {
    let fonts = by_name("Serif").expect("a built-in theme").fonts;
    let first = |font: &crate::model::FontSpec| font.fallback.first().cloned();
    assert_eq!(first(&fonts.heading).as_deref(), Some("Caladea"));
    assert_eq!(first(&fonts.body).as_deref(), Some("Carlito"));
    assert_eq!(first(&fonts.code).as_deref(), Some("Liberation Mono"));
}

#[test]
fn every_theme_survives_a_trip_through_json() {
    for theme in all() {
        let json = serde_json::to_string(&theme).expect("a theme serializes");
        let back: Theme = serde_json::from_str(&json).expect("what was written reads back");
        assert_eq!(back, theme, "{}", theme.name);
    }
}

/// The relative luminance of a `#rrggbb` colour, as WCAG 2 defines it.
fn luminance(hex: &str) -> f64 {
    let channel = |at: usize| {
        let value =
            f64::from(u8::from_str_radix(&hex[at..at + 2], 16).expect("two hex digits")) / 255.0;
        if value <= 0.03928 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/// The WCAG 2 contrast ratio of two colours, from 1 to 21.
fn contrast(a: &str, b: &str) -> f64 {
    let (a, b) = (luminance(a), luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

#[test]
fn the_contrast_helper_agrees_with_wcags_own_examples() {
    assert!((contrast("#000000", "#ffffff") - 21.0).abs() < 1e-9);
    assert!((contrast("#777777", "#777777") - 1.0).abs() < 1e-9);
    // #767676 is the lightest grey that reaches 4.5:1 on white.
    assert!(contrast("#767676", "#ffffff") >= 4.5);
    assert!(contrast("#777777", "#ffffff") < 4.5);
}

#[test]
fn text_reads_easily_on_both_backgrounds() {
    for theme in all() {
        let colors = &theme.colors;
        for (ground, hex) in [("bg1", &colors.bg1), ("bg2", &colors.bg2)] {
            let (main, muted) = (contrast(&colors.text1, hex), contrast(&colors.text2, hex));
            assert!(
                main >= 7.0,
                "{}: text1 on {ground} is {main:.2}:1",
                theme.name
            );
            assert!(
                muted >= 4.5,
                "{}: text2 on {ground} is {muted:.2}:1",
                theme.name
            );
        }
    }
}

#[test]
fn every_text_style_is_legible_on_the_background() {
    for theme in all() {
        for (name, style) in &theme.text_styles {
            let hex = theme.colors.token(&style.color).expect("a colour token");
            let ratio = contrast(hex, &theme.colors.bg1);
            // From 24 points up text counts as large, which needs less contrast; a design does not use that.
            let large = style.size >= 24.0 && !theme.is_calm();
            let needed = if large { 3.0 } else { 4.5 };
            assert!(
                ratio >= needed,
                "{} / {name}: {ratio:.2}:1 on bg1, wanted {needed}:1",
                theme.name
            );
        }
    }
}
