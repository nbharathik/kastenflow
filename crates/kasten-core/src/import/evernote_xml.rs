//! Reading Evernote's XML where it stands, without a tree of it: a notebook
//! with its pictures is one file of up to a gigabyte.

use crate::clip::decode;
use crate::time::Instant;

/// What stands between `<name …>` and `</name>` from `from` on, and where it starts.
pub(super) fn within<'a>(text: &'a str, name: &str, from: usize) -> Option<(usize, &'a str)> {
    let open = format!("<{name}");
    let mut at = from;
    loop {
        at += text.get(at..)?.find(&open)?;
        let after = &text[at + open.len()..];
        if after.starts_with(['>', ' ', '\n', '\r', '\t']) {
            break;
        }
        at += open.len();
    }
    let start = at + text[at..].find('>')? + 1;
    if text[..start].ends_with("/>") {
        return Some((start, ""));
    }
    let end = start + text[start..].find(&format!("</{name}>"))?;
    Some((start, &text[start..end]))
}

/// Everything between `<name>` and `</name>`, with where each starts.
pub(super) fn each<'a>(text: &'a str, name: &'a str) -> impl Iterator<Item = (usize, &'a str)> {
    let mut from = 0;
    std::iter::from_fn(move || {
        let (start, inner) = within(text, name, from)?;
        from = start + inner.len();
        Some((start, inner))
    })
}

pub(super) fn value(text: &str, name: &str) -> Option<String> {
    let (_, inner) = within(text, name, 0)?;
    let inner = decode(inner).trim().to_owned();
    (!inner.is_empty()).then_some(inner)
}

/// `20261002T091500Z` as milliseconds since 1970.
pub(super) fn millis(stamp: &str) -> Option<u64> {
    let part = |from: usize, to: usize| stamp.get(from..to)?.parse::<i64>().ok();
    let (y, m, d) = (part(0, 4)?, part(4, 6)?, part(6, 8)?);
    let (h, min, s) = (part(9, 11)?, part(11, 13)?, part(13, 15)?);
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    // Days since 1970, counting years from March so leap days come last.
    let y = if m <= 2 { y - 1 } else { y };
    let year_day = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    let days = 365 * y + y / 4 - y / 100 + y / 400 + year_day - 719_468;
    u64::try_from((days * 86_400 + h * 3_600 + min * 60 + s) * 1_000).ok()
}

/// A moment as the person's day and the time on their clock, or in UTC when
/// their zone is not known.
pub(super) fn moment(stamp: &str) -> Option<(String, String)> {
    let at = Instant {
        millis: millis(stamp)?,
    };
    let clock = at
        .clock()
        .unwrap_or_else(|| format!("{}:{} UTC", &stamp[9..11], &stamp[11..13]));
    Some((at.day(), clock))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_evernotes_times() {
        assert_eq!(millis("19700102T000001Z"), Some(86_401_000));
        assert_eq!(millis("20240229T120000Z"), Some(1_709_208_000_000));
        assert_eq!(millis("soon"), None);
        assert_eq!(
            moment("20261005T143000Z"),
            Some(("2026-10-05".to_owned(), "14:30 UTC".to_owned()))
        );
    }

    #[test]
    fn finds_what_is_between_tags() {
        let text =
            "<notes/><note><title>A</title></note><note a=\"1\"><title>B &amp; C</title></note>";
        let titles: Vec<_> = each(text, "note")
            .filter_map(|(_, n)| value(n, "title"))
            .collect();
        assert_eq!(titles, ["A", "B & C"]);
    }
}
