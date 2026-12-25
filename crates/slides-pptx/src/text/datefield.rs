//! Today's date as a PowerPoint date field. PowerPoint offers a handful of formats, named
//! `datetime1` to `datetime8`; a format of the editor is written as the nearest of them, and the
//! field shows the day the file is opened. Until a program does that, its words are the day the file was written.

use crate::Day;

const MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];
const WEEKDAYS: [&str; 7] = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
];
/// The parts of a format that stand for something, the longer of two that begin alike first.
const PARTS: [&str; 10] = [
    "yyyy", "yy", "MMMM", "MMM", "MM", "M", "dd", "d", "EEEE", "EEE",
];

/// What a day looks like in a format, by the rules of the editor's `formatDate`.
pub fn shown(format: &str, day: Day) -> String {
    let month = MONTHS[(day.month.clamp(1, 12) - 1) as usize];
    let weekday = WEEKDAYS[day.weekday()];
    let mut out = String::new();
    let mut rest = format;
    while let Some(first) = rest.chars().next() {
        let Some(part) = PARTS.iter().find(|part| rest.starts_with(**part)) else {
            out.push(first);
            rest = &rest[first.len_utf8()..];
            continue;
        };
        out.push_str(&match *part {
            "yyyy" => day.year.to_string(),
            "yy" => format!("{:02}", day.year.rem_euclid(100)),
            "MMMM" => month.to_owned(),
            "MMM" => month[..3].to_owned(),
            "MM" => format!("{:02}", day.month),
            "M" => day.month.to_string(),
            "dd" => format!("{:02}", day.day),
            "d" => day.day.to_string(),
            "EEEE" => weekday.to_owned(),
            _ => weekday[..3].to_owned(),
        });
        rest = &rest[part.len()..];
    }
    out
}

/// Whether PowerPoint has a field for a format: it has none for a year alone, and would show a whole date.
pub fn has_field(format: &str) -> bool {
    format.contains(['M', 'd', 'E'])
}

/// The field type that is nearest to a format written with `yyyy`, `MMMM`, `MMM`, `MM`, `dd`, `d`
/// and `EEEE`.
pub fn field_type(format: &str) -> &'static str {
    let has = |part: &str| format.contains(part);
    if has("EEEE") {
        "datetime2"
    } else if has("MMMM") && has("d") && format.find('d') < format.find("MMMM") {
        "datetime3"
    } else if has("MMMM") && has("d") {
        "datetime4"
    } else if has("MMMM") {
        "datetime6"
    } else if has("MMM") {
        "datetime5"
    } else {
        "datetime1"
    }
}

#[cfg(test)]
mod tests {
    use super::{field_type, has_field, shown};
    use crate::Day;

    #[test]
    fn a_format_is_the_nearest_field_powerpoint_has() {
        assert_eq!(field_type("d MMMM yyyy"), "datetime3");
        assert_eq!(field_type("MMMM d, yyyy"), "datetime4");
        assert_eq!(field_type("EEEE, MMMM d, yyyy"), "datetime2");
        assert_eq!(field_type("MMMM yyyy"), "datetime6");
        assert_eq!(field_type("d-MMM-yy"), "datetime5");
        assert_eq!(field_type("yyyy-MM-dd"), "datetime1");
        assert!(has_field("d MMMM") && !has_field("yyyy"));
    }

    #[test]
    fn a_day_is_written_as_the_editor_writes_it() {
        let day = Day::read("2026-03-05").unwrap_or_else(|| panic!("a day"));
        for (format, words) in [
            ("d MMMM yyyy", "5 March 2026"),
            ("EEEE, d MMMM yyyy", "Thursday, 5 March 2026"),
            ("dd/MM/yyyy", "05/03/2026"),
            ("MMM d, yy", "Mar 5, 26"),
            ("yyyy", "2026"),
            ("M · EEE", "3 · Thu"),
        ] {
            assert_eq!(shown(format, day), words, "{format}");
        }
    }

    #[test]
    fn only_a_day_of_the_calendar_is_read_and_seconds_give_the_same_one() {
        for wrong in [
            "",
            "2026",
            "2026-13-01",
            "2026-02-30",
            "x-1-1",
            "2026-1-1-1",
        ] {
            assert_eq!(Day::read(wrong), None, "{wrong}");
        }
        assert_eq!(
            Day::of_unix(0),
            Day {
                year: 1970,
                month: 1,
                day: 1
            }
        );
        assert_eq!(Some(Day::of_unix(1_709_164_800)), Day::read("2024-02-29"));
    }
}
