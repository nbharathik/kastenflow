//! Dates as Notion writes them in an export: `March 3, 2024`, with a time
//! (`2:00 PM`, `14:00`) and a time zone (`(GMT+2)`) after it, and ranges with
//! `→` between the two ends.

use super::days::parse_day;
use crate::dates::is_real_day;

/// Which comes first in `03/04/2024`. A column shows it by a number over 12.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Slashes {
    MonthFirst,
    DayFirst,
}

/// A date property's value, as KastenFlow writes it (`2024-03-03`,
/// `2024-03-03T14:00`), and the end of a range.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Moment {
    pub start: String,
    pub end: Option<String>,
    /// It named a time zone by letters, which has no offset to write.
    pub zone_lost: bool,
}

/// The spaces a program sets, narrow and unbreakable, as plain ones.
fn plain(text: &str) -> String {
    text.trim().replace(['\u{202f}', '\u{a0}', '\u{2009}'], " ")
}

/// The two ends of a range of dates.
fn range(text: &str) -> (&str, Option<&str>) {
    match text.split_once('→') {
        Some((from, to)) => (from.trim(), Some(to.trim())),
        None => (text.trim(), None),
    }
}

/// `1/31/2024` as its three parts.
fn slashed(text: &str) -> Option<[u32; 3]> {
    let day = text.split(' ').next()?;
    let mut parts = day.split('/').map(|p| (p.len(), p.parse::<u32>().ok()));
    let mut next = |least: usize, most: usize| {
        let (len, n) = parts.next()?;
        n.filter(|_| (least..=most).contains(&len))
    };
    let out = [next(1, 2)?, next(1, 2)?, next(4, 4)?];
    parts.next().is_none().then_some(out)
}

/// How a column writes its slashed dates, from all its values; none when
/// nothing in it tells the day from the month.
pub(crate) fn slashes(values: &[&str]) -> Option<Slashes> {
    let (mut first, mut second, mut unsure) = (false, false, false);
    for value in values {
        let value = plain(value);
        let (from, to) = range(&value);
        for [a, b, _] in std::iter::once(from).chain(to).filter_map(slashed) {
            first |= a > 12;
            second |= b > 12;
            unsure |= a != b;
        }
    }
    match (first, second) {
        (true, false) => Some(Slashes::DayFirst),
        (false, true) => Some(Slashes::MonthFirst),
        (false, false) if !unsure => Some(Slashes::MonthFirst),
        _ => None,
    }
}

fn day(text: &str, order: Option<Slashes>) -> Option<String> {
    let text = text.trim().trim_end_matches(',');
    if let Some([a, b, year]) = slashed(text) {
        let (month, day) = match order? {
            Slashes::MonthFirst => (a, b),
            Slashes::DayFirst => (b, a),
        };
        return Some(format!("{year:04}-{month:02}-{day:02}")).filter(|day| is_real_day(day));
    }
    [
        "MMMM D, YYYY",
        "MMM D, YYYY",
        "D MMMM YYYY",
        "D MMM YYYY",
        "YYYY-MM-DD",
        "YYYY/MM/DD",
    ]
    .iter()
    .find_map(|format| parse_day(format, text))
}

/// A time after a date, ` 2:00 PM` or ` 14:00`, as `14:00`, and its length.
fn clock(text: &str) -> Option<(String, usize)> {
    let rest = text.strip_prefix(' ')?;
    let (hour, after) = rest.split_once(':')?;
    let minute = after.get(..2)?;
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if hour.len() > 2 || !digits(hour) || !digits(minute) {
        return None;
    }
    let (hour, minute): (u32, u32) = (hour.parse().ok()?, minute.parse().ok()?);
    let len = 1 + rest.find(':')? + 3;
    let half = text.get(len..len + 3).map(str::to_uppercase);
    let (hour, len) = match half.as_deref() {
        Some(" AM") if (1..=12).contains(&hour) => (hour % 12, len + 3),
        Some(" PM") if (1..=12).contains(&hour) => (hour % 12 + 12, len + 3),
        _ => (hour, len),
    };
    (hour < 24 && minute < 60).then(|| (format!("{hour:02}:{minute:02}"), len))
}

