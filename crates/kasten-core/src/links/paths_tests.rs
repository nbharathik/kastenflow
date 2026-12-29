//! Links by path: which addresses are found, and how each is written again.

use std::collections::HashMap;

use super::paths::{Files, Follow, addresses, mark_of, may_lead};

const NOTES: [&str; 5] = [
    "Trips/rome.md",
    "Trips/Day one.md",
    "library/hub.md",
    "Ærø/日本.md",
    "a/b/c.markdown",
];

/// `body` on the page at `was`, now at `now`, after the moves.
fn follow(body: &str, (was, now): (&str, &str), moves: &[(&str, &str)]) -> Option<String> {
    let moved: HashMap<String, String> = moves
        .iter()
        .map(|(a, b)| ((*a).to_owned(), (*b).to_owned()))
        .collect();
    let after: Vec<&str> = NOTES
        .iter()
        .map(|n| moved.get(*n).map_or(*n, String::as_str))
        .collect();
    let other = |path: &str| ["Trips", "assets/a b.png", "sources/x.pdf"].contains(&path);
    let (before, after) = (
        Files::new(NOTES, &other),
        Files::new(after.iter().copied(), &other),
    );
    Follow {
        before: &before,
        after: &after,
        moved: &moved,
    }
    .body(body, was, now)
}

#[test]
fn an_address_follows_its_file_in_the_way_it_was_written() {
    let here = ("library/hub.md", "library/hub.md");
    for (was, to, now) in [
        (
            "[r](../Trips/rome.md)",
            "Trips/my roma.md",
            "[r](../Trips/my%20roma.md)",
        ),
        (
            "[r](<../Trips/rome.md>)",
            "Trips/my roma.md",
            "[r](<../Trips/my roma.md>)",
        ),
        ("[r](../Trips/rome)", "Trips/roma.md", "[r](../Trips/roma)"),
        (
            "[r](../trips/ROME.md)",
            "Trips/roma.md",
            "[r](../Trips/roma.md)",
        ),
        (
            "[r](/Trips/rome.md#a)",
            "library/rome.md",
            "[r](/library/rome.md#a)",
        ),
        (
            "[r](../Trips/rome.md 't')",
            "library/rome.md",
            "[r](rome.md 't')",
        ),
        (
            "[r]( ../Trips/rome.md )",
            "library/50% (x).md",
            "[r]( 50%25%20%28x%29.md )",
        ),
        (
            "<a href='../Trips/rome.md'>",
            "Trips/it's & so.md",
            "<a href='../Trips/it%27s%20%26%20so.md'>",
        ),
        (
            "| [r](../Trips/rome.md) |",
            "Trips/a|b.md",
            "| [r](../Trips/a%7Cb.md) |",
        ),
        (
            "> - [r](../Trips/rome.md)",
            "Trips/a.md",
            "> - [r](../Trips/a.md)",
        ),
        (
            "[![p](../assets/a%20b.png)](../Trips/rome.md)",
            "Trips/a.md",
            "[![p](../assets/a%20b.png)](../Trips/a.md)",
        ),
    ] {
        assert_eq!(
            follow(was, here, &[("Trips/rome.md", to)]).as_deref(),
            Some(now),
            "{was}"
        );
    }
    assert_eq!(
        follow(
            "[j](../%C3%86r%C3%B8/日本.md)",
            here,
            &[("Ærø/日本.md", "Ærø/東京.md")]
        )
        .as_deref(),
        Some("[j](../%C3%86r%C3%B8/東京.md)")
    );
}

#[test]
fn a_page_that_moved_takes_its_own_links_along() {
    let text = "[d](Day%20one.md) [d](./Day%20one.md) [h](../library/hub.md) ![p](../assets/a%20b.png) [x](../sources/x.pdf#page=3)";
    let moves = [("Trips/rome.md", "projects/g/pages/rome.md")];
    assert_eq!(
        follow(text, ("Trips/rome.md", "projects/g/pages/rome.md"), &moves).as_deref(),
        Some(
            "[d](../../../Trips/Day%20one.md) [d](../../../Trips/Day%20one.md) [h](../../../library/hub.md) ![p](../../../assets/a%20b.png) [x](../../../sources/x.pdf#page=3)"
        )
    );
    // Beside it, all still lead where they led.
    assert_eq!(
        follow(
            text,
            ("Trips/rome.md", "Trips/roma.md"),
            &[("Trips/rome.md", "Trips/roma.md")]
        ),
        None
    );
}

#[test]
fn what_is_no_link_to_a_file_here_stays() {
    for text in [
        "`[r](rome.md)` ``[r](rome.md) ` ``",
        "~~~\n[r](rome.md)\n~~~\n",
        "> ```\n> [r](rome.md)\n> ```\n",
        "Text\n\n    [r](rome.md)\n",
        "\\[r\\](rome.md) [^1]: rome.md",
        "[^1]: rome.md\n",
        "[r](https://e.org/rome.md) [m](mailto:rome.md) [c](//e.org/rome.md) [h](#rome.md)",
        "[r](gone.md) [r](../../../rome.md) [r]() [r](",
        "rome.md and (rome.md)",
    ] {
        let at = ("Trips/Day one.md", "Trips/Day one.md");
        assert_eq!(
            follow(text, at, &[("Trips/rome.md", "Trips/roma.md")]),
            None,
            "{text}"
        );
    }
    // In a list the same indent is text.
    let list = "- one\n\n    [r](rome.md)\n";
    assert_eq!(addresses(list).len(), 1);
}

#[test]
fn a_page_that_may_link_is_told_from_one_that_only_names_it() {
    let to = ["My trips/Old Rome.md"];
    for text in [
        "[a](Old%20Rome.md)",
        "[a](<../My trips/Old Rome>)",
        "[a](../my%20trips/old%20rome.md#x)",
    ] {
        assert!(may_lead(text, "Notes/a.md", &to), "{text}");
    }
    for text in [
        "[a](../Old%20Rome.md)",
        "Old Rome.md [a](x.md)",
        "[a](https://e.org/Old%20Rome.md)",
    ] {
        assert!(!may_lead(text, "Notes/a.md", &to), "{text}");
    }
    assert_eq!(
        (mark_of("x/Old Romés.md"), mark_of("日本.md")),
        ("rom".to_owned(), String::new())
    );
}
