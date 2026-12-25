//! To-dos that come back: `- [ ] Water the plants every monday @2026-12-28`.
//! The rule is the plain words at the end of the to-do's line. Ticking such
//! a to-do keeps the done line and writes the next one under it with its new
//! day; unticking takes that next one back while nobody has touched it.
//!
//! Nothing is guessed: the words count only at the very end, where nothing
//! but the to-do's day and `#tags` may follow, and only when every one of
//! them is understood. "every Monday I am tired" is a sentence.
//!
//! The app reads the same rules (`app/src/lib/repeat.ts`);
//! `fixtures/days/repeat.json` holds the cases both are held to.

use crate::dates::{due_at, due_date, is_real_day, time_after};
use crate::extract::{Task, extract, wiki_refs};
use crate::tags::formula::Day;

/// How often a to-do comes back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Repeat {
    /// Every so many days.
    Days(i64),
    /// Every so many weeks, on the to-do's own weekday.
    Weeks(i64),
    /// On these weekdays (0 Monday to 6 Sunday), every so many weeks.
    Weekdays(i64, Vec<i64>),
    /// Every so many months, on this day of the month (31 is the last one)
    /// or, without one, on the to-do's own.
    Months(i64, Option<i64>),
}

/// The most of anything between two times; past it the words are a sentence.
const MOST: i64 = 999;

/// The weekday (0 Monday to 6 Sunday) a word names, whole or in short.
fn weekday(word: &str) -> Option<i64> {
    Some(match word {
        "monday" | "mon" => 0,
        "tuesday" | "tue" | "tues" => 1,
        "wednesday" | "wed" | "weds" => 2,
        "thursday" | "thu" | "thur" | "thurs" => 3,
        "friday" | "fri" => 4,
        "saturday" | "sat" => 5,
        "sunday" | "sun" => 6,
        _ => return None,
    })
}

/// `monday`, `monday and thursday`, `mon, wed and fri`: every word a weekday.
fn weekdays(words: &[&str]) -> Option<Vec<i64>> {
    let mut found = Vec::new();
    // Whether a weekday has to come next: after "and", and at the start.
    let mut wanted = true;
    for word in words {
        if *word == "and" {
            if wanted {
                return None;
            }
            wanted = true;
            continue;
        }
        let (name, comma) = match word.strip_suffix(',') {
            Some(name) => (name, true),
            None => (*word, false),
        };
        if !wanted {
            return None;
        }
        found.push(weekday(name)?);
        wanted = comma;
    }
    if wanted {
        return None;
    }
    found.sort_unstable();
    found.dedup();
    Some(found)
}

/// `1st`, `15th`, `3`: a day of the month.
fn month_day(word: &str) -> Option<i64> {
    let digits = ["st", "nd", "rd", "th"]
        .iter()
        .find_map(|end| word.strip_suffix(end))
        .unwrap_or(word);
    let plain = !digits.is_empty() && digits.len() <= 2;
    (plain && digits.bytes().all(|b| b.is_ascii_digit()))
        .then(|| digits.parse().ok())
        .flatten()
        .filter(|day| (1..=31).contains(day))
}

/// The rule the words after "every" say, all of them, in small letters.
fn rule(words: &[&str]) -> Option<Repeat> {
    let (&first, rest) = words.split_first()?;
    let digits = first.len() <= 3 && first.bytes().all(|b| b.is_ascii_digit());
    let (every, words) = if first == "other" {
        (2, rest)
    } else if digits {
        (
            first
                .parse()
                .ok()
                .filter(|n: &i64| (1..=MOST).contains(n))?,
            rest,
        )
    } else {
        (1, words)
    };
    match words {
        ["weekday"] if every == 1 => Some(Repeat::Weekdays(1, vec![0, 1, 2, 3, 4])),
        ["day" | "days"] => Some(Repeat::Days(every)),
        ["week" | "weeks"] => Some(Repeat::Weeks(every)),
        ["month" | "months"] => Some(Repeat::Months(every, None)),
        ["year" | "years"] => Some(Repeat::Months(every * 12, None)),
        ["week" | "weeks", "on", on @ ..] => Some(Repeat::Weekdays(every, weekdays(on)?)),
        // "every year on the 29th": in the month it is in.
        ["year" | "years", "on", "the", day] => {
            Some(Repeat::Months(every * 12, Some(month_day(day)?)))
        }
        ["month" | "months", "on", "the", "last", "day"] => Some(Repeat::Months(every, Some(31))),
        ["month" | "months", "on", "the", day] => {
            Some(Repeat::Months(every, Some(month_day(day)?)))
        }
        // "every 3 monday" is no English; "every other monday" is.
        days if !digits => Some(Repeat::Weekdays(every, weekdays(days)?)),
        _ => None,
    }
}

