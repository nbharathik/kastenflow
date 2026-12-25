//! The day and time a few plain words say: "tomorrow 14:00", "next friday",
//! "in 3 days", "the 5th", "12 jan 9:30". Every word has to be one that says
//! a day, and all of them together have to be a day on the calendar; anything
//! else is no day.
//!
//! The app reads the same words (`plainWhen` in `app/src/lib/read-thought.ts`,
//! `app/src/lib/natural-date.ts`).

use crate::tags::formula::Day;

/// A day (`YYYY-MM-DD`) and, if one was said, a time (`HH:MM`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct When {
    pub day: String,
    pub time: Option<String>,
    /// False when only a time was said, so the day is today by default.
    pub dated: bool,
}

/// The moment the words are read at.
#[derive(Debug, Clone, Copy)]
pub(super) struct Now<'a> {
    pub today: Day,
    /// `HH:MM`.
    pub clock: &'a str,
    /// The day weeks start on: 1 Monday, 0 Sunday, 6 Saturday.
    pub week_start: i64,
}

const WEEKDAYS: [&str; 7] = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
];
const MONTHS: [&str; 12] = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
];
const COUNTS: [&str; 12] = [
    "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
    "twelve",
];
/// The other words a day may be said with. Each counts only whole: Tom is not
/// the start of tomorrow, nor "mar" of a name.
const OTHERS: &str = "mon tue tues wed weds thu thur thurs fri sat sun \
    jan feb mar apr jun jul aug sep sept oct nov dec a an \
    today tomorrow tmrw tmr yesterday next this last on at in the of \
    day days week weeks month months year years after before ago noon midnight am pm";
/// Further away than this, a count of days is no plan.
const MOST: i64 = 3650;

fn says_a_day(word: &str) -> bool {
    WEEKDAYS.contains(&word)
        || MONTHS.contains(&word)
        || COUNTS.contains(&word)
        || OTHERS.split_whitespace().any(|w| w == word)
        || is_number(word)
}

/// `3`, `14:00`, `2026-12-31`, `3pm`, `5th`.
fn is_number(word: &str) -> bool {
    let digits = ["am", "pm", "st", "nd", "rd", "th"]
        .iter()
        .find_map(|end| word.strip_suffix(end))
        .unwrap_or(word);
    digits.starts_with(|c: char| c.is_ascii_digit())
        && digits
            .bytes()
            .all(|b| b.is_ascii_digit() || matches!(b, b':' | b'/' | b'-'))
}

/// The day and time `phrase` is, only when every word of it says a day.
pub(super) fn plain_when(phrase: &str, now: Now) -> Option<When> {
    let lower = phrase.to_lowercase().replace(',', " ");
    let typed: Vec<&str> = lower
        .split(super::is_space)
        .filter(|w| !w.is_empty())
        .collect();
    let mut words = super::day_words::in_english(&typed);
    if !words.iter().all(|word| says_a_day(word)) {
        return None;
    }
    if words.len() > 1 && words[0] == "on" {
        words.remove(0);
    }
    let (time, words) = without_clock(&words)?;
    if words.is_empty() {
        let day = now.today.to_string();
        return time.map(|time| When {
            day,
            time: Some(time),
            dated: false,
        });
    }
    let day = day_of(words, now)?;
    Some(When {
        day,
        time,
        dated: true,
    })
}

/// The time at the end of the words or else at their start, and the words
/// without it; none when it is no time on a clock (`25:00`, `13pm`).
fn without_clock<'a, 'b>(words: &'b [&'a str]) -> Option<(Option<String>, &'b [&'a str])> {
    let n = words.len();
    for long in [2, 1] {
        if n >= long
            && let Some(time) = clock_time(&words[n - long..])
        {
            let rest = &words[..n - long];
            return Some((Some(time?), rest.strip_suffix(&["at"]).unwrap_or(rest)));
        }
    }
    let after = words.strip_prefix(&["at"]).unwrap_or(words);
    for long in [2, 1] {
        if after.len() >= long
            && let Some(time) = clock_time(&after[..long])
        {
            let rest = &after[long..];
            // "3pm on" says no day yet, so its "on" stays and it is none.
            let rest = if rest.len() > 1 {
                rest.strip_prefix(&["on"]).unwrap_or(rest)
            } else {
                rest
            };
            return Some((Some(time?), rest));
        }
    }
    Some((None, words))
}

