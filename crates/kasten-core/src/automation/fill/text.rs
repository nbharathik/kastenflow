//! The words the reports share: links, days and lists, as the app's own
//! review writes them.

use crate::index::TaskRow;
use crate::links::{Directory, Place};
use crate::note::NoteMeta;
use crate::sources::one_line;

/// Lines of one section before "and N more": a page holds only so much.
const MOST_LINES: usize = 100;

pub(crate) fn quoted(title: &str) -> String {
    format!("“{}”", one_line(title))
}

/// `[[link]]` to `note`, from anywhere. A title that would break the link,
/// or the line it is in, stands beside the note's path instead.
pub(crate) fn link(directory: &Directory, note: &NoteMeta) -> String {
    let nowhere = Place {
        path: "",
        project: None,
    };
    let (target, alias) = directory.target_for(note, nowhere);
    let breaks = |text: &str| text.contains(|c: char| c.is_control() || c == '`' || c == '<');
    if alias.is_none() && !breaks(&target) {
        return format!("[[{target}]]");
    }
    let shown: String = one_line(&note.title)
        .chars()
        .filter(|c| !matches!(c, '[' | ']' | '|' | '`' | '<'))
        .collect();
    let path = crate::note_name::note_stem(&note.path).unwrap_or(&note.path);
    match shown.trim() {
        "" => format!("[[{path}]]"),
        shown => format!("[[{path}|{shown}]]"),
    }
}

/// "1 note", "3 notes".
pub(super) fn one_of(count: usize, what: &str) -> String {
    match count {
        1 => format!("1 {what}"),
        n => format!("{n} {what}s"),
    }
}

/// The lines, the first hundred of them.
pub(super) fn section(lines: &[String]) -> String {
    if lines.len() <= MOST_LINES {
        return lines.join("\n");
    }
    format!(
        "{}\n- and {} more",
        lines[..MOST_LINES].join("\n"),
        lines.len() - MOST_LINES
    )
}

/// A titled section with its count, or nothing for no lines.
pub(super) fn counted(title: &str, count: usize, lines: &[String]) -> Option<String> {
    (count > 0).then(|| format!("## {title} ({count})\n\n{}", section(lines)))
}

/// "Wed, Sep 23" for 2026-09-23.
pub(super) fn short_day(day: &str) -> String {
    const DAYS: [&str; 7] = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"];
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let Some(number) = crate::tags::formula::Day::parse(day) else {
        return day.to_owned();
    };
    let (_, month, date) = number.civil();
    // 1970-01-01 was a Thursday.
    let weekday = DAYS[number.0.rem_euclid(7) as usize];
    let month = MONTHS[(month.clamp(1, 12) - 1) as usize];
    format!("{weekday}, {month} {date}")
}

/// A page the person writes: not a template, a chat or a journal day.
pub(super) fn written(note: &NoteMeta) -> bool {
    !matches!(note.kind.as_str(), "template" | "chat" | "journal")
        && !note.path.starts_with("templates/")
}

pub(super) fn has_tag(note: &NoteMeta, tag: &str) -> bool {
    note.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
}

/// A property that is text, trimmed.
pub(super) fn text_prop<'a>(note: &'a NoteMeta, key: &str) -> Option<&'a str> {
    note.props.get(key)?.as_str().map(str::trim)
}

/// A property that is one day.
pub(super) fn day_prop<'a>(note: &'a NoteMeta, key: &str) -> Option<&'a str> {
    text_prop(note, key).filter(|day| crate::dates::is_real_day(day))
}

pub(super) fn is_done(note: &NoteMeta) -> bool {
    text_prop(note, "status").is_some_and(|s| s.eq_ignore_ascii_case("done"))
}

/// A to-do or a `task` note that is due.
pub(super) struct Due {
    pub(super) day: String,
    line: String,
    /// To-dos before notes, then by their words.
    order: (bool, String),
}

impl Due {
    pub(super) fn line(&self) -> String {
        self.line.clone()
    }
}

