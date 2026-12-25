//! Moments, and the day they fall on for the person. A note's stamp carries
//! the person's own offset from UTC (`2026-12-24T21:30:00+13:00`), so the day
//! it names is the day it was where they were; what only programs read
//! (sidecars, proposals, the trash's folders) stays in UTC.
//!
//! There is no time-zone database here. Whoever runs the core (the app, the
//! command line, the MCP server) says once how far from UTC this computer is
//! at a given moment (`use_zone`); without that everything is UTC, ending in
//! `Z`.

use std::cell::Cell;
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// How many seconds east of UTC the clocks stand at a moment, given in
/// seconds since the Unix epoch: summer time is not winter time.
pub type Zone = fn(i64) -> i32;

static ZONE: RwLock<Option<Zone>> = RwLock::new(None);

thread_local! {
    /// A zone for this thread alone, over the computer's: for tests, which
    /// run side by side.
    static HERE: Cell<Option<Zone>> = const { Cell::new(None) };
}

/// Sets the zone this process writes stamps and tells days in.
pub fn use_zone(zone: Zone) {
    *ZONE.write().unwrap_or_else(|e| e.into_inner()) = Some(zone);
}

/// Runs `run` with this thread in `zone`, for tests.
#[doc(hidden)]
pub fn in_zone<T>(zone: Zone, run: impl FnOnce() -> T) -> T {
    struct Back(Option<Zone>);
    impl Drop for Back {
        fn drop(&mut self) {
            HERE.with(|here| here.set(self.0));
        }
    }
    let _back = Back(HERE.with(|here| here.replace(Some(zone))));
    run()
}

fn zone() -> Option<Zone> {
    HERE.with(Cell::get)
        .or_else(|| *ZONE.read().unwrap_or_else(|e| e.into_inner()))
}

/// What tells one zone from another, for a reader that keeps days worked out
/// in one: its offsets in January and July over many years.
pub(crate) fn zone_mark() -> String {
    let Some(zone) = zone() else {
        return "utc".to_owned();
    };
    let half_year = 15_778_800;
    // From January 2000 to 2050.
    (0..100)
        .map(|i| (zone(946_684_800 + i * half_year) / 60).to_string())
        .collect::<Vec<_>>()
        .join(",")
}

/// The day it is now where the person is, `YYYY-MM-DD`.
pub fn today() -> String {
    Instant::now().day()
}

/// The first moment of `day` (`YYYY-MM-DD`) where the person is; none for a
/// day that is not on the calendar or before 1970.
pub fn start_of_day(day: &str) -> Option<Instant> {
    if !crate::dates::is_real_day(day) {
        return None;
    }
    let midnight = crate::policy::parse_time(day)?;
    let at = |offset: i64| Instant {
        millis: u64::try_from(midnight as i64 - offset * 1000).unwrap_or(0),
    };
    let Some(zone) = zone() else {
        return Some(at(0));
    };
    // The clocks may change on this very day, so both offsets around it are
    // tried; the first moment that is on the day wins.
    let secs = (midnight / 1000) as i64;
    [-86_400, 86_400]
        .map(|near| at(i64::from(zone(secs + near))))
        .into_iter()
        .filter(|start| start.day() == day)
        .min_by_key(|start| start.millis)
        .or_else(|| Some(at(i64::from(zone(secs)))))
}

/// Seconds and milliseconds since the Unix epoch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Instant {
    pub millis: u64,
}

