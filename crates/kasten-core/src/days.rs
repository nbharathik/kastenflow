//! What day a stamp names, and the words for days that move with today
//! ("today", "this-week", "overdue"). The app reads both the same way
//! (`app/src/lib/dates.ts` and `day-words.ts`); `fixtures/days/` holds the
//! cases both are held to.

use crate::dates::is_real_day;
use crate::index::DateRange;
use crate::tags::formula::Day;
use crate::time::Instant;

/// The day a date or a time stamp names: the day it was where it was
/// written, as its first ten letters say. A stamp in UTC (ending in `Z`)
/// does not say where, so it is the day it was here. None for text that
/// does not begin with a day on the calendar.
pub fn day_of(text: &str) -> Option<String> {
    let text = text.trim();
    let day = text.get(..10).filter(|day| is_real_day(day))?;
    let rest = &text[10..];
    if !rest.is_empty() && !rest.starts_with(['T', 't', ' ']) {
        return None;
    }
    if rest.ends_with(['Z', 'z'])
        && let Some(millis) = crate::policy::parse_time(text)
    {
        return Some(Instant { millis }.day());
    }
    Some(day.to_owned())
}

/// A stamp as a moment, for putting stamps written in different places in
/// order; text that is none comes before every moment.
pub fn moment(stamp: Option<&str>) -> u64 {
    stamp.and_then(crate::policy::parse_time).unwrap_or(0)
}

/// `day` moved by `days`; as it was when it is not a day.
pub fn add_days(day: &str, days: i64) -> String {
    Day::parse(day).map_or_else(|| day.to_owned(), |d| Day(d.0 + days).to_string())
}

/// The words for days that move with today, in the order they are offered.
/// Each is a span of days, both ends included, as `span` says.
pub const DAY_WORDS: [&str; 12] = [
    "today",
    "yesterday",
    "tomorrow",
    "this-week",
    "last-week",
    "last-7-days",
    "last-30-days",
    "next-7-days",
    "this-month",
    "last-month",
    "this-year",
    "overdue",
];

/// The day-word `text` is, however it is written: `This week`, `this_week`.
pub fn day_word(text: &str) -> Option<&'static str> {
    let wanted = text.trim().to_lowercase().replace([' ', '_'], "-");
    DAY_WORDS.into_iter().find(|word| *word == wanted)
}

/// The days a word covers as of `today`, weeks starting on `week_start`
/// (1 Monday, 0 Sunday, 6 Saturday). The last 7 days are seven days,
/// today the last of them; the next 7 are today and the seven that follow, so
/// that what is due in a week is among them. `overdue` is every day before today: what is done
/// is never overdue, which whoever asks has to see to.
pub fn span(word: &str, today: &str, week_start: i64) -> Option<DateRange> {
    let now = Day::parse(today)?;
    let (year, month, _) = now.civil();
    let days = |from: i64, to: i64| DateRange {
        from: Some(Day(now.0 + from).to_string()),
        to: Some(Day(now.0 + to).to_string()),
    };
    let months = |year: i64, month: i64| -> Option<DateRange> {
        let (next_year, next) = if month == 12 {
            (year + 1, 1)
        } else {
            (year, month + 1)
        };
        Some(DateRange {
            from: Some(Day::from_ymd(year, month, 1)?.to_string()),
            to: Some(Day(Day::from_ymd(next_year, next, 1)?.0 - 1).to_string()),
        })
    };
    // How many days into its week today is; 1970-01-01 was a Thursday.
    let into = (now.0 + 4 - week_start).rem_euclid(7);
    Some(match day_word(word)? {
        "today" => days(0, 0),
        "yesterday" => days(-1, -1),
        "tomorrow" => days(1, 1),
        "this-week" => days(-into, 6 - into),
        "last-week" => days(-into - 7, -into - 1),
        "last-7-days" => days(-6, 0),
        "last-30-days" => days(-29, 0),
        "next-7-days" => days(0, 7),
        "this-month" => months(year, month)?,
        "last-month" if month == 1 => months(year - 1, 12)?,
        "last-month" => months(year, month - 1)?,
        "this-year" => DateRange {
            from: Some(Day::from_ymd(year, 1, 1)?.to_string()),
            to: Some(Day::from_ymd(year, 12, 31)?.to_string()),
        },
        _ => DateRange {
            from: None,
            to: Some(Day(now.0 - 1).to_string()),
        },
    })
}

/// Where agents and the command line start a week; the app has the person's
/// own choice and works its weeks out itself.
pub const WEEK_START: i64 = 1;

/// The days `text` means in a query or a filter: a word as of the person's
/// today, or a day, a month, a year or a range of them.
pub fn read_range(text: &str) -> Option<DateRange> {
    DateRange::parse(text).or_else(|| span(text, &crate::time::today(), WEEK_START))
}

impl DateRange {
    /// Whether `day` is in the span.
    pub fn holds(&self, day: &str) -> bool {
        self.from.as_deref().is_none_or(|from| day >= from)
            && self.to.as_deref().is_none_or(|to| day <= to)
    }
}

#[cfg(test)]
#[path = "days_tests.rs"]
mod tests;