/// `9:05` or `14:30`, as it follows a day.
fn is_clock(word: &str) -> bool {
    word.bytes().all(|b| b.is_ascii_digit() || b == b':')
        && crate::dates::time_after(&format!(" {word}")).is_some()
}

/// A day as a to-do names its own: `@2026-10-02`, `[[2026-10-02]]`, `📅2026-10-02`.
fn is_day_mark(word: &str) -> bool {
    let day = word
        .strip_prefix('@')
        .or_else(|| word.strip_prefix('📅'))
        .or_else(|| word.strip_prefix("[[").and_then(|w| w.strip_suffix("]]")));
    day.is_some_and(|day| is_real_day(day.split('|').next().unwrap_or(day)))
}

/// How often the to-do `text` (its line without the check box, as written)
/// comes back; none when it does not say so at its end.
pub fn repeat_of(text: &str) -> Option<Repeat> {
    let mut words: Vec<&str> = text.split_whitespace().collect();
    // What may stand behind the rule: the to-do's day, its time, and tags.
    loop {
        let n = words.len();
        let last = *words.last()?;
        let before = if n >= 2 { words[n - 2] } else { "" };
        if is_day_mark(last) || (last.len() > 1 && last.starts_with('#')) {
            words.pop();
        } else if (is_clock(last) && is_day_mark(before)) || (is_real_day(last) && before == "📅")
        {
            words.truncate(n - 2);
        } else {
            break;
        }
    }
    let mut lower: Vec<String> = words.iter().map(|w| w.to_lowercase()).collect();
    if let Some(last) = lower.last_mut()
        && let Some(bare) = last.strip_suffix(',')
    {
        *last = bare.to_owned();
    }
    let at = lower.iter().rposition(|w| w == "every")?;
    // "every monday" alone says nothing to do.
    if !words[..at]
        .iter()
        .any(|w| !is_day_mark(w) && !w.starts_with('#') && w.chars().any(char::is_alphanumeric))
    {
        return None;
    }
    let said: Vec<&str> = lower[at + 1..].iter().map(String::as_str).collect();
    rule(&said)
}

/// `day` in the month `months` after the one of `from`, the last one when
/// that month is shorter.
fn in_month(from: Day, months: i64, day: i64) -> Day {
    let (year, month, _) = from.civil();
    let count = year * 12 + month - 1 + months;
    let (year, month) = (count.div_euclid(12), count.rem_euclid(12) + 1);
    (1..=day)
        .rev()
        .find_map(|d| Day::from_ymd(year, month, d))
        .unwrap_or(from)
}

impl Repeat {
    /// The next day after `due`, counted from it, that is also after
    /// `today`: a to-do ticked late does not come back in the past.
    pub fn next(&self, due: Option<Day>, today: Day) -> Day {
        let from = due.unwrap_or(today);
        let past = from.max(today);
        let step = |every: i64| Day(from.0 + ((past.0 - from.0) / every + 1) * every);
        match self {
            Repeat::Days(n) => step(*n),
            Repeat::Weeks(n) => step(n * 7),
            Repeat::Weekdays(n, on) => {
                // Weeks from Monday; 1970-01-01 was a Thursday.
                let week = |d: i64| (d + 3).div_euclid(7);
                (past.0 + 1..=past.0 + 7 * n + 7)
                    .find(|d| {
                        on.contains(&(d + 3).rem_euclid(7))
                            && (week(*d) - week(from.0)).rem_euclid(*n) == 0
                    })
                    .map_or(Day(past.0 + 7), Day)
            }
            Repeat::Months(n, on) => {
                let own = on.unwrap_or(from.civil().2);
                let ((y, m, _), (py, pm, _)) = (from.civil(), past.civil());
                let between = (py - y) * 12 + pm - m;
                (between / n..)
                    .map(|k| in_month(from, k * n, own))
                    .find(|day| *day > past)
                    .unwrap_or(past)
            }
        }
    }
}

