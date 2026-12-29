//! A day of the calendar, for the date an exported file shows.

/// A day.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Day {
    pub year: i64,
    pub month: u32,
    pub day: u32,
}

const SECONDS: i64 = 86_400;

impl Day {
    /// A day written as `2026-03-05`; None for anything else.
    pub fn read(text: &str) -> Option<Day> {
        let mut parts = text.split('-');
        let (year, month, day) = (parts.next()?, parts.next()?, parts.next()?);
        let read = Day {
            year: year.parse().ok().filter(|year| (1..=9999).contains(year))?,
            month: month
                .parse()
                .ok()
                .filter(|month| (1..=12).contains(month))?,
            day: day.parse().ok().filter(|day| (1..=31).contains(day))?,
        };
        (parts.next().is_none() && Day::of_number(read.number()) == read).then_some(read)
    }

    /// The day in UTC of a number of seconds since 1970.
    pub fn of_unix(seconds: i64) -> Day {
        Day::of_number(seconds.div_euclid(SECONDS))
    }

    /// The days from 1 January 1970, counted in years that begin in March, so that a leap day is the last of its year.
    fn number(self) -> i64 {
        let (month, day) = (i64::from(self.month), i64::from(self.day));
        let year = self.year - i64::from(month <= 2);
        let era = year.div_euclid(400);
        let of_era = year.rem_euclid(400);
        let of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
        era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719_468
    }

    fn of_number(number: i64) -> Day {
        let shifted = number + 719_468;
        let era = shifted.div_euclid(146_097);
        let left = shifted.rem_euclid(146_097);
        let of_era = (left - left / 1460 + left / 36_524 - left / 146_096) / 365;
        let of_year = left - (365 * of_era + of_era / 4 - of_era / 100);
        let from_march = (5 * of_year + 2) / 153;
        let month = (from_march + 2) % 12 + 1;
        Day {
            year: era * 400 + of_era + i64::from(month <= 2),
            month: u32::try_from(month).unwrap_or(1),
            day: u32::try_from(of_year - (153 * from_march + 2) / 5 + 1).unwrap_or(1),
        }
    }

    /// 0 for a Sunday to 6 for a Saturday.
    pub(crate) fn weekday(self) -> usize {
        usize::try_from((self.number() + 4).rem_euclid(7)).unwrap_or(0)
    }
}
