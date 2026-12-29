//! The cases the app is held to as well: what a line typed to keep means.

use serde_json::{Value, json};

use super::*;

fn cases() -> Value {
    serde_json::from_str(include_str!("../../../fixtures/days/thoughts.json")).unwrap()
}

/// What a case is read with, as the file says.
fn reading(all: &Value, case: &Value) -> Reading {
    let now = case["now"]
        .as_str()
        .unwrap_or_else(|| all["now"].as_str().unwrap());
    let (today, clock) = now.split_once('T').unwrap();
    let text = |value: &Value| value.as_str().unwrap().to_owned();
    let list = |value: &Value| value.as_array().cloned().unwrap_or_default();
    Reading {
        today: today.to_owned(),
        clock: clock.to_owned(),
        week_start: case["weekStart"].as_i64().unwrap_or(1),
        projects: list(&all["projects"])
            .iter()
            .map(|p| Project {
                slug: text(&p["slug"]),
                title: text(&p["title"]),
            })
            .collect(),
        todo: case["todo"].as_bool().unwrap_or_default(),
        off: list(&case["off"]).iter().map(text).collect(),
    }
}

fn said(part: &Part) -> String {
    match &part.meaning {
        Meaning::Todo => "todo".to_owned(),
        Meaning::When { day, time: None } => format!("when {day}"),
        Meaning::When {
            day,
            time: Some(time),
        } => format!("when {day} {time}"),
        Meaning::Repeat { rule } => format!("repeat {rule}"),
        Meaning::Project { .. } => "project".to_owned(),
        Meaning::Tag { .. } => "tag".to_owned(),
        Meaning::Link => "link".to_owned(),
    }
}

#[test]
fn a_thought_means_what_the_app_reads_in_it() {
    let all = cases();
    for case in all["cases"].as_array().unwrap() {
        let thought = read(case["text"].as_str().unwrap(), &reading(&all, case));
        let means = json!({
            "markdown": thought.markdown,
            "tags": thought.tags,
            "project": thought.project.map(|p| p.slug),
            "parts": thought.parts.iter().map(said).collect::<Vec<_>>(),
        });
        for key in ["markdown", "tags", "project", "parts"] {
            assert_eq!(means[key], case[key], "{key} of {case}");
        }
    }
}

#[test]
fn the_days_other_languages_say_are_known() {
    let all = cases();
    let written = |day: &str| read(&format!("Call @{day}"), &reading(&all, &Value::Null)).markdown;
    for (word, english) in all["words"].as_object().unwrap() {
        assert_eq!(written(word), written(english.as_str().unwrap()), "{word}");
        assert!(written(word).starts_with("- [ ] Call @2026-12-"), "{word}");
    }
}

#[test]
fn a_thought_that_was_written_reads_the_same_again() {
    let all = cases();
    for case in all["cases"].as_array().unwrap() {
        let mut reading = reading(&all, case);
        reading.off.clear();
        let once = read(case["text"].as_str().unwrap(), &reading);
        if once.todo {
            assert_eq!(read(&once.markdown, &reading).markdown, once.markdown);
        }
    }
}

#[test]
fn words_that_only_begin_as_a_time_are_left_alone() {
    let reading = Reading {
        today: "2026-12-24".to_owned(),
        clock: "10:00".to_owned(),
        week_start: 1,
        ..Reading::default()
    };
    let written = |text: &str| read(text, &reading).markdown;
    assert_eq!(
        written("Party @3pm on the roof"),
        "- [ ] Party @2026-12-24 15:00 on the roof"
    );
    // Without a day to count from, no day is read.
    let lost = read("Call Ana tomorrow", &Reading::default());
    assert_eq!(lost.markdown, "Call Ana tomorrow");
    for odd in [
        "", " ", "@", "#", ">", "[]", "$", "`", "[[", "](", "todo:", "every", "é @é",
    ] {
        assert_eq!(written(odd), odd.trim());
    }
}

#[test]
fn a_part_is_told_the_way_the_app_tells_it() {
    let thought = read(
        "Call Ana tomorrow #work",
        &Reading {
            today: "2026-12-24".to_owned(),
            clock: "10:00".to_owned(),
            ..Reading::default()
        },
    );
    assert_eq!(
        serde_json::to_value(&thought.parts).unwrap(),
        json!([
            {"kind": "todo", "key": "when:tomorrow", "said": ""},
            {"kind": "when", "key": "when:tomorrow", "said": "tomorrow", "day": "2026-12-25", "time": null},
            {"kind": "tag", "key": "tag:work", "said": "#work", "tag": "work"},
        ])
    );
}