/// `GMT+2` or `UTC` as an offset: `+02:00`.
fn offset(zone: &str) -> Option<String> {
    let rest = zone
        .strip_prefix("GMT")
        .or_else(|| zone.strip_prefix("UTC"))?;
    if rest.is_empty() {
        return Some("+00:00".to_owned());
    }
    let (sign, rest) = match rest.strip_prefix('+') {
        Some(rest) => ('+', rest),
        None => ('-', rest.strip_prefix(['-', '−'])?),
    };
    let (hours, minutes) = rest.split_once(':').unwrap_or((rest, "00"));
    let (hours, minutes): (u32, u32) = (hours.parse().ok()?, minutes.parse().ok()?);
    (hours <= 14 && minutes < 60).then(|| format!("{sign}{hours:02}:{minutes:02}"))
}

/// The time zone at the end, `(GMT+2)`, taken off: its offset, and whether
/// it is one without.
fn zone(text: &str) -> (&str, Option<String>, bool) {
    let named = text
        .strip_suffix(')')
        .and_then(|rest| rest.rsplit_once(" ("))
        .filter(|(_, zone)| {
            let letters = zone.chars().take_while(char::is_ascii_uppercase).count();
            (2..=5).contains(&letters)
                && zone
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "+-−:".contains(c))
        });
    match named {
        Some((rest, zone)) => match offset(zone) {
            Some(offset) => (rest.trim_end(), Some(offset), false),
            None => (rest.trim_end(), None, true),
        },
        None => (text, None, false),
    }
}

/// One end: its day, and the time with the offset.
fn end(text: &str, order: Option<Slashes>) -> Option<(String, String)> {
    let (text, offset, _) = zone(text);
    let timed = |time: String| format!("T{time}{}", offset.clone().unwrap_or_default());
    if let Some(day) = day(text, order) {
        // A zone without a time says nothing a day could keep.
        return offset.is_none().then_some((day, String::new()));
    }
    let (at, time) = text.match_indices(' ').find_map(|(at, _)| {
        let (time, len) = clock(&text[at..])?;
        (at + len == text.len()).then_some((at, time))
    })?;
    Some((day(&text[..at], order)?, timed(time)))
}

/// A whole value as a date or a range, with nothing left over; none when
/// some of it would be lost.
pub(crate) fn moment(text: &str, order: Option<Slashes>) -> Option<Moment> {
    let text = plain(text);
    let (from, to) = range(&text);
    // As a formula may write it already.
    let iso = |s: &str| {
        let time = s.get(10..16)?;
        (s.get(..10).is_some_and(is_real_day)
            && time.starts_with('T')
            && time.as_bytes()[3] == b':'
            && s.is_ascii()
            && !s.contains(' '))
        .then(|| (s[..10].to_owned(), s[10..].to_owned()))
    };
    let (day, mut time) = iso(from).or_else(|| end(from, order))?;
    // The zone may stand once, after the end, for both.
    if let (true, Some(zone)) = (time.len() == 6, to.and_then(|to| zone(to).1)) {
        time.push_str(&zone);
    }
    let until = match to {
        None => None,
        // `9:00 AM → 10:00 AM`: the same day.
        Some(to) => Some(match iso(to).or_else(|| end(to, order)) {
            Some((day, time)) => format!("{day}{time}"),
            None => {
                let (_, time) = end(&format!("{day} {to}"), order)?;
                format!("{day}{time}")
            }
        }),
    };
    Some(Moment {
        start: format!("{day}{time}"),
        end: until,
        zone_lost: zone(from).2 || to.is_some_and(|to| zone(to).2),
    })
}

