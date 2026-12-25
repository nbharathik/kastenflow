//! Slide numbers that are written as words, because PowerPoint would count the pages of the file to another number than the
//! slide has. Such a box says in a tag, which PowerPoint keeps and shows to nobody, where its number stands, so that an import
//! takes it for the number it is: the theme's goes back to the theme, once, and one in a slide's own text is a number again.

use serde_json::{Value, json};
use slides_core::{Element, Run, Text};

use crate::cx::Cx;
use crate::import::dom::Node;
use crate::markers;
use crate::text::run::shown;

/// The name of the shape's tag, in capitals as PowerPoint writes the names of tags.
const TAG: &str = "KASTENNUMBER";
/// The field of a run that stands for the number of its slide.
pub const FIELD: &str = "slideNumber";

/// What the tag of a box says.
#[derive(Clone, Debug, PartialEq)]
pub struct Numbered {
    /// The words of the box as they were written. A box somebody has changed since is what it says now.
    words: String,
    /// Each number in it: the paragraph, the character it begins at and how many it has.
    places: Vec<(usize, usize, usize)>,
    /// Whether the theme draws the box, and not the slide.
    pub theme: bool,
}

/// The relationship to the tag of a text that has the slide's number written as words; None for any other text, and in a file
/// that is to say nothing about the deck.
pub fn tag(cx: &mut Cx, text: &Text) -> Option<String> {
    if cx.master || !cx.shared.plain_numbers || cx.tags.is_none() {
        return None;
    }
    let mut places = Vec::new();
    let mut lines = Vec::new();
    for (n, paragraph) in text.paragraphs.iter().enumerate() {
        let mut line = String::new();
        for run in &paragraph.runs {
            let words = shown(cx, run);
            if run.field.as_deref() == Some(FIELD) {
                places.push((n, line.chars().count(), words.chars().count()));
            }
            line.push_str(&words);
        }
        lines.push(line);
    }
    if places.is_empty() {
        return None;
    }
    let said = json!({ "words": lines.join("\n"), "places": places, "theme": cx.theme_drawn });
    Some(cx.shape_tag(markers::part_of(TAG, &said.to_string())))
}

/// What a part of tags says of the numbers in its box.
pub fn read(tags: &Node) -> Option<Numbered> {
    let said: Value = serde_json::from_str(markers::value_of(tags, TAG)?).ok()?;
    Some(Numbered {
        words: said.get("words")?.as_str()?.to_owned(),
        places: serde_json::from_value(said.get("places")?.clone()).ok()?,
        theme: said.get("theme")?.as_bool()?,
    })
}

impl Numbered {
    /// Makes the numbers in the text numbers again. False, and the text as it was, when its words are not those that were written.
    pub fn restore(&self, text: &mut Text) -> bool {
        if text.plain_text() != self.words {
            return false;
        }
        let mut made = text.clone();
        for (paragraph, start, length) in self.places.iter().rev() {
            let runs = made.paragraphs.get_mut(*paragraph).map(|p| &mut p.runs);
            if !runs.is_some_and(|runs| mark(runs, *start, *length)) {
                return false;
            }
        }
        *text = made;
        true
    }
}

/// Makes the characters from `start` a number, when they are digits of one run.
fn mark(runs: &mut Vec<Run>, start: usize, length: usize) -> bool {
    let mut before = 0;
    for at in 0..runs.len() {
        let chars: Vec<char> = runs[at].t.chars().collect();
        let from = start.saturating_sub(before);
        before += chars.len();
        let Some(end) = from.checked_add(length).filter(|end| *end <= chars.len()) else {
            if start < before {
                return false;
            }
            continue;
        };
        if length == 0 || !chars[from..end].iter().all(char::is_ascii_digit) {
            return false;
        }
        let piece = |part: &[char], field: Option<String>| Run {
            t: part.iter().collect(),
            field,
            ..runs[at].clone()
        };
        let pieces = [
            piece(&chars[..from], None),
            piece(&chars[from..end], Some(FIELD.to_owned())),
            piece(&chars[end..], None),
        ];
        runs.splice(at..=at, pieces.into_iter().filter(|r| !r.t.is_empty()));
        return true;
    }
    false
}

/// The theme's numbers that the slides of a file carry, as what a theme draws: those of the first slide that has any, since all
/// have the same. The number they show stands for each slide's own.
pub fn of_theme(found: Vec<(String, Element)>) -> Vec<Element> {
    let first = found.first().map(|(slide, _)| slide.clone());
    found
        .into_iter()
        .filter(|(slide, _)| Some(slide) == first.as_ref())
        .map(|(_, mut element)| {
            element.base_mut().locked = true;
            element
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn numbered(words: &str, places: &[(usize, usize, usize)]) -> Numbered {
        Numbered {
            words: words.to_owned(),
            places: places.to_vec(),
            theme: false,
        }
    }

    fn runs(text: &Text) -> Vec<(&str, bool)> {
        let all = text.paragraphs.iter().flat_map(|p| &p.runs);
        all.map(|r| (r.t.as_str(), r.field.is_some())).collect()
    }

    #[test]
    fn a_number_among_other_words_is_a_number_again() {
        let mut text = Text::plain("Page 12 of 12");
        assert!(numbered("Page 12 of 12", &[(0, 5, 2)]).restore(&mut text));
        assert_eq!(
            runs(&text),
            [("Page ", false), ("12", true), (" of 12", false)]
        );
        let mut twice = Text::plain("3, 3");
        assert!(numbered("3, 3", &[(0, 0, 1), (0, 3, 1)]).restore(&mut twice));
        assert_eq!(runs(&twice), [("3", true), (", ", false), ("3", true)]);
    }

    #[test]
    fn words_that_were_changed_in_the_file_stay_as_they_are() {
        for (now, places) in [
            ("Page 3", vec![(0, 0, 1)]),
            ("2", vec![(0, 0, 1)]),
            ("3", vec![(0, 0, 9)]),
            ("3", vec![(4, 0, 1)]),
            ("3", vec![(0, usize::MAX, 2)]),
        ] {
            let mut text = Text::plain(now);
            assert!(!numbered("3", &places).restore(&mut text), "{now}");
            assert_eq!(runs(&text), [(now, false)]);
        }
    }
}
