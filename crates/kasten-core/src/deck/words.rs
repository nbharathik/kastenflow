//! The words of each slide of a deck, for search: its title, what stands on
//! it (text, tables, charts, code, formulas, the descriptions of pictures) and
//! its notes, and which kinds of thing it has. Read from the deck's plain
//! JSON, so any version of the format works and a kind not known here is
//! passed over.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::note::content_hash;

/// The most words kept of one slide, in bytes: a slide holds far less, and a
/// pasted file must not fill the index.
const MOST: usize = 32 << 10;

/// What an animation's file name ends in (slides-core's `ANIMATION_FILE`).
const ANIMATION: &str = ".animation.svg";

/// A kind of thing a slide can be looked for by.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SlideHas {
    Chart,
    Picture,
    Formula,
    Table,
    Animation,
}

impl SlideHas {
    pub const ALL: [SlideHas; 5] = [
        SlideHas::Chart,
        SlideHas::Picture,
        SlideHas::Formula,
        SlideHas::Table,
        SlideHas::Animation,
    ];

    /// The bit the index keeps it as. Never given to another kind.
    pub(crate) fn bit(self) -> i64 {
        match self {
            SlideHas::Chart => 1,
            SlideHas::Picture => 2,
            SlideHas::Formula => 4,
            SlideHas::Table => 8,
            SlideHas::Animation => 16,
        }
    }
}

/// One slide, as search knows it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SlideWords {
    pub id: String,
    /// Its title, else the first words on it, as the editor calls it in lists.
    pub title: String,
    /// The other words on it, a line for each thing.
    pub text: String,
    pub notes: String,
    /// The bits of what it has.
    pub has: i64,
    /// The same for slides that say and show the same, wherever they are: a
    /// copy in another deck, whatever look, ids and places it has there.
    pub same: String,
}

fn list<'a>(value: &'a Value, key: &str) -> &'a [Value] {
    value
        .get(key)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or("")
}