/// The to-do `text` with its day set to `day`: the day it names is changed
/// where it stands, a time after it stays, and one without a day gets it at
/// its end. None for `day` that is not a day.
pub fn with_day(text: &str, day: &str) -> Option<String> {
    if !is_real_day(day) {
        return None;
    }
    let Some(old) = due_date(text) else {
        return Some(format!("{} @{day}", text.trim_end()));
    };
    let link = wiki_refs(text).into_iter().find(|r| r.target == old);
    let (from, to, new) = match link {
        Some(link) => {
            let from = text[..link.end].rfind("[[")?;
            (from, link.end, format!("[[{day}]]"))
        }
        None => {
            let mark = format!("@{old}");
            let at = text.find(&mark).map(|at| at + 1).or_else(|| {
                let sign = text.find('📅')?;
                Some(sign + text[sign..].find(&old)?)
            })?;
            (at, at + old.len(), day.to_owned())
        }
    };
    Some(format!("{}{new}{}", &text[..from], &text[to..]))
}

/// The to-do `text` without the day it names, and without the time after it.
pub fn without_day(text: &str) -> String {
    let Some(old) = due_date(text) else {
        return text.to_owned();
    };
    let marked = |mark: String| text.find(&mark).map(|at| (at, at + mark.len()));
    let link = wiki_refs(text)
        .into_iter()
        .find(|r| r.target == old)
        .and_then(|link| Some((text[..link.end].rfind("[[")?, link.end)));
    let (found, timed) = match link.or_else(|| marked(format!("@{old}"))) {
        Some(found) => (Some(found), true),
        None => {
            let sign = marked(format!("📅 {old}")).or_else(|| marked(format!("📅{old}")));
            (sign, false)
        }
    };
    let Some((from, to)) = found else {
        return text.to_owned();
    };
    let mut rest = &text[to..];
    if timed && time_after(rest).is_some() {
        rest = rest
            .trim_start_matches([' ', '\t'])
            .trim_start_matches(|c: char| c.is_ascii_digit() || c == ':');
    }
    format!("{}{rest}", text[..from].trim_end())
        .trim()
        .to_owned()
}

/// The to-do `text`, "every month" or "every year" on its own day, with the
/// day of the month it is on written out: "every month on the 31st".
fn on_the(text: &str, day: i64) -> Option<String> {
    let Repeat::Months(_, None) = repeat_of(text)? else {
        return None;
    };
    // The rule begins at the last "every"; the word after its number names the months.
    let words: Vec<&str> = text.split_whitespace().collect();
    let every = words
        .iter()
        .rposition(|w| w.eq_ignore_ascii_case("every"))?;
    let unit = words[every + 1..].iter().find_map(|w| {
        let bare = w.trim_end_matches(',');
        matches!(
            bare.to_ascii_lowercase().as_str(),
            "month" | "months" | "year" | "years"
        )
        .then_some(bare)
    })?;
    let end = unit.as_ptr() as usize - text.as_ptr() as usize + unit.len();
    let th = match day {
        1 | 21 | 31 => "st",
        2 | 22 => "nd",
        3 | 23 => "rd",
        _ => "th",
    };
    Some(format!("{} on the {day}{th}{}", &text[..end], &text[end..]))
}

/// The to-do `text` as it comes back on `day`. One that is every month on
/// its own day, and finds a month too short for it, says from then on which
/// day that is (`own`): the 31st is not the 28th for ever after a February.
fn moved(text: &str, day: &str, own: Option<i64>) -> Option<String> {
    let kept = own
        .filter(|own| Day::parse(day).is_some_and(|d| d.civil().2 < *own))
        .and_then(|own| on_the(text, own));
    with_day(kept.as_deref().unwrap_or(text), day)
}

