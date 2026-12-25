//! Which to-dos are due now, as a pure function of the clock, the to-dos,
//! what was said before and how early the person wants to hear.
//!
//! A to-do's hour is one on the person's own clock (`@2026-12-28 14:00`), so
//! what was looked at last is kept as that clock showed it. Whatever became
//! due since then is said once: after sleep, a restart, a clock put forward
//! or a flight east. What is written down with an hour already gone is not.

use std::collections::{BTreeMap, HashMap};
use std::time::Duration;

use jiff::civil::DateTime;
use jiff::{ToSpan, Zoned};
use kasten_core::index::TaskRow;
use kasten_core::repeat::without_day;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// The longest the clock sleeps, so that a computer that slept or a clock
/// that was changed is noticed soon.
pub const LONGEST_SLEEP: Duration = Duration::from_secs(60);

/// How long before the last look a to-do may have been due and still count: a
/// page can reach the index a moment after its hour. Longer than one sleep.
const SLACK_MINUTES: i64 = 3;

/// Later than this it "was due".
const LATE_SECONDS: i64 = 120;

/// How long what was said is remembered: longer than any clock is put back.
const REMEMBERED_DAYS: i64 = 7;
const MOST_REMEMBERED: usize = 1000;

/// The longest name a notice carries.
const NAME_LETTERS: usize = 100;

const STAMP: &str = "%Y-%m-%dT%H:%M:%S";

/// What one vault's reminders are remembered by, on this computer only. The
/// to-dos are in it as hashes, not in words.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Said {
    /// Reminders are on since then; nothing due before is said.
    pub from: Option<String>,
    /// What the person's clock showed at the last look.
    pub looked: Option<String>,
    /// The to-dos that were said, with the hour they were due.
    pub said: BTreeMap<String, String>,
}

/// A to-do to say now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Due {
    pub row: TaskRow,
    /// Its hour is gone: the computer slept, or KastenFlow was closed.
    pub late: bool,
}

/// What one look found.
#[derive(Debug, PartialEq, Eq)]
pub struct Look {
    pub due: Vec<Due>,
    /// How long to sleep until the next look.
    pub sleep: Duration,
}

fn stamp(at: DateTime) -> String {
    at.strftime(STAMP).to_string()
}

fn read(stamp: Option<&String>) -> Option<DateTime> {
    stamp.and_then(|text| text.parse().ok())
}

fn hash(parts: &[&str]) -> String {
    let digest = Sha256::digest(parts.join("\0").as_bytes());
    digest[..12].iter().map(|b| format!("{b:02x}")).collect()
}

/// The hour on the to-do's line.
fn hour_of(row: &TaskRow) -> Option<DateTime> {
    format!("{}T{}", row.due.as_deref()?, row.at.as_deref()?)
        .parse()
        .ok()
}

/// Whether the to-do is open and names a day and an hour.
pub fn is_timed(row: &TaskRow) -> bool {
    !row.done && hour_of(row).is_some()
}

/// Reminders are off: nothing is due, and when they are turned on again
/// they start from then.
pub fn rest(said: &mut Said) {
    said.from = None;
}