/// `14:00`, `2pm`, `2:30 pm`, `noon`: the outer none for words that have not
/// the shape of a time, the inner one for a time that no clock shows.
fn clock_time(words: &[&str]) -> Option<Option<String>> {
    let (figures, half) = match words {
        ["noon"] => return Some(Some("12:00".to_owned())),
        ["midnight"] => return Some(Some("00:00".to_owned())),
        [figures, half @ ("am" | "pm")] => (*figures, Some(*half)),
        [word] => match word.strip_suffix("am").or_else(|| word.strip_suffix("pm")) {
            Some(figures) => (figures, Some(&word[figures.len()..])),
            None => (*word, None),
        },
        _ => return None,
    };
    let (hour, minute) = match figures.split_once(':') {
        Some((hour, minute)) if minute.len() == 2 => (hour, number(minute)?),
        Some(_) => return None,
        None => (figures, 0),
    };
    if hour.len() > 2 || (half.is_none() && !figures.contains(':')) {
        return None;
    }
    let hour = number(hour)?;
    let hour = match half {
        Some(_) if !(1..=12).contains(&hour) => return Some(None),
        Some(half) => hour % 12 + if half == "pm" { 12 } else { 0 },
        None => hour,
    };
    Some((hour <= 23 && minute <= 59).then(|| format!("{hour:02}:{minute:02}")))
}

/// Digits alone, as a number.
fn number(word: &str) -> Option<i64> {
    (!word.is_empty() && word.bytes().all(|b| b.is_ascii_digit()))
        .then(|| word.parse().ok())
        .flatten()
}

/// The index of the word in `words` that `typed` starts, by three letters or more.
fn starts(words: &[&str], typed: &str) -> Option<i64> {
    (typed.len() >= 3)
        .then(|| words.iter().position(|word| word.starts_with(typed)))
        .flatten()
        .map(|at| at as i64)
}

fn weekday(typed: &str) -> Option<i64> {
    match typed {
        "weds" => Some(3),
        _ => starts(&WEEKDAYS, typed),
    }
}

/// How many days into its week `day` is, 0 the day weeks start on; 1970-01-01
/// was a Thursday.
fn into_week(day: Day, week_start: i64) -> i64 {
    (day.0 + 4 - week_start).rem_euclid(7)
}

/// The day words without a time name.
fn day_of(words: &[&str], now: Now) -> Option<String> {
    let today = now.today;
    let on = |days: i64| Some(Day(today.0 + days).to_string());
    match words {
        [word] if word.starts_with(|c: char| c.is_ascii_digit()) => written_out(word),
        [word] => {
            if let Some(target) = weekday(word) {
                return on((target - into_week(today, 0)).rem_euclid(7));
            }
            match *word {
                "tmrw" | "tmr" => on(1),
                _ => starts(&["yesterday", "today", "tomorrow"], word).and_then(|at| on(at - 1)),
            }
        }
        [how @ ("next" | "this" | "last"), word] => {
            let by = match *how {
                "next" => 1,
                "last" => -1,
                _ => 0,
            };
            // The first day of the week, month or year after or before this one.
            let week = -into_week(today, now.week_start) + by * 7;
            let (year, ..) = today.civil();
            match *word {
                _ if by == 0 => on((weekday(word)? - into_week(today, 0)).rem_euclid(7)),
                "week" => on(week),
                "month" => Some(first_of_month(today, by)?.to_string()),
                "year" => Some(Day::from_ymd(year + by, 1, 1)?.to_string()),
                _ => on(week + (weekday(word)? - now.week_start).rem_euclid(7)),
            }
        }
        ["the", "day", "after", "tomorrow"] | ["day", "after", "tomorrow"] => on(2),
        ["the", "day", "before", "yesterday"] | ["day", "before", "yesterday"] => on(-2),
        ["in", count, unit] => counted(count, unit, 1, today),
        [count, unit, "ago"] => counted(count, unit, -1, today),
        ["the", nth] => {
            let day = ordinal(nth).filter(|_| number(nth).is_none())?;
            next_on(today, day)
        }
        [name, day] | [day, name] | [day, "of", name] if starts(&MONTHS, name).is_some() => {
            next_date(today, starts(&MONTHS, name)? + 1, ordinal(day)?)
        }
        [name, day, year] | [day, name, year] | [day, "of", name, year]
            if starts(&MONTHS, name).is_some() && year.len() == 4 =>
        {
            let month = starts(&MONTHS, name)? + 1;
            Some(Day::from_ymd(number(year)?, month, ordinal(day)?)?.to_string())
        }
        _ => None,
    }
}

