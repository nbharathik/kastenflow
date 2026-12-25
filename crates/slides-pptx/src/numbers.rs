//! The number of a slide where the pages of the file are not numbered as the slides are: a hidden slide was passed
//! over, or the steps of one are pages. PowerPoint counts pages, so its own field would be wrong there. The number is
//! then a field of a kind PowerPoint does not know: it shows the words it is given and keeps the kind, which is how an
//! import finds the number again.

use slides_core::{Deck, Element, Slide, shows_field};

use crate::import::dom::Node;

/// The number of a slide, as a field of a deck.
pub const NUMBER: &str = "slideNumber";
/// The number the theme draws, on its way to a slide that has to say its own.
const FROM_MASTER: &str = "slideNumber:master";

/// What the two are called in a file.
const FIXED: &str = "kasten-slidenum";
const FIXED_FROM_MASTER: &str = "kasten-slidenum-master";

/// What a field that is a slide's number is called in a file whose pages are numbered otherwise.
pub fn fixed_type(field: &str) -> Option<&'static str> {
    match field {
        NUMBER => Some(FIXED),
        FROM_MASTER => Some(FIXED_FROM_MASTER),
        _ => None,
    }
}

/// Whether a field of a file is the number of its slide, PowerPoint's own or one of ours.
pub fn is_number(kind: &str) -> bool {
    matches!(kind, "slidenum" | FIXED | FIXED_FROM_MASTER)
}

/// The theme's slide number, for a slide that has to say its own.
pub fn of_master(deck: &Deck, slide: &Slide) -> Vec<Element> {
    let bare = deck
        .theme
        .layout(&slide.layout)
        .is_some_and(|layout| layout.hide_master);
    if bare || !deck.present.slide_numbers {
        return Vec::new();
    }
    let numbers = deck.theme.master.iter();
    numbers
        .filter(|element| shows_field(element, NUMBER))
        .cloned()
        .map(|mut element| {
            rename(&mut element);
            element
        })
        .collect()
}

fn rename(element: &mut Element) {
    if let Element::Text(t) = element {
        for run in t.text.paragraphs.iter_mut().flat_map(|p| &mut p.runs) {
            if run.field.as_deref() == Some(NUMBER) {
                run.field = Some(FROM_MASTER.to_owned());
            }
        }
    }
    element
        .children_mut()
        .into_iter()
        .flatten()
        .for_each(rename);
}

/// The words around the number in a shape that holds the theme's number; none for any other shape. A shape with other
/// words than its fellows was written in by hand, and is the slide's own.
pub fn around_master_number(shape: &Node) -> Option<String> {
    let mut words = String::new();
    let found = gather(shape, &mut words);
    found.then_some(words)
}

fn gather(node: &Node, words: &mut String) -> bool {
    if node.name == "a:fld" && node.attr("type") == Some(FIXED_FROM_MASTER) {
        return true;
    }
    if node.name == "a:t" {
        words.push_str(&node.text());
    }
    let mut found = false;
    for child in node.elements() {
        found |= gather(child, words);
    }
    found
}
