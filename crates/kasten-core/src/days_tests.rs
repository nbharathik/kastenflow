use serde_json::Value;

use super::*;
use crate::time::{Zone, in_zone};

fn cases() -> Value {
    serde_json::from_str(include_str!("../../../fixtures/days/days.json")).unwrap()
}

/// The zones the cases name, as the core is told them: seconds east of UTC.
fn zone(name: &str) -> Zone {
    match name {
        "UTC" => |_| 0,
        "Pacific/Kiritimati" => |_| 14 * 3600,
        // Summer time in 2026: 8 March 10:00 to 1 November 09:00 UTC.
        "America/Los_Angeles" => |at| {
            if (1_772_964_000..1_793_523_600).contains(&at) {
                -7 * 3600
            } else {
                -8 * 3600
            }
        },
        other => panic!("no zone called {other}"),
    }
}

#[test]
fn a_stamp_names_the_day_it_was_where_it_was_written() {
    for case in cases()["stamps"].as_array().unwrap() {
        let stamp = case["stamp"].as_str().unwrap();
        for name in ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"] {
            let wanted = case["day"][name].as_str().map(str::to_owned);
            let found = in_zone(zone(name), || day_of(stamp));
            assert_eq!(found, wanted, "{stamp:?} in {name}: {}", case["why"]);
        }
    }
}

#[test]
fn every_word_covers_its_days() {
    let all = cases();
    let words = all["words"].as_array().unwrap();
    for case in words {
        let text = |key: &str| case[key].as_str().map(str::to_owned);
        let found = span(
            &text("word").unwrap(),
            &text("today").unwrap(),
            case["weekStart"].as_i64().unwrap(),
        );
        let wanted = DateRange {
            from: text("from"),
            to: text("to"),
        };
        assert_eq!(found, Some(wanted), "{case}");
    }
    for word in DAY_WORDS {
        assert!(words.iter().any(|case| case["word"] == word), "{word}");
    }
    assert_eq!(span("someday", "2026-12-24", 1), None);
}

#[test]
fn a_query_reads_words_as_of_the_persons_today() {
    in_zone(
        |_| 14 * 3600,
        || {
            let today = crate::time::today();
            let read = read_range("today").unwrap();
            assert!(read.holds(&today));
            assert!(!read.holds(&add_days(&today, 1)));
            assert!(read_range("overdue").unwrap().holds("2001-01-01"));
        },
    );
    assert_eq!(read_range("2026-10"), DateRange::parse("2026-10"));
    assert_eq!(read_range("soon"), None);
}