/// `2026-12-31` or `2026/1/5`, when it is on the calendar.
fn written_out(word: &str) -> Option<String> {
    let parts: Vec<&str> = word.split(['-', '/']).collect();
    let [year, month, day] = parts[..] else {
        return None;
    };
    if year.len() != 4 || month.len() > 2 || day.len() > 2 {
        return None;
    }
    Some(Day::from_ymd(number(year)?, number(month)?, number(day)?)?.to_string())
}

/// `5`, `12th`: a day of a month.
fn ordinal(word: &str) -> Option<i64> {
    let digits = ["st", "nd", "rd", "th"]
        .iter()
        .find_map(|end| word.strip_suffix(end))
        .unwrap_or(word);
    (digits.len() <= 2).then(|| number(digits)).flatten()
}

/// "3 weeks", "a day", "two months" from today, on (`way` 1) or back (-1).
fn counted(count: &str, unit: &str, way: i64, today: Day) -> Option<String> {
    let n = match count {
        "a" | "an" => 1,
        _ => number(count).or_else(|| {
            let at = COUNTS.iter().position(|word| *word == count)?;
            Some(at as i64 + 1)
        })?,
    };
    if n > MOST {
        return None;
    }
    match unit {
        "day" | "days" => Some(Day(today.0 + way * n).to_string()),
        "week" | "weeks" => Some(Day(today.0 + way * n * 7).to_string()),
        "month" | "months" => months_on(today, way * n),
        "year" | "years" => months_on(today, way * n * 12),
        _ => None,
    }
}

/// The first day of the month `months` after today's.
fn first_of_month(today: Day, months: i64) -> Option<Day> {
    let (year, month, _) = today.civil();
    let count = year * 12 + month - 1 + months;
    Day::from_ymd(count.div_euclid(12), count.rem_euclid(12) + 1, 1)
}

/// Today's day of the month, `months` on, or the last one when that month is
/// shorter; none past the calendar's years.
fn months_on(today: Day, months: i64) -> Option<String> {
    let (year, month, _) = first_of_month(today, months)?.civil();
    if !(1..=9999).contains(&year) {
        return None;
    }
    (1..=today.civil().2)
        .rev()
        .find_map(|day| Day::from_ymd(year, month, day))
        .map(|day| day.to_string())
}

/// The next day that is the `day`th of a month, today included.
fn next_on(today: Day, day: i64) -> Option<String> {
    (0..=2).find_map(|n| {
        let (year, month, _) = first_of_month(today, n)?.civil();
        let found = Day::from_ymd(year, month, day)?;
        (found >= today).then(|| found.to_string())
    })
}

/// The next such day and month, today included; February 29 waits for a leap year.
fn next_date(today: Day, month: i64, day: i64) -> Option<String> {
    let (year, ..) = today.civil();
    (year..=year + 8)
        .filter_map(|year| Day::from_ymd(year, month, day))
        .find(|found| *found >= today)
        .map(|found| found.to_string())
}