/// Whether two to-dos are the same but for their day, and the day of the
/// month one of them says.
fn alike(a: &str, b: &str) -> bool {
    let own = |text: &str| match repeat_of(text) {
        // No month is too short for an earlier one.
        Some(Repeat::Months(_, Some(day))) if day > 28 => Some(day),
        _ => None,
    };
    // Any day will do that is too early in its month to be on time.
    let same = |a: &str, own| moved(a, "2000-01-01", own);
    let (from_a, from_b) = (own(a), own(b));
    same(a, from_b) == same(b, from_a)
}

/// The to-do that comes after one that was ticked.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct NextTask {
    /// Its line in the new body, from 0.
    pub line: u32,
    pub due: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at: Option<String>,
}

/// A body with a to-do ticked or unticked, and what came of it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ticked {
    pub body: String,
    /// The next one, when ticking wrote it.
    pub next: Option<NextTask>,
    /// Whether unticking took the next one back.
    pub taken_back: bool,
}

/// A line without its end, and how wide its indent is (a tab goes to the
/// next fourth column).
pub(crate) fn bare(line: &str) -> &str {
    line.trim_end_matches(['\n', '\r'])
}

fn indent(line: &str) -> usize {
    line.chars()
        .take_while(|c| matches!(c, ' ' | '\t'))
        .fold(0, |at, c| if c == '\t' { at / 4 * 4 + 4 } else { at + 1 })
}

/// Whether a line of text right under a list item, not indented, still
/// belongs to its paragraph.
fn runs_on(line: &str) -> bool {
    let t = line.trim_start();
    let first = t.split_whitespace().next().unwrap_or_default();
    let numbered = first
        .strip_suffix(['.', ')'])
        .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    !(t.is_empty()
        || numbered
        || matches!(first, "-" | "*" | "+")
        || t.starts_with(['#', '>', '|', '<', '`', '~', '$', '-', '*', '_', '=']))
}

/// The line after the last one of the item on `at`: what is nested in it
/// goes with it, blank lines behind it do not.
fn end_of(lines: &[&str], at: usize) -> usize {
    let own = indent(lines[at]);
    let mut end = at + 1;
    let mut blank = false;
    for (i, line) in lines.iter().enumerate().skip(at + 1) {
        if bare(line).trim().is_empty() {
            blank = true;
        } else if indent(line) > own || (!blank && runs_on(line)) {
            end = i + 1;
            blank = false;
        } else {
            break;
        }
    }
    end
}

/// The text of a to-do's line behind its check box, and where it begins.
pub(crate) fn text_at(line: &str) -> Option<usize> {
    let open = line.find('[')?;
    matches!(line.get(open..open + 3)?, "[ ]" | "[x]" | "[X]").then_some(open + 3)
}

/// The words of a to-do's line as they are written.
fn text_of(line: &str) -> &str {
    text_at(line).map_or("", |at| bare(line)[at..].trim())
}

fn with_box(line: &str, done: bool) -> Option<String> {
    let after = text_at(line)?;
    Some(format!(
        "{}[{}]{}",
        &line[..after - 3],
        if done { 'x' } else { ' ' },
        &line[after..]
    ))
}

/// The item on lines `at..end` as it comes back on `day`: open, with
/// everything nested in it open too. A nested to-do that already wrote its
/// own next one is left behind.
fn copy_for(
    lines: &[&str],
    tasks: &[Task],
    at: usize,
    end: usize,
    day: &str,
    own: Option<i64>,
) -> Option<Vec<String>> {
    let first = with_box(lines[at], false)?;
    let (head, text) = first.split_at(text_at(&first)?);
    let text_end = bare(text).len();
    let mut out = vec![format!(
        "{head}{}{}",
        moved(&text[..text_end], day, own)?,
        &text[text_end..]
    )];
    let mut i = at + 1;
    while i < end {
        let done = tasks.iter().any(|t| t.line == i && t.done);
        if !done {
            out.push(lines[i].to_owned());
        } else if repeat_of(&lines[i][text_at(lines[i])?..]).is_some() {
            i = end_of(lines, i).min(end);
            continue;
        } else {
            out.push(with_box(lines[i], false)?);
        }
        i += 1;
    }
    Some(out)
}

