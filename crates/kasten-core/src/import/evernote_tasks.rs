//! Evernote's tasks. An export keeps them beside a note's text, which only
//! says where each group of them stands; here they are to-dos in that place.

use std::collections::BTreeMap;

use super::evernote_xml::{each, moment, value};
use crate::dates::due_date;

/// A to-do: whether it is done, and its words.
pub(super) type Task = (bool, String);

/// The note's tasks in their order, by the group each is in.
pub(super) fn groups(head: &str, rest: &str) -> BTreeMap<String, Vec<Task>> {
    let mut sorted: BTreeMap<String, Vec<(String, Task)>> = BTreeMap::new();
    for (_, raw) in each(head, "task").chain(each(rest, "task")) {
        let group = value(raw, "taskGroupNoteLevelID").unwrap_or_default();
        let weight = value(raw, "sortWeight").unwrap_or_default();
        sorted.entry(group).or_default().push((weight, task(raw)));
    }
    sorted
        .into_iter()
        .map(|(group, mut tasks)| {
            tasks.sort_by(|a, b| a.0.cmp(&b.0));
            (group, tasks.into_iter().map(|(_, task)| task).collect())
        })
        .collect()
}

/// A task in words. The first day a to-do names is the day it is due.
fn task(raw: &str) -> Task {
    let done = value(raw, "taskStatus").is_some_and(|s| s.eq_ignore_ascii_case("completed"));
    let mut words = value(raw, "title").unwrap_or_else(|| "Untitled task".to_owned());
    let only_day = value(raw, "dueDateUIOption").is_some_and(|o| o.contains("date_only"));
    if let Some((day, hour)) = value(raw, "dueDate").and_then(|due| moment(&due)) {
        let due = if only_day {
            format!("@{day}")
        } else {
            format!("@{day} {hour}")
        };
        words = if due_date(&words).is_some() {
            format!("{due} {words}")
        } else {
            format!("{words} {due}")
        };
    }
    let mut aside = Vec::new();
    if value(raw, "taskFlag").is_some_and(|flag| flag == "true") {
        aside.push("flagged".to_owned());
    }
    if let Some(rule) = value(raw, "recurrence") {
        aside.push(format!("repeats {}", rule.trim_start_matches("RRULE:")));
    }
    for (_, reminder) in each(raw, "reminder") {
        let at = value(reminder, "reminderDate").and_then(|at| moment(&at));
        if let Some((day, hour)) = at {
            aside.push(format!("reminder {day} {hour}"));
        }
    }
    if !aside.is_empty() {
        words = format!("{words} ({})", aside.join(", "));
    }
    (done, words)
}

/// The note's text with a place at its end for each group it has none for.
pub(super) fn with_places(content: &str, groups: &BTreeMap<String, Vec<Task>>) -> String {
    let mut out = content.to_owned();
    if groups.is_empty() {
        return out;
    }
    let tight = content.replace(' ', "");
    let missing = |id: &&String| id.is_empty() || !tight.contains(&format!("--en-id:{id}"));
    for id in groups.keys().filter(missing) {
        out.push_str(&format!(
            "<div style=\"--en-task-group:true;--en-id:{id};\"></div>"
        ));
    }
    out
}

/// `text` without the tasks in it.
pub(super) fn without_tasks(text: &str) -> String {
    let mut out = String::new();
    let mut from = 0;
    for (start, inner) in each(text, "task") {
        let open = text[..start].rfind("<task").unwrap_or(start);
        out.push_str(&text[from..open]);
        from = start + inner.len();
        if text[from..].starts_with("</task>") {
            from += "</task>".len();
        }
    }
    out.push_str(&text[from..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_tasks_in_their_order() {
        let rest = "<created>1</created><task><title>Pay &amp; go</title><created>2</created>\
<taskStatus>completed</taskStatus><sortWeight>B</sortWeight>\
<taskGroupNoteLevelID>g</taskGroupNoteLevelID></task><task><title>Buy the tickets</title>\
<taskStatus>open</taskStatus><taskFlag>true</taskFlag><sortWeight>A</sortWeight>\
<dueDate>20261004T090000Z</dueDate><recurrence>RRULE:FREQ=WEEKLY</recurrence>\
<reminder><reminderDate>20261003T080000Z</reminderDate></reminder>\
<taskGroupNoteLevelID>g</taskGroupNoteLevelID></task><tag>a</tag>";
        let open = "Buy the tickets @2026-10-04 09:00 UTC (flagged, repeats FREQ=WEEKLY, \
reminder 2026-10-03 08:00 UTC)";
        assert_eq!(
            groups("", rest)["g"],
            [(false, open.to_owned()), (true, "Pay & go".to_owned())]
        );
        assert_eq!(without_tasks(rest), "<created>1</created><tag>a</tag>");
    }
}