/// A date at the start of `text` as a mention writes it (`September 20, 2026
/// 2:00 PM`): the day, the time, and how long it is.
pub(crate) fn notion_moment(text: &str) -> Option<(String, Option<String>, usize)> {
    let digits = text.find(|c: char| c.is_ascii_digit() || c == '\n')?;
    let year = text[digits..].find(", ")? + digits + 2;
    let end = year + 4;
    let written = text.get(..end).filter(|_| digits <= 10)?;
    let day = parse_day("MMMM D, YYYY", written).or_else(|| parse_day("MMM D, YYYY", written))?;
    match clock(&text[end..]) {
        Some((time, len)) => Some((day, Some(time), end + len)),
        None => Some((day, None, end)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str) -> Option<(String, Option<String>)> {
        moment(text, slashes(&[text])).map(|m| (m.start, m.end))
    }

    #[test]
    fn reads_days_times_and_ranges_whole() {
        let one = |text: &str| read(text).map(|(start, _)| start);
        assert_eq!(one("March 3, 2024").as_deref(), Some("2024-03-03"));
        assert_eq!(
            one("August 2, 2026 10:30 AM").as_deref(),
            Some("2026-08-02T10:30")
        );
        assert_eq!(
            one("March 3, 2024 12:05\u{202f}AM").as_deref(),
            Some("2024-03-03T00:05")
        );
        assert_eq!(
            one("March 3, 2024 14:00 (GMT+5:30)").as_deref(),
            Some("2024-03-03T14:00+05:30")
        );
        assert_eq!(one("2024/03/03").as_deref(), Some("2024-03-03"));
        assert_eq!(
            one("2024-03-03T09:00:00.000Z").as_deref(),
            Some("2024-03-03T09:00:00.000Z")
        );
        for other in [
            "2026-09-20 or so",
            "Größe 2026",
            "March 3, 2024 maybe",
            "→",
            "February 30, 2024",
            "March 3, 2024 (later)",
        ] {
            assert_eq!(read(other), None, "{other}");
        }
        assert_eq!(
            read("March 3, 2024 → March 9, 2024"),
            Some(("2024-03-03".into(), Some("2024-03-09".into())))
        );
        assert_eq!(
            read("March 3, 2024 9:00 AM → 10:15 AM"),
            Some(("2024-03-03T09:00".into(), Some("2024-03-03T10:15".into())))
        );
        assert_eq!(
            read("March 3, 2024 9:00 AM → 10:00 AM (GMT-3)"),
            Some((
                "2024-03-03T09:00-03:00".into(),
                Some("2024-03-03T10:00-03:00".into())
            ))
        );
        assert_eq!(read("March 3, 2024 → soon"), None);
        assert!(
            moment("March 3, 2024 9:00 AM (EST)", None)
                .unwrap()
                .zone_lost
        );
    }

    #[test]
    fn a_slashed_day_is_never_guessed() {
        assert_eq!(slashes(&["03/04/2024"]), None);
        assert_eq!(
            slashes(&["03/04/2024", "31/01/2024"]),
            Some(Slashes::DayFirst)
        );
        assert_eq!(
            slashes(&["03/04/2024", "1/31/2024"]),
            Some(Slashes::MonthFirst)
        );
        assert_eq!(slashes(&["13/01/2024", "1/31/2024"]), None);
        assert_eq!(
            moment("03/04/2024", Some(Slashes::DayFirst)).unwrap().start,
            "2024-04-03"
        );
    }

    #[test]
    fn reads_mentioned_days() {
        let moment = |text: &str| {
            notion_moment(text).map(|(day, time, len)| (day, time, text[len..].to_owned()))
        };
        assert_eq!(
            moment("September 20, 2026 2:05 PM, then"),
            Some(("2026-09-20".into(), Some("14:05".into()), ", then".into()))
        );
        assert_eq!(
            moment("Sep 2, 2026"),
            Some(("2026-09-02".into(), None, String::new()))
        );
        assert_eq!(moment("ana about it, 2026"), None);
    }
}
