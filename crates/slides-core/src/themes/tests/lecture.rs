//! Lecture's logo and margin for notes, and the number every theme puts on its slides.

use crate::model::{Align, Element, Theme};
use crate::themes::{all, lecture, serif};
use crate::units::SLIDE_WIDTH;

fn element<'a>(theme: &'a Theme, id: &str) -> &'a Element {
    theme
        .master
        .iter()
        .find(|element| element.id() == id)
        .unwrap_or_else(|| panic!("{}: no master element `{id}`", theme.name))
}

#[test]
fn the_logo_is_an_empty_image_beside_the_title() {
    let theme = lecture();
    let Element::Image(logo) = element(&theme, "master-logo") else {
        panic!("the logo is an image")
    };
    assert_eq!(logo.src, "", "the theme ships no logo");
    assert_eq!(logo.base.alt.as_deref(), Some("Logo"));
    let (x, _, w, _) = logo.base.rect().expect("the logo has a box");
    assert_eq!(x + w, SLIDE_WIDTH - 64.0, "it ends on the margin");
    let layout = theme.layout("title-body").expect("the layout");
    let title = layout.placeholder("title").expect("a title");
    assert!(title.x + title.w <= x, "the title runs under the logo");
}

#[test]
fn a_lectures_text_leaves_a_margin_for_notes_behind_a_line() {
    let theme = lecture();
    let layout = theme.layout("title-body").expect("the layout");
    let body = layout.placeholder("body").expect("a body");
    let line = layout.elements.iter().find(|e| e.id() == "rule-notes");
    let (x, ..) = line.and_then(|e| e.base().rect()).expect("a line");
    assert!(body.x + body.w <= x && SLIDE_WIDTH - 64.0 - x >= 200.0);
}

#[test]
fn every_theme_numbers_its_slides_in_the_bottom_right_corner() {
    for theme in all() {
        let Element::Text(number) = element(&theme, "master-number") else {
            panic!("{}: the number is a text box", theme.name)
        };
        let (x, y, w, h) = number.base.rect().expect("the number has a box");
        assert_eq!((w, h), (80.0, 24.0), "{}", theme.name);
        assert!(
            x + w <= SLIDE_WIDTH - 16.0 && x >= SLIDE_WIDTH - 200.0 && y >= 488.0 && y + h <= 540.0,
            "{}: the number is at {x}, {y}",
            theme.name
        );
        let [paragraph] = number.text.paragraphs.as_slice() else {
            panic!("{}: the number is one paragraph", theme.name)
        };
        assert_eq!(paragraph.align, Some(Align::Right), "{}", theme.name);
        let style = if theme.is_calm() {
            "running"
        } else {
            "caption"
        };
        assert_eq!(paragraph.style.as_deref(), Some(style), "{}", theme.name);
        let [run] = paragraph.runs.as_slice() else {
            panic!("{}: the number is one run", theme.name)
        };
        assert_eq!(run.t, "\u{2039}#\u{203a}", "{}", theme.name);
        assert_eq!(run.field.as_deref(), Some("slideNumber"), "{}", theme.name);
    }
}

#[test]
fn serif_has_only_the_slide_number_in_its_master() {
    let theme = serif();
    let ids: Vec<&str> = theme.master.iter().map(Element::id).collect();
    assert_eq!(ids, ["master-number"]);
}
