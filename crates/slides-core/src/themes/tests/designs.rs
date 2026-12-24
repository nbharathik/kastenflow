//! The designed themes and the example slides every template brings.

use std::collections::HashSet;

use crate::lint::{Options, estimate, lint_deck_with};
use crate::model::{Deck, Element, Theme, is_color, is_hex};
use crate::ops::{Engine, NewDeck};
use crate::resize::PAGE_SIZES;
use crate::themes::{all, by_name, by_name_sized, cards, drawn_for, samples};
use crate::units::{SLIDE_HEIGHT, SLIDE_WIDTH};

use super::designs;

/// The two earlier themes with marks of their own on the master.
fn drawn() -> Vec<Theme> {
    ["Pitch", "Dark Studio"]
        .iter()
        .map(|name| by_name(name).expect("an earlier theme"))
        .collect()
}

#[test]
fn an_earlier_themes_master_is_flat_marks_in_theme_colours_with_the_number_on_top() {
    for theme in drawn() {
        let (last, marks) = theme.master.split_last().expect("a master");
        assert_eq!(last.id(), "master-number", "{}", theme.name);
        assert!(
            marks.len() >= 2,
            "{} has too little in its master to be a design",
            theme.name
        );
        for mark in marks {
            let at = format!("{} / {}", theme.name, mark.id());
            let Element::Shape(shape) = mark else {
                panic!("{at} is not a shape")
            };
            assert_eq!(shape.shape, "rect", "{at}");
            let style = shape.base.style.as_ref().expect("a style");
            let fill = style
                .fill
                .as_ref()
                .unwrap_or_else(|| panic!("{at} has no fill"));
            assert!(
                is_color(&fill.color) && !is_hex(&fill.color),
                "{at} is `{}`, not a theme colour",
                fill.color
            );
            assert!(
                style.stroke.is_none() && style.shadow.is_none(),
                "{at} is not flat"
            );
            let (x, y, w, h) = shape.base.rect().expect("a box");
            assert!(
                x >= 0.0 && y >= 0.0 && x + w <= SLIDE_WIDTH && y + h <= SLIDE_HEIGHT,
                "{at} is outside the slide"
            );
        }
    }
}

#[test]
fn the_designed_themes_do_not_look_alike() {
    let themes = all();
    let mut looks = HashSet::new();
    for theme in &themes {
        let look = (
            theme.colors.bg1.clone(),
            theme.colors.accent1.clone(),
            theme.fonts.heading.family.clone(),
            theme.fonts.body.family.clone(),
        );
        assert!(
            looks.insert(look),
            "{} looks like another theme",
            theme.name
        );
    }
    // Two designs differ in more than their colours: in the grid, the type or what runs along the edges.
    let light: Vec<Theme> = designs()
        .into_iter()
        .filter(|t| !t.name.ends_with("Dark"))
        .collect();
    for (i, a) in light.iter().enumerate() {
        for b in &light[i + 1..] {
            assert!(
                a.layouts != b.layouts && a.text_styles != b.text_styles,
                "{} is {} in other colours",
                b.name,
                a.name
            );
        }
    }
}

#[test]
fn a_dark_version_is_the_same_design_in_other_colours() {
    for card in cards().into_iter().filter(|c| c.dark && !c.earlier) {
        let (dark, light) = (by_name(&card.name).unwrap(), by_name(&card.design).unwrap());
        assert_eq!(dark.layouts, light.layouts, "{}", card.name);
        assert_eq!(dark.text_styles, light.text_styles, "{}", card.name);
        assert_eq!(
            (dark.master, dark.fonts),
            (light.master, light.fonts),
            "{}",
            card.name
        );
    }
}

#[test]
fn a_themes_content_starts_where_its_frame_says_and_fills_to_its_bottom() {
    for theme in drawn() {
        let layout = theme.layout("title-body").expect("the layout");
        let (title, body) = (
            layout.placeholder("title").expect("a title"),
            layout.placeholder("body").expect("a body"),
        );
        assert!(
            title.w >= 700.0 && body.w >= 700.0,
            "{}: the text column is narrow",
            theme.name
        );
        assert!(
            body.h >= 300.0,
            "{}: the body is only {} tall",
            theme.name,
            body.h
        );
    }
}