/// Whether the to-do `text` goes on already in the same ones right under it:
/// one of them is open, or stands on `day` or later. Ticking an old one again
/// starts no second row.
fn goes_on(lines: &[&str], tasks: &[Task], line: usize, text: &str, day: &str) -> bool {
    let due = due_date(text);
    let mut at = end_of(lines, line);
    while let Some(task) = tasks.iter().find(|t| {
        t.line == at
            && t.due.is_some()
            && indent(lines[at]) == indent(lines[line])
            && alike(text.trim(), text_of(lines[at]))
    }) {
        let later = task.due > due;
        if (later && !task.done) || task.due.as_deref() >= Some(day) {
            return true;
        }
        at = end_of(lines, at);
    }
    false
}

/// `body` with the to-do on `line` (from 0) ticked or unticked, and the next
/// one written or taken back when it repeats; every other byte stays. None
/// when `line` is no to-do or is so already.
pub fn tick(body: &str, line: usize, done: bool, today: &str) -> Option<Ticked> {
    let tasks = extract(body).tasks;
    tasks.iter().find(|t| t.line == line && t.done != done)?;
    let lines: Vec<&str> = body.split_inclusive('\n').collect();
    let changed = with_box(lines.get(line)?, done)?;
    let text = bare(lines[line]).get(text_at(lines[line])?..)?;
    let end = end_of(&lines, line);
    let join = |own: &[String], from: usize| {
        let mut out: String = lines[..line].concat();
        out.push_str(&changed);
        out.push_str(&lines[line + 1..end].concat());
        for line in own {
            out.push_str(line);
        }
        out.push_str(&lines[from..].concat());
        out
    };
    let same = |next, taken_back, body| {
        Some(Ticked {
            body,
            next,
            taken_back,
        })
    };
    let (Some(repeat), Some(now)) = (repeat_of(text), Day::parse(today)) else {
        return same(None, false, join(&[], end));
    };
    let due = due_at(text);
    if done {
        let from = due.as_ref().and_then(|(day, _)| Day::parse(day));
        let day = repeat.next(from, now).to_string();
        if goes_on(&lines, &tasks, line, text, &day) {
            return same(None, false, join(&[], end));
        }
        let on = from.unwrap_or(now).civil().2;
        let mut own = copy_for(&lines, &tasks, line, end, &day, Some(on))?;
        // A list that ends the file without a line end keeps ending so.
        if !lines[end - 1].ends_with('\n') {
            let eol = if body.contains("\r\n") { "\r\n" } else { "\n" };
            own[0].insert_str(0, eol);
        }
        let next = NextTask {
            line: end as u32,
            due: day,
            at: due.and_then(|(_, at)| at),
        };
        return same(Some(next), false, join(&own, end));
    }
    // The one ticking wrote stands right under it, as it was written.
    let there = tasks
        .iter()
        .find(|t| t.line == end && !t.done)
        .and_then(|t| {
            let day = t.due.as_deref()?;
            let later = due.as_ref().is_none_or(|(own, _)| day > own.as_str());
            // The day of the month it says, where a short one made it do so.
            let on = match repeat_of(text_of(lines[end])) {
                Some(Repeat::Months(_, Some(on))) => match &due {
                    Some((own, _)) => Day::parse(own).map(|own| own.civil().2),
                    None => Some(on),
                },
                _ => None,
            };
            let own = copy_for(&lines, &tasks, line, end, day, on)?;
            let to = end_of(&lines, end);
            let written = own.len() == to - end
                && own
                    .iter()
                    .zip(&lines[end..to])
                    .all(|(a, b)| bare(a) == bare(b));
            (later && written).then_some(to)
        });
    match there {
        Some(to) => {
            let mut body = join(&[], to);
            // The file ended without a line end; it does again.
            if to == lines.len() && !lines[to - 1].ends_with('\n') {
                body.truncate(bare(&body).len());
            }
            same(None, true, body)
        }
        None => same(None, false, join(&[], end)),
    }
}

#[cfg(test)]
#[path = "repeat_tests.rs"]
mod tests;