/// Everything open with a day, the soonest first.
pub(super) fn due_items(notes: &[NoteMeta], tasks: &[TaskRow], directory: &Directory) -> Vec<Due> {
    let mut items = Vec::new();
    for row in tasks {
        let Some(day) = row.due.as_ref().filter(|_| !row.done) else {
            continue;
        };
        if row.path.starts_with("templates/") {
            continue;
        }
        let words = Some(without_days(&row.text))
            .filter(|words| !words.is_empty())
            .unwrap_or_else(|| one_line(&row.text));
        let place = match directory.note(&row.path) {
            Some(page) => link(directory, page),
            None => one_line(&row.title),
        };
        items.push(Due {
            line: format!("- {words}, due {}, in {place}", short_day(day)),
            day: day.clone(),
            order: (false, words.to_lowercase()),
        });
    }
    for note in notes {
        let Some(day) = day_prop(note, "due") else {
            continue;
        };
        if note.kind == "template" || !has_tag(note, "task") || is_done(note) {
            continue;
        }
        items.push(Due {
            line: format!("- {}, due {}", link(directory, note), short_day(day)),
            day: day.to_owned(),
            order: (true, note.title.to_lowercase()),
        });
    }
    items.sort_by(|a, b| a.day.cmp(&b.day).then_with(|| a.order.cmp(&b.order)));
    items
}

/// A to-do's words without the day it names (`@2026-10-02 09:00`,
/// `📅 2026-10-02`): the line shows the day beside it, and a review that
/// repeated the mark would put the to-do on the calendar twice.
pub(super) fn without_days(text: &str) -> String {
    let mut words: Vec<&str> = Vec::new();
    let mut after_day = false;
    let mut calendar = false;
    for word in text.split_whitespace() {
        let was_day = std::mem::take(&mut after_day);
        let was_calendar = std::mem::take(&mut calendar);
        if was_day && is_clock(word) {
            continue;
        }
        if word == "📅" {
            calendar = true;
            words.push(word);
            continue;
        }
        let day = |text: &str| text.get(..10).is_some_and(crate::template_vars::valid_day);
        if was_calendar && day(word) {
            words.pop();
            words.extend(word.get(10..).filter(|rest| !rest.is_empty()));
            continue;
        }
        // The mark may stand against the word before it.
        let mark = word
            .match_indices(['@', '📅'])
            .find(|(at, mark)| day(&word[at + mark.len()..]));
        match mark {
            Some((at, mark)) => {
                let rest = &word[at + mark.len() + 10..];
                words.extend(Some(&word[..at]).filter(|w| !w.is_empty()));
                words.extend(Some(rest).filter(|w| !w.is_empty()));
                after_day = mark == "@" && rest.is_empty();
            }
            None => words.push(word),
        }
    }
    words.join(" ")
}

fn is_clock(word: &str) -> bool {
    word.split_once(':').is_some_and(|(h, m)| {
        (1..=2).contains(&h.len())
            && m.len() == 2
            && h.bytes().chain(m.bytes()).all(|b| b.is_ascii_digit())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_to_do_loses_the_day_it_names() {
        for (text, words) in [
            ("Call the mason @2026-10-02", "Call the mason"),
            ("Call @2026-10-02 09:00 the mason", "Call the mason"),
            ("Pay 📅 2026-10-02 the rent", "Pay the rent"),
            ("Pay📅2026-10-02", "Pay"),
            ("Mail a@b.example at 09:00", "Mail a@b.example at 09:00"),
            ("@2026-10-02", ""),
        ] {
            assert_eq!(without_days(text), words, "{text}");
        }
    }

    #[test]
    fn a_day_reads_as_the_app_writes_it() {
        assert_eq!(short_day("2026-09-23"), "Wed, Sep 23");
        assert_eq!(short_day("1969-12-31"), "Wed, Dec 31");
        assert_eq!(short_day("soon"), "soon");
    }
}