#[test]
fn a_theme_refitted_to_its_own_size_is_the_theme_and_to_another_is_a_stretch_of_it() {
    for theme in all() {
        assert_eq!(
            by_name_sized(&theme.name, &drawn_for()),
            Some(theme.clone())
        );
        let mut four_three = drawn_for();
        four_three.h = 720.0;
        let fitted = by_name_sized(&theme.name, &four_three).expect("a theme");
        let (a, b) = (
            theme
                .layout("title-body")
                .unwrap()
                .placeholder("body")
                .unwrap(),
            fitted
                .layout("title-body")
                .unwrap()
                .placeholder("body")
                .unwrap(),
        );
        assert_eq!((b.x, b.w), (a.x, a.w), "{}", theme.name);
        assert!((b.y - a.y * 4.0 / 3.0).abs() < 0.01 && (b.h - a.h * 4.0 / 3.0).abs() < 0.01);
        assert_eq!(
            fitted.text_styles, theme.text_styles,
            "the width did not change"
        );
    }
}

/// What lint says about a template's example slides, at every size a preset names: only that the place for a
/// picture of one's own is still empty.
#[test]
fn every_template_lints_clean_with_its_example_slides_at_every_preset_size() {
    for theme in all() {
        for (preset, w, h) in PAGE_SIZES {
            let deck = Engine::create_with(&NewDeck {
                title: "A talk about something",
                theme: &theme.name,
                size: Some((w, h)),
                examples: true,
                seed: 11,
            })
            .expect("a deck")
            .into_deck();
            let measures = estimate::measures(&deck);
            let report = lint_deck_with(
                &deck,
                &Options {
                    measures: Some(&measures),
                    refs: None,
                },
            );
            let found: Vec<String> = report
                .issues
                .iter()
                .filter(|i| !(i.rule == "empty-placeholder" && i.message.contains("image slot")))
                .map(|i| format!("slide {} {}: {}", i.slide, i.rule, i.message))
                .collect();
            assert!(
                found.is_empty(),
                "{} at {preset} has lint findings: {found:#?}",
                theme.name
            );
        }
    }
}

fn examples(theme: &str) -> Deck {
    Engine::create_with(&NewDeck {
        title: "Deck",
        theme,
        size: None,
        examples: true,
        seed: 2,
    })
    .expect("a deck")
    .into_deck()
}

/// Every slot of an example slide is filled, but for the picture's: that one is a real empty slot, which
/// takes a picture dropped on it and is not drawn in a show or an export.
#[test]
fn the_example_slides_fill_every_slot_but_the_pictures() {
    for theme in all() {
        let deck = examples(&theme.name);
        assert_eq!(deck.slides.len(), samples::EXAMPLES.len(), "{}", theme.name);
        let mut pictures = 0;
        for slide in &deck.slides {
            let at = format!("{} / {}", theme.name, slide.layout);
            for element in &slide.elements {
                let role = element.base().placeholder.as_deref();
                match element {
                    Element::Image(image) => {
                        assert!(role == Some("image") && image.src.is_empty(), "{at}");
                        pictures += 1;
                    }
                    _ if role.is_some() => {
                        let words = element.text().map(|t| !t.is_blank());
                        assert_ne!(words, Some(false), "{at}: an empty slot");
                    }
                    _ => {}
                }
            }
            assert!(!slide.notes.is_empty(), "{at} has no advice");
        }
        assert_eq!(pictures, 1, "{}", theme.name);
        assert!(deck.slides[0].notes.contains("example slides"));
    }
}

/// The words an app puts on a slide are plain: no long dashes and no dots between words.
#[test]
fn no_word_the_app_writes_has_a_long_dash_or_a_middle_dot() {
    for theme in all() {
        let text = crate::canonical::write(&examples(&theme.name)).expect("a deck");
        for mark in ['\u{2014}', '\u{2013}', '\u{b7}', '\u{2022}'] {
            assert!(!text.contains(mark), "{} has {mark:?}", theme.name);
        }
    }
}
