use super::*;

#[test]
fn reads_the_tree() {
    let text = "title:: Garden\ntags:: a, b\n\n- One\n  id:: 65\n  more of one\n\t- Two\n\t  ```sh\n\t  - not a bullet\n\t    in\n\t  ```\n\t\t- Three\n- Four\n";
    let (props, tops) = read(text);
    assert_eq!(props.len(), 2);
    assert_eq!(tops.len(), 2);
    assert_eq!(tops[0].lines, ["One", "more of one"]);
    assert_eq!(tops[0].prop("id"), Some("65"));
    let two = &tops[0].children[0];
    assert_eq!(two.lines, ["Two", "```sh", "- not a bullet", "  in", "```"]);
    assert_eq!(two.children[0].lines, ["Three"]);
    assert_eq!(tops[1].lines, ["Four"]);
}

#[test]
fn reads_what_is_outside_bullets() {
    let (props, tops) = read("# Head\n\nSome text\nand more.\n\n- a\n\nAfter\n");
    assert!(props.is_empty());
    let lines: Vec<String> = tops.iter().map(|t| t.lines.join("\n")).collect();
    assert_eq!(lines, ["# Head\n\nSome text\nand more.", "a", "After"]);
}

#[test]
fn reads_days_and_drops_the_clock() {
    let text = "- TODO Water\n  SCHEDULED: <2026-10-02 Fri 14:30 .+2w>\n  DEADLINE: <2026-10-05 Mon>\n  :LOGBOOK:\n  CLOCK: [2026-10-01 Thu 09:00:00]\n  :END:\n  Slowly\n";
    let (_, tops) = read(text);
    assert_eq!(tops[0].lines, ["TODO Water", "Slowly"]);
    assert!(tops[0].logged);
    let scheduled = tops[0].when.scheduled.clone().expect("scheduled");
    assert_eq!(scheduled.day, "2026-10-02");
    assert_eq!(scheduled.time.as_deref(), Some("14:30"));
    assert_eq!(scheduled.repeat.as_deref(), Some("repeats every 2 weeks"));
    assert_eq!(
        tops[0].when.deadline.as_ref().map(|m| m.day.as_str()),
        Some("2026-10-05")
    );
}

#[test]
fn org_blocks_as_markdown() {
    assert_eq!(
        org_blocks("Look:\n#+BEGIN_QUOTE\nTo be\n\nor not\n#+END_QUOTE"),
        ("Look:\n> To be\n>\n> or not".to_owned(), 0)
    );
    assert_eq!(
        org_blocks("#+BEGIN_TIP\nDrink\n#+END_TIP").0,
        "> [!tip]\n> Drink"
    );
    assert_eq!(
        org_blocks("#+BEGIN_QUERY\n{:query (todo)}\n#+END_QUERY"),
        ("```clojure\n{:query (todo)}\n```".to_owned(), 1)
    );
}
