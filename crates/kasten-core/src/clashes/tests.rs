use super::ClashSide::{Both, Mine, Theirs};
use super::*;

const HERE: &str = "---\nid: A1\ntitle: Pea\ntags: [a, \"b\"] # mine\nx-own: {k: 1}\nupdated: 2026-09-23T10:00:00Z\n---\nOne\nTwo\nThree\n";

fn field(name: &str, mine: &str, theirs: &str, both: bool) -> ClashPart {
    ClashPart::Field {
        name: name.into(),
        mine: mine.into(),
        theirs: theirs.into(),
        both,
    }
}

fn lines(mine: &str, theirs: &str) -> ClashPart {
    ClashPart::Lines {
        mine: mine.into(),
        theirs: theirs.into(),
    }
}

fn same(text: &str) -> ClashPart {
    ClashPart::Same { text: text.into() }
}

#[test]
fn a_copy_reads_as_the_page_it_was_made_from() {
    let copy = HERE
        .replace("A1", "B2")
        .replace("Pea", "Pea (conflict 2026-10-06 09-30)");
    assert_eq!(as_the_original(&copy, HERE, "p.md"), HERE);
    // A page without a title: the copy's was only made to name it.
    let bare = "---\nid: A1\n---\n# Pea\n";
    let copy = "---\nid: B2\ntitle: p (conflict 2026-10-06 09-30)\n---\n# Pea\n";
    assert_eq!(as_the_original(copy, bare, "p.md"), bare);
}

#[test]
fn shows_what_differs_and_never_the_times() {
    let theirs = HERE
        .replace("[a, \"b\"] # mine", "[b, c]")
        .replace("Two", "Dos")
        .replace("10:00", "12:00")
        .replace("x-own", "due: 2026-10-01\nx-own");
    let compared = Compared::new(HERE, &theirs, true);
    assert_eq!(
        compared.parts(),
        [
            field("tags", "a, b", "b, c", true),
            field("due", "", "2026-10-01", false),
            same("One\n"),
            lines("Two\n", "Dos\n"),
            same("Three\n"),
        ]
    );
    // The later time stands, whatever is chosen; all else keeps its bytes.
    let later = HERE.replace("10:00", "12:00");
    assert_eq!(compared.settled(&[Mine, Mine, Mine]).unwrap(), later);
    assert_eq!(
        compared.settled(&[Both, Theirs, Both]).unwrap(),
        later
            .replace("\"b\"]", "\"b\", c]")
            .replace("\n---\nOne", "\ndue: 2026-10-01\n---\nOne")
            .replace("Two\n", "Two\nDos\n")
    );
    assert!(compared.settled(&[Mine]).is_err());
    let err = compared.settled(&[Mine, Both, Mine]).unwrap_err();
    assert!(err.to_string().contains("one value"), "{err}");
}

#[test]
fn the_values_of_tags_are_properties_of_their_own() {
    let page = |status: &str, due: &str| {
        format!(
            "---\r\nprops:\r\n  status: {status}\r\n  due: {due}\r\n  who:\r\n    - Ada\r\nicon: x\r\n---\r\nText\r\n"
        )
    };
    let theirs = page("Done", "2")
        .replace("- Ada", "- Bo")
        .replace("\r\nicon", "\r\n  new: 1\r\nicon");
    let compared = Compared::new(&page("Open", "1"), &theirs, true);
    assert_eq!(
        compared.parts()[..4],
        [
            field("status", "Open", "Done", false),
            field("due", "1", "2", false),
            field("who", "Ada", "Bo", true),
            field("new", "", "1", false),
        ]
    );
    assert_eq!(
        compared.settled(&[Theirs, Mine, Both, Theirs]).unwrap(),
        page("Done", "1").replace("- Ada", "- Ada\r\n    - Bo\r\n  new: 1")
    );
}

#[test]
fn a_property_can_go_or_come_to_a_page_that_has_none() {
    let compared = Compared::new(
        "---\na: 1\n# why\nb: 2\n---\nx\n",
        "---\nb: 2\n---\nx\n",
        true,
    );
    assert_eq!(compared.parts()[0], field("a", "1", "", false));
    assert_eq!(
        compared.settled(&[Theirs]).unwrap(),
        "---\n# why\nb: 2\n---\nx\n"
    );
    let compared = Compared::new("x\n", "---\na: 1\nupdated: 2026-01-01\n---\nx\n", true);
    assert_eq!(compared.settled(&[Theirs]).unwrap(), "---\na: 1\n---\nx\n");
    assert_eq!(compared.settled(&[Mine]).unwrap(), "x\n");
}

#[test]
fn the_earlier_created_stands() {
    let page = |day: &str| format!("---\ncreated: {day}\n---\nx\n");
    let early = page("2026-01-01");
    for (mine, theirs) in [("2026-01-01", "2026-02-01"), ("2026-02-01", "2026-01-01")] {
        let compared = Compared::new(&page(mine), &page(theirs), true);
        assert_eq!(compared.settled(&[]).unwrap(), early);
    }
}

#[test]
fn line_endings_and_a_last_line_without_one_are_no_difference() {
    let compared = Compared::new("a\r\nb\r\nc", "a\nB\nc\nd\n", false);
    assert_eq!(
        compared.parts(),
        [
            same("a\r\n"),
            lines("b\r\n", "B\r\n"),
            same("c"),
            lines("", "d\r\n")
        ]
    );
    assert_eq!(
        compared.settled(&[Both, Theirs]).unwrap(),
        "a\r\nb\r\nB\r\nc\r\nd\r\n"
    );
    assert_eq!(compared.settled(&[Mine, Mine]).unwrap(), "a\r\nb\r\nc");
}

#[test]
fn frontmatter_that_does_not_read_is_compared_as_it_is_written() {
    let compared = Compared::new("---\na: [1\n---\nx\n", "---\na: [2\n---\nx\n", true);
    assert_eq!(
        compared.parts(),
        [same("---\n"), lines("a: [1\n", "a: [2\n"), same("---\nx\n")]
    );
    assert_eq!(compared.settled(&[Theirs]).unwrap(), "---\na: [2\n---\nx\n");
}

#[test]
fn a_very_long_page_is_compared_too() {
    let page = |word: &str| {
        (0..5000)
            .map(|n| format!("{word} {n}\n"))
            .collect::<String>()
    };
    let compared = Compared::new(&page("a"), &page("b"), false);
    assert_eq!(compared.parts().len(), 1);
    assert_eq!(compared.settled(&[Theirs]).unwrap(), page("b"));
}

#[test]
fn the_window_reads_the_answers_by_these_names() {
    let view = ClashView {
        clash: Clash {
            copy: "c".into(),
            path: "p".into(),
            title: "P".into(),
            kind: ClashKind::Text,
        },
        mine_hash: "1".into(),
        theirs_hash: "2".into(),
        parts: vec![same("x"), field("tags", "a", "b", true)],
    };
    assert_eq!(
        serde_json::to_value(view).unwrap(),
        serde_json::json!({
            "copy": "c", "path": "p", "title": "P", "kind": "text", "mineHash": "1", "theirsHash": "2",
            "parts": [
                {"kind": "same", "text": "x"},
                {"kind": "field", "name": "tags", "mine": "a", "theirs": "b", "both": true},
            ],
        })
    );
    let sides: Vec<ClashSide> = serde_json::from_str(r#"["mine","theirs","both"]"#).unwrap();
    assert_eq!(sides, [Mine, Theirs, Both]);
}