/// Text without control characters (search marks what it finds with two) and
/// with single spaces.
fn plain(text: &str) -> String {
    text.split(|c: char| c.is_whitespace() || c.is_control())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

/// The slide while it is read.
#[derive(Default)]
struct Reading {
    lines: Vec<String>,
    size: usize,
    has: i64,
    /// What it shows that is not words: the files of pictures, the numbers of charts.
    shown: String,
}

impl Reading {
    fn say(&mut self, words: &str) {
        if self.size >= MOST {
            return;
        }
        let mut words = plain(words);
        words.truncate(words.floor_char_boundary(MOST - self.size));
        if !words.is_empty() {
            self.size += words.len() + 1;
            self.lines.push(words);
        }
    }

    /// The words of a text box, a shape or a cell. A number the deck works
    /// out (a run with a `field`) is no word of the slide's own.
    fn words(&mut self, holder: Option<&Value>) -> String {
        let mut lines = Vec::new();
        for paragraph in holder.map_or(&[][..], |t| list(t, "paragraphs")) {
            let mut line = String::new();
            for run in list(paragraph, "runs") {
                if run.get("math").and_then(Value::as_bool) == Some(true) {
                    self.has |= SlideHas::Formula.bit();
                }
                if text(run, "field").is_empty() {
                    line.push_str(text(run, "t"));
                }
            }
            lines.push(line);
        }
        plain(&lines.join("\n"))
    }

    fn element(&mut self, element: &Value) {
        for key in ["src", "series", "preview", "poster"] {
            if let Some(value) = element.get(key) {
                self.shown.push_str(&value.to_string());
            }
        }
        match text(element, "type") {
            "group" => list(element, "children")
                .iter()
                .for_each(|child| self.element(child)),
            "table" => {
                self.has |= SlideHas::Table.bit();
                for row in list(element, "rows") {
                    let cells: Vec<String> = list(row, "cells")
                        .iter()
                        .map(|cell| self.words(cell.get("text")))
                        .collect();
                    self.say(&cells.join(" "));
                }
            }
            "chart" => {
                self.has |= SlideHas::Chart.bit();
                self.say(text(element, "title"));
                for axis in ["x", "y"] {
                    let title = format!("/spec/encoding/{axis}/title");
                    self.say(
                        element
                            .pointer(&title)
                            .and_then(Value::as_str)
                            .unwrap_or(""),
                    );
                }
                let names = |key: &str, of: fn(&Value) -> &str| {
                    list(element, key)
                        .iter()
                        .map(of)
                        .collect::<Vec<_>>()
                        .join(" ")
                };
                self.say(&names("series", |s| text(s, "name")));
                self.say(&names("categories", |c| c.as_str().unwrap_or("")));
            }
            "image" => {
                let path = text(element, "src").split(['?', '#']).next().unwrap_or("");
                self.has |= if path.to_ascii_lowercase().ends_with(ANIMATION) {
                    SlideHas::Animation.bit()
                } else {
                    SlideHas::Picture.bit()
                };
            }
            "math" => {
                self.has |= SlideHas::Formula.bit();
                self.say(text(element, "latex"));
            }
            "code" => self.say(text(element, "code")),
            "connector" => {
                let words = self.words(element.get("label"));
                self.say(&words);
            }
            "chat" => list(element, "messages")
                .iter()
                .for_each(|message| self.say(text(message, "text"))),
            "card-grid" => list(element, "cards").iter().for_each(|card| {
                self.say(text(card, "title"));
                self.say(text(card, "body"));
            }),
            "token-probs" => {
                let tokens: String = list(element, "tokens")
                    .iter()
                    .filter_map(Value::as_str)
                    .collect();
                self.say(&tokens);
            }
            "citation" => {
                let keys: Vec<&str> = list(element, "keys")
                    .iter()
                    .filter_map(Value::as_str)
                    .collect();
                self.say(&keys.join(" "));
            }
            "embed" => {
                self.say(text(element, "title"));
                self.say(text(element, "url"));
            }
            "qr" => {
                self.say(text(element, "caption"));
                self.say(text(element, "data"));
            }
            "timer" | "audio" => self.say(text(element, "label")),
            _ => {
                let words = self.words(element.get("text"));
                self.say(&words);
            }
        }
        self.say(text(element, "alt"));
    }
}

/// The words of the element a slide is called by, and which one it is: its
/// title (or what stands for one), else the first with words on it.
fn title_of(elements: &[Value]) -> Option<(usize, String)> {
    let said = |element: &Value| match text(element, "type") {
        "text" | "shape" => Reading::default().words(element.get("text")),
        _ => String::new(),
    };
    let with_words: Vec<(usize, String)> = elements
        .iter()
        .map(said)
        .enumerate()
        .filter(|(_, words)| !words.is_empty())
        .collect();
    let named = with_words.iter().position(|(at, _)| {
        matches!(
            text(&elements[*at], "placeholder"),
            "title" | "quote" | "number"
        )
    });
    with_words.into_iter().nth(named.unwrap_or(0))
}

fn read_slide(slide: &Value) -> SlideWords {
    let elements = list(slide, "elements");
    let title = title_of(elements);
    let mut reading = Reading::default();
    for (at, element) in elements.iter().enumerate() {
        if title.as_ref().is_some_and(|(named, _)| *named == at) {
            // Its words are the title; a formula in it still counts.
            reading.words(element.get("text"));
            reading.say(text(element, "alt"));
        } else {
            reading.element(element);
        }
    }
    let picture = slide.pointer("/background/image").and_then(Value::as_str);
    if picture.is_some_and(|path| !path.is_empty()) {
        reading.has |= SlideHas::Picture.bit();
    }
    let mut notes = Reading::default();
    notes.say(text(slide, "notes"));
    let title = title.map(|(_, words)| words).unwrap_or_default();
    let (words, notes) = (reading.lines.join("\n"), notes.lines.join("\n"));
    let same = [
        title.as_str(),
        &words,
        &notes,
        &reading.shown,
        picture.unwrap_or(""),
    ]
    .join("\u{1}");
    SlideWords {
        id: text(slide, "id").to_owned(),
        same: content_hash(&format!("{}{same}", reading.has)),
        title,
        text: words,
        notes,
        has: reading.has,
    }
}

/// The title of the deck in `text` (None when it has none) and the words of
/// its slides, in order; None when the text is not a deck.
pub fn slide_words(text: &str) -> Option<(Option<String>, Vec<SlideWords>)> {
    let deck: Value = serde_json::from_str(text).ok()?;
    if deck.get("format").and_then(Value::as_str) != Some(super::FORMAT) {
        return None;
    }
    let title = deck
        .get("title")
        .and_then(Value::as_str)
        .filter(|title| !title.trim().is_empty())
        .map(str::to_owned);
    let slides = deck.get("slides")?.as_array()?;
    Some((title, slides.iter().map(read_slide).collect()))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn said(words: &str) -> Value {
        json!({ "paragraphs": [{ "runs": [{ "t": words }] }] })
    }

    fn read(slide: Value) -> SlideWords {
        let deck = json!({ "format": "kasten-deck", "formatVersion": 1, "slides": [slide] });
        slide_words(&deck.to_string()).unwrap().1.remove(0)
    }

    #[test]
    fn every_kind_of_word_is_read() {
        let slide = read(
            json!({ "id": "s-1", "notes": "Say it\nslowly", "elements": [
                { "type": "text", "text": said("Under the title") },
                { "type": "text", "placeholder": "title", "text": said("Growth") },
                { "type": "table", "rows": [{ "cells": [{ "text": said("Lisbon") }, { "text": said("42") }] }] },
                { "type": "chart", "title": "Sales", "categories": ["Spring"], "series": [{ "name": "North" }],
                  "spec": { "encoding": { "y": { "title": "Euros" } } } },
                { "type": "group", "children": [{ "type": "image", "src": "assets/a.png", "alt": "A red kite" }] },
                { "type": "math", "latex": "e^x" },
                { "type": "card-grid", "cards": [{ "title": "Plan", "body": "Steps" }] },
            ]}),
        );
        assert_eq!(slide.title, "Growth");
        assert_eq!(
            slide.text,
            "Under the title\nLisbon 42\nSales\nEuros\nNorth\nSpring\nA red kite\ne^x\nPlan\nSteps"
        );
        assert_eq!(slide.notes, "Say it slowly");
        let bits = |kinds: &[SlideHas]| kinds.iter().map(|k| k.bit()).sum::<i64>();
        assert_eq!(
            slide.has,
            bits(&[
                SlideHas::Chart,
                SlideHas::Picture,
                SlideHas::Formula,
                SlideHas::Table
            ])
        );
    }

    #[test]
    fn an_animation_is_no_picture_and_a_formula_in_the_title_counts() {
        let slide = read(json!({ "id": "s-1", "elements": [
            { "type": "shape", "text": { "paragraphs": [{ "runs": [{ "t": "a^2", "math": true }, { "t": "7", "field": "slide" }] }] } },
            { "type": "image", "src": "assets/orbit.animation.svg?v=2" },
        ]}));
        assert_eq!((slide.title.as_str(), slide.text.as_str()), ("a^2", ""));
        assert_eq!(
            slide.has,
            SlideHas::Formula.bit() | SlideHas::Animation.bit()
        );
    }

    #[test]
    fn a_copy_is_the_same_slide_and_another_picture_is_not() {
        let with = |id: &str, x: i32, src: &str| {
            read(json!({ "id": id, "layout": id, "elements": [
                { "id": id, "type": "text", "x": x, "text": said("Growth") },
                { "type": "image", "src": src },
            ]}))
            .same
        };
        assert_eq!(
            with("s-1", 1, "assets/a.png"),
            with("s-2", 2, "assets/a.png")
        );
        assert_ne!(
            with("s-1", 1, "assets/a.png"),
            with("s-1", 1, "assets/b.png")
        );
    }

    #[test]
    fn a_pasted_file_is_cut_and_what_is_no_deck_has_no_words() {
        let slide = read(
            json!({ "id": "s-1", "elements": [{ "type": "code", "code": "é".repeat(MOST) }] }),
        );
        assert!(slide.text.len() <= MOST && slide.text.len() > MOST - 4);
        assert_eq!(slide_words("[1]"), None);
        assert_eq!(slide_words(r#"{"slides":[]}"#), None);
    }
}
