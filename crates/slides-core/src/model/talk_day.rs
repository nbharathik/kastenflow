//! The day a deck is given as a talk: when, for how long, where and to whom, and the file somebody asked for
//! beforehand. It belongs to this one deck, so a copy or a template starts without it.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::Extra;

/// The longest a talk may be, in minutes.
pub const LONGEST_TALK: u32 = 600;
/// The most characters a place, an audience or a file name takes.
const LONGEST_WORDS: usize = 200;

model! {
    /// A file of the deck that somebody asked for, and what became of it.
    #[serde(rename_all = "camelCase")]
    pub struct HandIn {
        /// The name asked for, with its ending: `.pdf` or `.pptx`.
        pub file: String,
        /// The last day to hand it in, `YYYY-MM-DD`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub by: Option<String>,
        /// When the file was made, as an ISO time in UTC; absent until it was.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub at: Option<String>,
        /// What the deck was when the file was made, to tell later whether it changed. The host's own words.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub mark: Option<String>,
        #[serde(flatten, default, skip_serializing_if = "Extra::is_empty")]
        #[ts(skip)]
        #[schemars(skip)]
        pub extra: Extra,
    }

    /// The day the deck is given as a talk.
    #[serde(rename_all = "camelCase")]
    pub struct TalkDay {
        /// `YYYY-MM-DD`, as the calendar of the place says.
        pub day: String,
        /// When it starts, `HH:MM` on 24 hours.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub time: Option<String>,
        /// How many minutes there are for it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub minutes: Option<u32>,
        /// Where it is given: a room, a town, a link.
        #[serde(default, skip_serializing_if = "String::is_empty")]
        pub place: String,
        /// Whom it is given to.
        #[serde(default, skip_serializing_if = "String::is_empty")]
        pub audience: String,
        /// For a talk that is given again: the id of the deck it was given from first. The decks that name one id are one talk.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub first: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub hand_in: Option<HandIn>,
        #[serde(flatten, default, skip_serializing_if = "Extra::is_empty")]
        #[ts(skip)]
        #[schemars(skip)]
        pub extra: Extra,
    }
}

/// Whether `text` is `YYYY-MM-DD` and a day the calendar has.
fn is_day(text: &str) -> bool {
    let b = text.as_bytes();
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(u8::is_ascii_digit);
    if b.len() != 10
        || b[4] != b'-'
        || b[7] != b'-'
        || !digits(0..4)
        || !digits(5..7)
        || !digits(8..10)
    {
        return false;
    }
    let number = |r: std::ops::Range<usize>| text[r].parse::<u32>().unwrap_or(0);
    let (year, month, day) = (number(0..4), number(5..7), number(8..10));
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let last = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => 28 + u32::from(leap),
        _ => 0,
    };
    (1..=last).contains(&day)
}

fn is_time(text: &str) -> bool {
    let b = text.as_bytes();
    b.len() == 5
        && b[2] == b':'
        && [0, 1, 3, 4].iter().all(|&i| b[i].is_ascii_digit())
        && &text[..2] < "24"
        && &text[3..] < "60"
}

impl TalkDay {
    /// What is wrong with it, said as what to change; None when it is fine.
    pub fn problem(&self) -> Option<String> {
        if !is_day(&self.day) {
            return Some(format!(
                "The day of the talk is written YYYY-MM-DD and is on the calendar, not \"{}\".",
                self.day
            ));
        }
        if let Some(time) = &self.time
            && !is_time(time)
        {
            return Some(format!(
                "The time of the talk is written HH:MM on 24 hours, not \"{time}\"."
            ));
        }
        if let Some(minutes) = self.minutes
            && !(1..=LONGEST_TALK).contains(&minutes)
        {
            return Some(format!(
                "A talk takes 1 to {LONGEST_TALK} minutes, not {minutes}."
            ));
        }
        let file = self.hand_in.as_ref().map_or("", |h| h.file.as_str());
        if [self.place.as_str(), self.audience.as_str(), file]
            .iter()
            .any(|words| words.chars().count() > LONGEST_WORDS)
        {
            return Some(format!(
                "A place, an audience and a file name are at most {LONGEST_WORDS} characters."
            ));
        }
        if let Some(hand_in) = &self.hand_in {
            if hand_in.file.trim().is_empty() {
                return Some("A file to hand in needs a name.".to_owned());
            }
            if let Some(by) = &hand_in.by
                && !is_day(by)
            {
                return Some(format!(
                    "The day to hand in by is written YYYY-MM-DD and is on the calendar, not \"{by}\"."
                ));
            }
        }
        None
    }

    /// Takes over the fields of `old` that this build does not know and that were not given: a caller that sends only
    /// what it knows does not take away what a newer build wrote.
    pub fn keeping(mut self, old: Option<&TalkDay>) -> TalkDay {
        let Some(old) = old else { return self };
        let keep = |new: &mut Extra, old: &Extra| {
            for (key, value) in old {
                new.entry(key.clone()).or_insert_with(|| value.clone());
            }
        };
        keep(&mut self.extra, &old.extra);
        if let (Some(new), Some(old)) = (&mut self.hand_in, &old.hand_in) {
            keep(&mut new.extra, &old.extra);
        }
        self
    }
}
