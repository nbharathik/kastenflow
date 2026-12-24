use super::*;

fn written(text: &str) -> (String, Vec<String>) {
    let mut warnings = Warnings::default();
    let refs = HashMap::from([
        (
            "block-1".to_owned(),
            Ref {
                place: "Garden".into(),
                words: "Two beds".into(),
                heading: None,
            },
        ),
        (
            "block-2".to_owned(),
            Ref {
                place: "Garden".into(),
                words: "Plan".into(),
                heading: Some("Plan".into()),
            },
        ),
    ]);
    let days = ["MMM Do, YYYY".to_owned()];
    let mut inline = Inline {
        source: "a.md",
        days: &days,
        refs: &refs,
        warnings: &mut warnings,
        tags: Vec::new(),
    };
    let text = inline.text(text);
    let tags = inline.tags;
    (text, tags)
}

#[test]
fn links_and_commands() {
    for (before, after) in [
        ("See ((block-1)).", "See [[Garden|Two beds]]."),
        ("[the beds](((block-1)))", "[[Garden|the beds]]"),
        ("[my plot]([[Garden]])", "[[Garden|my plot]]"),
        ("{{embed ((block-1))}}", "[[Garden|Two beds]]"),
        ("{{embed ((block-2))}}", "![[Garden#Plan]]"),
        ("{{[[embed]]: ((block-2))}}", "![[Garden#Plan]]"),
        ("{{embed [[Garden]]}}", "![[Garden]]"),
        ("{{query (todo now)}}", "`{{query (todo now)}}`"),
        (
            "{{[[query]]: {and: [[TODO]]}}} is it",
            "`{{[[query]]: {and: [[TODO]]}}}` is it",
        ),
        ("{{one {two é}} three", "{{one {two é}} three"),
        ("{{one}é} two", "{{one}é} two"),
        ("{{video https://a.example/v}}", "https://a.example/v"),
        ("{{renderer :timer}} on", "{{renderer :timer}} on"),
        ("On [[Oct 2nd, 2026]] or so", "On [[2026-10-02]] or so"),
        (
            "((not a block)) and ((missing-1))",
            "((not a block)) and ((missing-1))",
        ),
        ("![](a.png){:height 30, :width 40}!", "![](a.png)!"),
        ("`((block-1))` and ((a) b)", "`((block-1))` and ((a) b)"),
    ] {
        assert_eq!(written(before).0, after, "{before}");
    }
}

#[test]
fn tags_of_several_words() {
    let (text, tags) = written("#[[garden plans]] and #[[one]] and #two");
    assert_eq!(text, "[[garden plans]] and #one and #two");
    assert_eq!(tags, ["garden-plans"]);
}

#[test]
fn todos_say_their_days() {
    let on = |day: &str, time: Option<&str>| {
        Some(Moment {
            day: day.into(),
            time: time.map(str::to_owned),
            repeat: None,
        })
    };
    let when = When {
        scheduled: on("2026-10-02", None),
        deadline: on("2026-10-05", Some("14:00")),
    };
    let line = todo_line(state("DOING"), "Paint", Some('A'), &when);
    assert_eq!(
        line,
        "[ ] Doing: Paint @2026-10-05 14:00 (priority A, scheduled 2026-10-02)"
    );
    assert_eq!(
        crate::extract::due_date(&line).as_deref(),
        Some("2026-10-05")
    );
    let line = todo_line(state("TODO"), "Ask about [[2026-09-01]]", None, &when);
    assert_eq!(
        crate::extract::due_date(&line).as_deref(),
        Some("2026-10-05")
    );
    assert_eq!(
        todo_line(
            None,
            "A visit",
            None,
            &When {
                deadline: None,
                ..when
            }
        ),
        "A visit (scheduled [[2026-10-02]])"
    );
}

#[test]
fn properties() {
    assert_eq!(property("due-in:: 3 weeks"), Some(("due-in", "3 weeks")));
    assert_eq!(property("alias::"), Some(("alias", "")));
    assert_eq!(property("std::fs"), None);
    assert_eq!(property("two words:: x"), None);
    assert_eq!(typed("3"), 3);
    assert_eq!(typed("1.5"), 1.5);
    assert_eq!(typed("007"), "007");
    assert_eq!(typed("true"), true);
}
