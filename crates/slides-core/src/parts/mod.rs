//! Ready-made parts: an agenda, a timeline, steps, a comparison, a 2 by 2, a team, a quotation and a
//! key number. A part is a group of ordinary text boxes, thin lines and picture slots in the theme's
//! colours and type, so it follows the theme and everything in it can be changed by hand.
//!
//! A part stands on the slide's grid: its words begin on the edge the title begins on, and it fills
//! the room the theme leaves under a title. It is held together by where things stand and by a thin
//! line, not by boxes.

mod draw;
pub mod grow;
mod kinds;
mod points;
#[cfg(test)]
mod tests;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::model::{Base, Element, Extra, GroupEl, Theme};
use crate::resolve::Rect;
use draw::Pen;
pub use points::{Points, points};

model! {
    /// Which ready-made part.
    #[derive(Copy)]
    #[serde(rename_all = "kebab-case")]
    pub enum PartKind {
        /// The parts of the talk, numbered.
        Agenda,
        /// Dates along a line, each with what happened.
        Timeline,
        /// What is done first, second and third.
        Steps,
        /// Two or three things side by side.
        Comparison,
        /// Four fields around a cross.
        TwoByTwo,
        /// People, each with a picture, a name and a role.
        Team,
        /// A quotation and who said it.
        Quote,
        /// One figure and what it counts.
        KeyNumber,
    }

    /// One entry of a part: a step, a date, a person, a field.
    #[serde(rename_all = "camelCase")]
    pub struct PartItem {
        /// Its name: the step, the date, the person, the figure, the words of a quotation.
        pub title: String,
        /// What is said about it; a line for each point.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub text: Option<String>,
    }
}

impl PartItem {
    pub fn new(title: &str, text: Option<&str>) -> PartItem {
        PartItem {
            title: title.to_owned(),
            text: text.map(str::to_owned),
        }
    }
}

impl PartKind {
    pub const ALL: [PartKind; 8] = [
        PartKind::Agenda,
        PartKind::Timeline,
        PartKind::Steps,
        PartKind::Comparison,
        PartKind::TwoByTwo,
        PartKind::Team,
        PartKind::Quote,
        PartKind::KeyNumber,
    ];

    /// What a person calls it.
    pub fn label(self) -> &'static str {
        match self {
            PartKind::Agenda => "Agenda",
            PartKind::Timeline => "Timeline",
            PartKind::Steps => "Steps",
            PartKind::Comparison => "Comparison",
            PartKind::TwoByTwo => "2 by 2",
            PartKind::Team => "Team",
            PartKind::Quote => "Quote",
            PartKind::KeyNumber => "Key number",
        }
    }

    /// The part called `name`, as its file and the tools spell it: `steps`, `two-by-two`.
    pub fn named(name: &str) -> Option<PartKind> {
        let value = serde_json::Value::String(name.trim().to_owned());
        serde_json::from_value(value).ok()
    }

    /// The most entries it is drawn with: more would be too small to read.
    pub fn most(self) -> usize {
        match self {
            PartKind::Agenda => 8,
            PartKind::Timeline => 6,
            PartKind::Steps | PartKind::Team => 5,
            PartKind::Comparison => 3,
            PartKind::TwoByTwo => 4,
            PartKind::Quote | PartKind::KeyNumber => 1,
        }
    }

    /// The words it starts with, which say what goes there.
    pub fn starter(self) -> Vec<PartItem> {
        let items: &[(&str, Option<&str>)] = match self {
            PartKind::Agenda => &[
                ("Where we start", None),
                ("What we did", None),
                ("What we found", None),
                ("What comes next", None),
            ],
            PartKind::Timeline => &[
                ("First date", Some("What happened")),
                ("Second date", Some("What happened")),
                ("Third date", Some("What happened")),
                ("Today", Some("Where it stands")),
            ],
            PartKind::Steps => &[
                ("First", Some("What is done, in a line or two")),
                ("Then", Some("What is done, in a line or two")),
                ("Last", Some("What is done, in a line or two")),
            ],
            PartKind::Comparison => &[
                (
                    "The first",
                    Some("What it is good at\nWhat it costs\nWho it suits"),
                ),
                (
                    "The second",
                    Some("What it is good at\nWhat it costs\nWho it suits"),
                ),
            ],
            PartKind::TwoByTwo => &[
                ("First field", Some("What belongs here")),
                ("Second field", Some("What belongs here")),
                ("Third field", Some("What belongs here")),
                ("Fourth field", Some("What belongs here")),
            ],
            PartKind::Team => &[
                ("Name Surname", Some("Role")),
                ("Name Surname", Some("Role")),
                ("Name Surname", Some("Role")),
            ],
            PartKind::Quote => &[(
                "The words, in a sentence or two.",
                Some("Who said it, and where"),
            )],
            PartKind::KeyNumber => &[("42", Some("What the number counts, in a line"))],
        };
        items
            .iter()
            .map(|(title, text)| PartItem::new(title, *text))
            .collect()
    }
}

/// The room a theme leaves under a title, for something with an edge of its own: where its table
/// goes, or else its text. A slide of `size` without either has its margins.
pub fn room(theme: &Theme, size: (f64, f64)) -> Rect {
    let room = exact_room(theme, size);
    // Whole hundredths, so what is placed in it is saved and read as the same numbers.
    let round = |v: f64| (v * 100.0).round() / 100.0;
    Rect {
        x: round(room.x),
        y: round(room.y),
        w: round(room.w),
        h: round(room.h),
    }
}

fn exact_room(theme: &Theme, (w, h): (f64, f64)) -> Rect {
    let slot = |layout: &str, role: &str| theme.layout(layout)?.placeholder(role).cloned();
    // The space a text box keeps around its words is not part of the room.
    let scale = w / crate::units::SLIDE_WIDTH;
    if let Some(table) = slot("table", "table") {
        let foot = slot("table", "caption").map_or(table.y + table.h, |c| c.y + c.h - 4.8 * scale);
        return Rect {
            x: table.x,
            y: table.y,
            w: table.w,
            h: foot - table.y,
        };
    }
    match slot("title-body", "body") {
        Some(body) => Rect {
            x: body.x + 9.6 * scale,
            y: body.y + 4.8 * scale,
            w: body.w - 19.2 * scale,
            h: body.h - 9.6 * scale,
        },
        None => Rect {
            x: w * 0.07,
            y: h * 0.28,
            w: w * 0.86,
            h: h * 0.6,
        },
    }
}

/// The part as one group, drawn in `rect` in the theme's type. Without entries it has its starting
/// words. The ids are empty: whoever puts it on a slide gives it some.
pub fn part(theme: &Theme, kind: PartKind, items: &[PartItem], rect: Rect) -> Element {
    let starter;
    let items = if items.is_empty() {
        starter = kind.starter();
        &starter
    } else {
        &items[..items.len().min(kind.most())]
    };
    let mut pen = Pen::new(theme, rect);
    kinds::draw(&mut pen, kind, items);
    let mut base = Base::new("").place(rect.x, rect.y, rect.w, rect.h);
    base.name = Some(kind.label().to_owned());
    Element::Group(GroupEl {
        base,
        children: pen.finish(),
        extra: Extra::new(),
    })
}