impl Instant {
    pub fn now() -> Instant {
        let millis = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64);
        Instant { millis }
    }

    /// The offset from UTC here at this moment, in whole minutes.
    pub(crate) fn offset(self) -> Option<i32> {
        zone().map(|zone| zone((self.millis / 1000) as i64).div_euclid(60))
    }

    fn civil(self, offset: i32) -> (i64, u32, u32, u32, u32, u32) {
        let secs = (self.millis / 1000) as i64 + i64::from(offset) * 60;
        let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
        // Howard Hinnant's days-to-civil algorithm.
        let z = days + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z.rem_euclid(146_097);
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
        let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
        let year = yoe + era * 400 + i64::from(month <= 2);
        (
            year,
            month,
            day,
            (rem / 3600) as u32,
            (rem % 3600 / 60) as u32,
            (rem % 60) as u32,
        )
    }

    /// `2026-09-24T08:12:05Z`: UTC, for what programs read. A note's own
    /// `created` and `updated` are a `stamp`.
    pub fn rfc3339(self) -> String {
        let (y, mo, d, h, mi, s) = self.civil(0);
        format!("{y:04}-{mo:02}-{d:02}T{h:02}:{mi:02}:{s:02}Z")
    }

    /// `2026-09-24T10:12:05+02:00`: the person's own clock and its offset
    /// from UTC, as a note's frontmatter keeps it.
    pub fn stamp(self) -> String {
        let Some(offset) = self.offset() else {
            return self.rfc3339();
        };
        let (y, mo, d, h, mi, s) = self.civil(offset);
        let sign = if offset < 0 { '-' } else { '+' };
        let away = offset.abs();
        format!(
            "{y:04}-{mo:02}-{d:02}T{h:02}:{mi:02}:{s:02}{sign}{:02}:{:02}",
            away / 60,
            away % 60
        )
    }

    /// The day it is for the person, `2026-09-24`.
    pub fn day(self) -> String {
        let (y, mo, d, ..) = self.civil(self.offset().unwrap_or(0));
        format!("{y:04}-{mo:02}-{d:02}")
    }

    /// The time on the person's clock, `10:12`; none when their zone is not
    /// known.
    pub fn clock(self) -> Option<String> {
        let (_, _, _, h, mi, _) = self.civil(self.offset()?);
        Some(format!("{h:02}:{mi:02}"))
    }

    /// `2026-09-24 08-12` on the person's clock, for names shown to people.
    pub fn file_stamp(self) -> String {
        let (y, mo, d, h, mi, _) = self.civil(self.offset().unwrap_or(0));
        format!("{y:04}-{mo:02}-{d:02} {h:02}-{mi:02}")
    }

    /// `20260924T081205Z`, for folder names that sort.
    pub fn compact(self) -> String {
        let (y, mo, d, h, mi, s) = self.civil(0);
        format!("{y:04}{mo:02}{d:02}T{h:02}{mi:02}{s:02}Z")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_utc_dates() {
        let t = Instant {
            millis: 1_758_701_525_000,
        };
        assert_eq!(t.rfc3339(), "2025-09-24T08:12:05Z");
        assert_eq!(t.file_stamp(), "2025-09-24 08-12");
        assert_eq!(t.compact(), "20250924T081205Z");
        assert_eq!(Instant { millis: 0 }.rfc3339(), "1970-01-01T00:00:00Z");
        assert_eq!(
            Instant {
                millis: 951_782_400_000
            }
            .rfc3339(),
            "2000-02-29T00:00:00Z"
        );
    }

    fn at(text: &str) -> Instant {
        Instant {
            millis: crate::policy::parse_time(text).unwrap(),
        }
    }

    #[test]
    fn a_stamp_carries_the_persons_offset_and_day() {
        let evening = at("2026-12-24T08:30:00Z");
        in_zone(
            |_| 13 * 3600,
            || {
                assert_eq!(evening.stamp(), "2026-12-24T21:30:00+13:00");
                assert_eq!(at("2026-12-24T11:30:00Z").day(), "2026-12-25");
                assert_eq!(at("2026-12-24T11:30:00Z").clock().unwrap(), "00:30");
            },
        );
        in_zone(
            |_| -(9 * 3600 + 1800),
            || {
                assert_eq!(evening.stamp(), "2026-12-23T23:00:00-09:30");
                assert_eq!(evening.day(), "2026-12-23");
                assert_eq!(evening.file_stamp(), "2026-12-23 23-00");
                // What programs read stays in UTC.
                assert_eq!(evening.rfc3339(), "2026-12-24T08:30:00Z");
            },
        );
        in_zone(
            |_| 0,
            || assert_eq!(evening.stamp(), "2026-12-24T08:30:00+00:00"),
        );
        // Nobody said where the person is: UTC, and it says so.
        assert_eq!(evening.stamp(), "2026-12-24T08:30:00Z");
        assert_eq!(evening.clock(), None);
    }

    #[test]
    fn a_day_begins_at_the_persons_midnight_also_when_the_clocks_change() {
        // Los Angeles in 2026: summer time from 8 March 10:00 UTC to 1 November 09:00 UTC.
        fn los_angeles(at: i64) -> i32 {
            if (1_772_964_000..1_793_523_600).contains(&at) {
                -7 * 3600
            } else {
                -8 * 3600
            }
        }
        in_zone(los_angeles, || {
            for (day, start) in [
                ("2026-03-08", "2026-03-08T08:00:00Z"),
                ("2026-03-09", "2026-03-09T07:00:00Z"),
                ("2026-11-01", "2026-11-01T07:00:00Z"),
                ("2026-11-02", "2026-11-02T08:00:00Z"),
            ] {
                let first = start_of_day(day).unwrap();
                assert_eq!(first.rfc3339(), start);
                assert_eq!(first.day(), day);
            }
        });
        // Clocks that jump from midnight to one: the day starts at one.
        in_zone(
            |at| if at < 1_772_928_000 { 0 } else { 3600 },
            || {
                let first = start_of_day("2026-03-08").unwrap();
                assert_eq!(first.clock().unwrap(), "01:00");
                assert_eq!(first.day(), "2026-03-08");
            },
        );
        assert_eq!(start_of_day("2026-02-30"), None);
        assert_eq!(
            start_of_day("2026-02-28").unwrap().rfc3339(),
            "2026-02-28T00:00:00Z"
        );
    }
}