/// The to-dos of `rows` to say at `now`, `lead` minutes before their hour,
/// each noted in `said` so that it is said once.
pub fn look(now: &Zoned, rows: &[TaskRow], lead: i64, said: &mut Said) -> Look {
    let clock = now.datetime();
    let from = read(said.from.as_ref()).map_or(clock, |from| from.min(clock));
    // A clock put back looks from there again; what was said stays said.
    let looked = read(said.looked.as_ref()).map_or(clock, |looked| looked.min(clock));
    let after = looked
        .checked_sub(SLACK_MINUTES.minutes())
        .map_or(from, |slack| slack.max(from));

    let mut due = Vec::new();
    let mut news = Vec::new();
    let mut sleep = LONGEST_SLEEP;
    // Several on one page at one hour are told apart by their order, not by
    // their words: a word put right is no new reminder.
    let mut order: HashMap<(&str, DateTime), usize> = HashMap::new();
    for row in rows {
        let Some(hour) = hour_of(row) else { continue };
        let nth = order.entry((&row.path, hour)).or_default();
        *nth += 1;
        if row.done {
            continue;
        }
        // An hour the clocks skip is the one after; one they repeat, the first.
        let Ok(at) = hour.to_zoned(now.time_zone().clone()) else {
            continue;
        };
        if at.datetime() <= after {
            continue;
        }
        let hour = stamp(hour);
        // By its words too, for a page that was just renamed or moved.
        let keys = [
            hash(&["place", &row.path, &hour, &nth.to_string()]),
            hash(&["words", &row.text, &hour]),
        ];
        if keys.iter().any(|key| said.said.contains_key(key)) {
            continue;
        }
        let past = now.timestamp().as_millisecond() - at.timestamp().as_millisecond();
        let ahead = -past - lead * 60_000;
        if ahead > 0 {
            sleep = sleep.min(Duration::from_millis(ahead.unsigned_abs()));
            continue;
        }
        news.extend(keys.map(|key| (key, hour.clone())));
        due.push(Due {
            row: row.clone(),
            late: past > LATE_SECONDS * 1000,
        });
    }

    said.said.extend(news);
    forget_old(&mut said.said, clock);
    said.from = Some(stamp(from));
    said.looked = Some(stamp(clock));
    due.sort_by(|a, b| (&a.row.due, &a.row.at).cmp(&(&b.row.due, &b.row.at)));
    Look { due, sleep }
}

fn forget_old(said: &mut BTreeMap<String, String>, clock: DateTime) {
    if let Ok(oldest) = clock.checked_sub(REMEMBERED_DAYS.days()) {
        let oldest = stamp(oldest);
        said.retain(|_, hour| *hour >= oldest);
    }
    if said.len() > MOST_REMEMBERED {
        let mut hours: Vec<String> = said.values().cloned().collect();
        hours.sort_unstable();
        let oldest = hours[hours.len() - MOST_REMEMBERED].clone();
        said.retain(|_, hour| *hour >= oldest);
    }
}

/// The hour as a notice says it: `14:00`, with the day when that is not today.
fn said_hour(row: &TaskRow, now: &Zoned) -> String {
    let Some(hour) = hour_of(row) else {
        return String::new();
    };
    if hour.date() == now.date() {
        hour.strftime("%H:%M").to_string()
    } else {
        hour.strftime("%H:%M on %-d %B").to_string()
    }
}

/// The to-do's own words without its day, on one line.
fn name_of(row: &TaskRow) -> String {
    let words = without_day(&row.text)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    match words.char_indices().nth(NAME_LETTERS) {
        Some((cut, _)) => format!("{}…", words[..cut].trim_end()),
        None => words,
    }
}

/// The one notice for all that is `due`; none when nothing is. It names a
/// to-do only when the person allowed that (`named`), and never several.
pub fn words(due: &[Due], now: &Zoned, named: bool) -> Option<String> {
    let first = due.first()?;
    if let [one] = due {
        let name = Some(name_of(&one.row)).filter(|name| named && !name.is_empty());
        let what = name.map_or_else(|| "A to-do".to_owned(), |name| format!("“{name}”"));
        let hour = said_hour(&one.row, now);
        return Some(if one.late {
            format!("{what} was due at {hour}")
        } else if hour_of(&one.row).is_some_and(|at| at <= now.datetime()) {
            format!("{what} is due")
        } else {
            format!("{what} is due at {hour}")
        });
    }
    let count = due.len();
    let same = due
        .iter()
        .all(|d| (&d.row.due, &d.row.at) == (&first.row.due, &first.row.at));
    Some(if due.iter().all(|d| d.late) {
        format!("{count} to-dos were due")
    } else if same && hour_of(&first.row).is_some_and(|at| at > now.datetime()) {
        format!("{count} to-dos are due at {}", said_hour(&first.row, now))
    } else {
        format!("{count} to-dos are due")
    })
}
