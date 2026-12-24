//! Which themes there are and what each layout holds.

use crate::model::{ListKind, PlaceholderKind, Theme};
use crate::themes::{BUILT_IN_LAYOUTS, DEFAULT, all, by_name, light};

use super::{each_placeholder, spot};

/// The layouts in order: name, label, and the roles of their placeholders.
type Catalog = &'static [(&'static str, &'static str, &'static [&'static str])];

/// The layouts of a theme kept from an earlier version.
const TWELVE: Catalog = &[
    ("title", "Title", &["title", "subtitle"]),
    ("section", "Section", &["title", "subtitle"]),
    ("title-body", "Title + body", &["title", "body"]),
    ("title-only", "Title only", &["title"]),
    ("two-columns", "Two columns", &["title", "body", "body2"]),
    ("title-image", "Title + image", &["title", "body", "image"]),
    ("image-caption", "Image + caption", &["image", "caption"]),
    ("code", "Code", &["title", "code"]),
    (
        "comparison",
        "Comparison",
        &["title", "label", "label2", "body", "body2"],
    ),
    ("big-number", "Big number", &["number", "label"]),
    ("quote", "Quote", &["quote", "caption"]),
    ("blank", "Blank", &[]),
];

/// The layouts of a design.
const DESIGNED: Catalog = &[
    ("title", "Title", &["title", "subtitle"]),
    ("section", "Section", &["title", "subtitle"]),
    ("agenda", "Agenda", &["title", "body"]),
    ("title-body", "Text", &["title", "body"]),
    ("title-only", "Title only", &["title"]),
    ("two-columns", "Two columns", &["title", "body", "body2"]),
    (
        "comparison",
        "Comparison",
        &["title", "label", "label2", "body", "body2"],
    ),
    ("title-image", "Picture right", &["title", "body", "image"]),
    ("image-left", "Picture left", &["title", "body", "image"]),
    ("image-full", "Full picture", &["image", "title"]),
    (
        "image-caption",
        "Picture with caption",
        &["image", "caption"],
    ),
    ("table", "Table", &["title", "table", "caption"]),
    ("chart", "Chart", &["title", "chart", "caption"]),
    ("big-number", "Big number", &["number", "label"]),
    ("quote", "Quote", &["quote", "caption"]),
    ("code", "Code", &["title", "code"]),
    ("references", "References", &["title", "body"]),
    ("thanks", "Thanks", &["title", "subtitle"]),
    ("blank", "Blank", &[]),
];

/// Every role a placeholder may have.
const ROLES: [&str; 13] = [
    "title", "subtitle", "body", "body2", "image", "caption", "code", "quote", "number", "label",
    "label2", "table", "chart",
];

/// Every theme with the layouts it has.
fn with_catalog() -> impl Iterator<Item = (Theme, Catalog)> {
    all().into_iter().map(|theme| {
        let catalog = if theme.is_calm() { DESIGNED } else { TWELVE };
        (theme, catalog)
    })
}

#[test]
fn the_designs_come_first_light_and_dark_and_then_the_earlier_themes() {
    let names: Vec<String> = all().into_iter().map(|theme| theme.name).collect();
    assert_eq!(
        names,
        [
            "Light",
            "Dark",
            "Classic",
            "Classic Dark",
            "Warm Paper",
            "Warm Paper Dark",
            "Academic",
            "Academic Dark",
            "Lecture",
            "Lecture Dark",
            "Modern",
            "Modern Dark",
            "Minimal",
            "Minimal Dark",
            "Bold",
            "Bold Dark",
            "Report",
            "Serif",
            "Pitch",
            "Dark Studio"
        ]
    );
}

#[test]
fn a_theme_is_found_by_its_name_in_any_case() {
    for (asked, found) in [
        ("Light", "Light"),
        ("light", "Light"),
        ("DARK", "Dark"),
        ("sErIf", "Serif"),
        ("lecture", "Lecture"),
        ("minimal", "Minimal"),
        ("BOLD", "Bold"),
        ("dark studio", "Dark Studio"),
        ("WARM PAPER", "Warm Paper"),
        ("report", "Report"),
    ] {
        assert_eq!(
            by_name(asked).map(|theme| theme.name).as_deref(),
            Some(found),
            "asked for {asked}"
        );
    }
    assert!(by_name("nope").is_none());
    assert!(by_name("").is_none());
}

#[test]
fn the_default_is_the_light_theme() {
    assert_eq!(DEFAULT, "Light");
    assert_eq!(by_name(DEFAULT), Some(light()));
}

#[test]
fn a_theme_looked_up_by_name_is_the_one_all_lists() {
    for theme in all() {
        assert_eq!(by_name(&theme.name), Some(theme));
    }
}

#[test]
fn every_theme_has_its_layouts_in_order_with_their_placeholders() {
    let names: Vec<&str> = DESIGNED.iter().map(|(name, ..)| *name).collect();
    assert_eq!(names, BUILT_IN_LAYOUTS);
    for (theme, catalog) in with_catalog() {
        let found: Vec<(&str, &str, Vec<&str>)> = theme
            .layouts
            .iter()
            .map(|layout| {
                let roles = layout.placeholders.iter().map(|p| p.role.as_str());
                (layout.name.as_str(), layout.label.as_str(), roles.collect())
            })
            .collect();
        let expected: Vec<(&str, &str, Vec<&str>)> = catalog
            .iter()
            .map(|(name, label, roles)| (*name, *label, roles.to_vec()))
            .collect();
        assert_eq!(found, expected, "{}", theme.name);
    }
}

#[test]
fn every_placeholder_has_a_known_role_a_style_an_alignment_and_a_prompt() {
    each_placeholder(|theme, layout, placeholder| {
        let at = spot(theme, layout, placeholder);
        assert!(
            ROLES.contains(&placeholder.role.as_str()),
            "{at}: unknown role"
        );
        let style = placeholder
            .style
            .as_deref()
            .unwrap_or_else(|| panic!("{at} has no style"));
        assert!(
            theme.text_style(style).is_some(),
            "{at}: there is no text style `{style}`"
        );
        assert!(
            placeholder.valign.is_some(),
            "{at} has no vertical alignment"
        );
        assert!(
            placeholder.prompt.starts_with("Click to "),
            "{at}: its prompt is {:?}",
            placeholder.prompt
        );
    });
}

// A body's list setting is the style its words take when they are put in it; a slot that is
// still empty holds a plain paragraph (`ops::tests::empty_slots`), so it shows no bullet.
#[test]
fn only_image_placeholders_are_pictures_and_only_bodies_are_lists() {
    each_placeholder(|theme, layout, placeholder| {
        let at = spot(theme, layout, placeholder);
        assert_eq!(
            placeholder.kind == PlaceholderKind::Image,
            placeholder.role == "image",
            "{at}: its kind and role disagree"
        );
        let list = match (placeholder.role.as_str(), layout.name.as_str()) {
            // The parts of a talk are counted, and a list of works stands without marks.
            ("body", "agenda") => Some(ListKind::Number),
            ("body", "references") => None,
            ("body" | "body2", _) => Some(ListKind::Bullet),
            _ => None,
        };
        assert_eq!(placeholder.list, list, "{at}");
    });
}

#[test]
fn the_big_layouts_use_the_big_styles() {
    let expected = [
        ("title", "title", "display"),
        ("section", "title", "display"),
        ("title-body", "title", "title"),
        ("code", "code", "code"),
        ("big-number", "number", "big-number"),
        ("quote", "quote", "quote"),
    ];
    for theme in all() {
        for (layout, role, style) in expected {
            let at = format!("{} / {layout} / {role}", theme.name);
            let placeholder = theme
                .layout(layout)
                .and_then(|l| l.placeholder(role))
                .unwrap_or_else(|| panic!("{at} is missing"));
            assert_eq!(placeholder.style.as_deref(), Some(style), "{at}");
        }
    }
}
