//! Each value by the shape the table gives its setting.

use super::super::parse::{Part, Setting};
use super::super::parts::{SettingInfo, Shape, info};
use super::super::sums::{calc_of, slug};
use super::{Found, short};
use crate::tags::formula::Day;

/// A number as it is written in a widget: digits, a point, a minus.
pub(super) fn number(text: &str) -> Option<f64> {
    let digits = text.strip_prefix('-').unwrap_or(text);
    let plain = digits.chars().all(|c| c.is_ascii_digit() || c == '.');
    (plain && !digits.is_empty() && !digits.starts_with('.') && !digits.ends_with('.'))
        .then(|| text.parse::<f64>().ok())
        .flatten()
        .filter(|n| n.is_finite())
}

/// `YYYY-MM-DD` and nothing after it.
fn day(text: &str) -> Option<Day> {
    (text.len() == 10).then(|| Day::parse(text)).flatten()
}

fn time(text: &str) -> bool {
    let two = |t: &str, below: u8| {
        t.len() == 2
            && t.bytes().all(|b| b.is_ascii_digit())
            && t.parse::<u8>().is_ok_and(|n| n < below)
    };
    text.split_once(':')
        .is_some_and(|(hours, minutes)| two(hours, 24) && two(minutes, 60))
}

fn moment(text: &str) -> bool {
    match text.split_once([' ', 'T']) {
        Some((d, t)) => day(d).is_some() && time(t.trim()),
        None => day(text).is_some(),
    }
}

/// `1h 30m`, `25m`, `90s`: each unit once, the larger first.
fn duration(text: &str) -> bool {
    let mut units = "hms".chars();
    let mut digits = 0;
    let mut some = false;
    for c in text.to_lowercase().chars().filter(|c| *c != ' ') {
        if c.is_ascii_digit() {
            digits += 1;
        } else if (1..=6).contains(&digits) && units.any(|unit| unit == c) {
            digits = 0;
            some = true;
        } else {
            return false;
        }
    }
    some && digits == 0
}

/// A zone by its shape (`Area/City`, `UTC`); whether there is one of that name
/// is known only where it is drawn.
fn zone(text: &str) -> bool {
    let zone = text.rsplit_once('=').map_or(text, |(_, zone)| zone).trim();
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '+');
    matches!(zone, "UTC" | "GMT")
        || (zone.contains('/')
            && zone.starts_with(|c: char| c.is_ascii_uppercase())
            && zone
                .split('/')
                .all(|part| !part.is_empty() && part.chars().all(plain)))
}

fn days(text: &str) -> bool {
    text.split(',')
        .map(str::trim)
        .all(|one| match one.split_once("..") {
            Some((from, to)) => matches!(
                (day(from.trim()), day(to.trim())),
                (Some(from), Some(to)) if from <= to
            ),
            None => day(one).is_some(),
        })
}

fn wrong_number(value: &str, info: &SettingInfo) -> Option<String> {
    let Some(n) = number(value) else {
        return Some("is a number in digits, such as 1250.5, with no unit".to_owned());
    };
    match (info.min, info.max) {
        (Some(min), Some(max)) if n < min || n > max => Some(format!("goes from {min} to {max}")),
        (Some(min), None) if n < min => Some(format!("is {min} or more")),
        (None, Some(max)) if n > max => Some(format!("is {max} or less")),
        _ => None,
    }
}

/// What the setting should be instead, when the value is not that.
fn wrong(value: &str, info: &SettingInfo) -> Option<String> {
    let unless = |good: bool, words: &str| (!good).then(|| words.to_owned());
    match info.shape {
        Shape::Number => wrong_number(value, info),
        Shape::Choice => {
            let good = info.options.iter().any(|o| o.eq_ignore_ascii_case(value));
            (!good).then(|| format!("is one of: {}", info.options.join(", ")))
        }
        Shape::YesNo => unless(
            ["yes", "no"].iter().any(|o| o.eq_ignore_ascii_case(value)),
            "is yes or no",
        ),
        Shape::Moment => unless(
            moment(value),
            "is a day such as 2026-12-31 or 2026-12-31 18:00",
        ),
        Shape::Duration => unless(duration(value), "is a time such as 25m, 1h 30m or 90s"),
        Shape::Zone => unless(
            zone(value),
            "is a time zone such as Europe/Paris, or Tokyo = Asia/Tokyo",
        ),
        Shape::Days => unless(
            days(value),
            "is a list of days such as 2026-12-01, 2026-12-03..2026-12-06",
        ),
        Shape::Numbers => unless(
            value
                .split(',')
                .all(|n| n.trim().parse::<usize>().is_ok_and(|n| n > 0)),
            "is a list of numbers from 1, such as 1, 3",
        ),
        Shape::Where => unless(
            value
                .split_once('=')
                .is_some_and(|(name, _)| !name.trim().is_empty()),
            "is a property and its value, such as status = Doing",
        ),
        Shape::Option => unless(
            !value.starts_with('='),
            "is a name, or a name and a number, such as Mile = 1.609",
        ),
        Shape::Name => unless(
            !value.is_empty() && slug(value) == value.to_lowercase(),
            "is letters, digits and _ only, such as interest_rate",
        ),
        Shape::Calc => unless(
            calc_of(value).is_some(),
            "is a column and its formula, such as Score = cost * 3",
        ),
        // A formula has its own look (`sums`); words and cells may be anything.
        Shape::Formula | Shape::Text | Shape::Cells => None,
    }
}

fn say(setting: &Setting, should: &str, found: &mut Found) {
    let value = short(&setting.value);
    found.add(
        setting.line,
        format!("{} {should}; “{value}” is not", setting.key),
    );
}

/// The values of a part that can be told wrong by the table alone.
pub(super) fn values(part: &Part, found: &mut Found) {
    let Some(known) = info(&part.kind) else {
        return;
    };
    for setting in &part.settings {
        if setting.value.is_empty() {
            continue;
        }
        if setting.key == "version" && number(&setting.value) != Some(1.0) {
            say(setting, "is 1", found);
        }
        if let Some(info) = known.settings.get(&setting.key)
            && let Some(should) = wrong(&setting.value, info)
        {
            say(setting, &should, found);
        }
    }
}

/// A field's value by the type the field has.
pub(super) fn field(part: &Part, found: &mut Found) {
    let Some(value) = part.all("value").next().filter(|s| !s.value.is_empty()) else {
        return;
    };
    match part.one("type").map(str::to_lowercase).as_deref() {
        None | Some("number") if number(&value.value).is_none() => {
            let should = "is a number in digits here (type: text is for words, type: day for days)";
            say(value, should, found);
        }
        Some("day") if day(&value.value).is_none() => {
            say(value, "is a day such as 2026-12-31 here", found);
        }
        _ => {}
    }
}
