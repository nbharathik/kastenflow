//! When a time comes round, on the clock of where the person is. A time an
//! hour of which does not exist that day (the clocks go forward) is the first
//! moment after it; one that comes twice (they go back) is the first.

use super::check::minutes_of;
use super::{Every, Weekday, When};
use crate::dates::days_in_month;
use crate::time::Instant;

const DAY: i64 = 24 * 60;
/// How far to look: a day of the month comes round within two.
const AROUND: i64 = 63;

/// The first time after `after`; none for what no clock starts.
pub fn next_after(when: &When, after: Instant) -> Option<Instant> {
    let (today, at) = (day_of(after), at_of(when)?);
    (-1..=AROUND)
        .filter(|ahead| falls_on(when, today + ahead))
        .filter_map(|ahead| moment(today + ahead, at))
        .find(|slot| slot.millis > after.millis)
}

/// The newest time that has come by `now`.
pub fn last_at(when: &When, now: Instant) -> Option<Instant> {
    last_slot(when, now).map(|(slot, _)| slot)
}

/// `last_at` with the day it stands for, `YYYY-MM-DD`.
pub(super) fn last_slot(when: &When, now: Instant) -> Option<(Instant, String)> {
    let (today, at) = (day_of(now), at_of(when)?);
    (-1..=AROUND)
        .map(|back| today - back)
        .filter(|day| falls_on(when, *day))
        .find_map(|day| {
            let slot = moment(day, at).filter(|slot| slot.millis <= now.millis)?;
            Some((slot, name_of(day)))
        })
}

fn at_of(when: &When) -> Option<i64> {
    match when {
        When::Time { at, .. } => minutes_of(at).map(i64::from),
        _ => None,
    }
}

/// Minutes from UTC at a moment given in minutes since the epoch.
fn offset(minute: i64) -> i64 {
    at_minute(minute)
        .and_then(Instant::offset)
        .unwrap_or(0)
        .into()
}

fn at_minute(minute: i64) -> Option<Instant> {
    let millis = u64::try_from(minute).ok()?.checked_mul(60_000)?;
    Some(Instant { millis })
}

/// The day it is for the person, in days since the epoch.
fn day_of(at: Instant) -> i64 {
    let minute = (at.millis / 60_000) as i64;
    (minute + offset(minute)).div_euclid(DAY)
}

fn name_of(day: i64) -> String {
    let midnight = at_minute(day * DAY).map(Instant::rfc3339);
    midnight.map_or_else(String::new, |text| text[..10].to_owned())
}

/// The first moment the person's clock shows `at` or later on `day`.
fn moment(day: i64, at: i64) -> Option<Instant> {
    let wall = day * DAY + at;
    // The clocks may change that very day, so both offsets around it count.
    let (before, after) = (offset(wall - DAY), offset(wall + DAY));
    (wall - before.max(after)..=wall - before.min(after))
        .find(|minute| minute + offset(*minute) >= wall)
        .and_then(at_minute)
}

fn falls_on(when: &When, day: i64) -> bool {
    let When::Time {
        every,
        days,
        day: of_month,
        ..
    } = when
    else {
        return false;
    };
    match every {
        Every::Day => true,
        Every::Week => days.contains(&weekday(day)),
        Every::Month => {
            let name = name_of(day);
            let number = |from: usize, to: usize| {
                let part = name.get(from..to).and_then(|part| part.parse::<u32>().ok());
                part.unwrap_or(0)
            };
            let last = days_in_month(number(0, 4), number(5, 7));
            of_month.is_some_and(|wanted| number(8, 10) == u32::from(wanted).min(last))
        }
    }
}

fn weekday(day: i64) -> Weekday {
    use Weekday::{Friday, Monday, Saturday, Sunday, Thursday, Tuesday, Wednesday};
    // The epoch was a Thursday.
    match (day + 3).rem_euclid(7) {
        0 => Monday,
        1 => Tuesday,
        2 => Wednesday,
        3 => Thursday,
        4 => Friday,
        5 => Saturday,
        _ => Sunday,
    }
}
