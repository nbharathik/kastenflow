use super::*;

const NOTE: &str =
    "---\nid: A1\ntitle: Plan\nupdated: 2026-09-23T10:00:00Z\n---\nOne\nTwo\nThree\n";

#[test]
fn a_trashed_file_is_known_by_its_whole_path() {
    assert_eq!(
        trashed_from(".trash/20260928T101500Z/notes/a.md"),
        Some("notes/a.md")
    );
    // A deeper file that only ends the same is another file.
    assert_ne!(
        trashed_from(".trash/20260928T101500Z/old/notes/a.md"),
        Some("notes/a.md")
    );
    assert_eq!(trashed_from("notes/a.md"), None);
    assert_eq!(trashed_from(".trash/a.md"), None);
}

fn settle_here(path: &str, base: &str, ours: &str, theirs: &str) -> Settled {
    let mut n = 0;
    settle(
        path,
        Some(base.as_bytes()),
        Some(ours.as_bytes()),
        Some(theirs.as_bytes()),
        "from other computer 2026-09-28 10-20",
        &|p| p == "plan (from other computer 2026-09-28 10-20).md",
        &mut || {
            n += 1;
            format!("NEW{n}")
        },
    )
}

#[test]
fn edits_to_other_lines_merge_with_the_later_update_time() {
    let ours = NOTE.replace("One", "Uno").replace("10:00", "11:00");
    let theirs = NOTE.replace("Three", "Tres").replace("10:00", "12:00");
    let Settled::Keep(Some(merged)) = settle_here("plan.md", NOTE, &ours, &theirs) else {
        panic!("not merged");
    };
    let merged = String::from_utf8(merged).unwrap();
    assert!(merged.contains("Uno\nTwo\nTres\n"), "{merged}");
    assert!(merged.contains("updated: 2026-09-23T12:00:00Z"), "{merged}");
}

#[test]
fn edits_to_the_same_lines_keep_a_copy_with_its_own_title_and_id() {
    let ours = NOTE.replace("Two", "Mine");
    let theirs = NOTE.replace("Two", "Yours");
    let Settled::Copy {
        ours: kept,
        copy,
        theirs: other,
    } = settle_here("plan.md", NOTE, &ours, &theirs)
    else {
        panic!("no copy");
    };
    assert_eq!(kept, ours.as_bytes());
    assert_eq!(copy, "plan (from other computer 2026-09-28 10-20 2).md");
    let other = String::from_utf8(other).unwrap();
    assert!(other.contains("Yours"));
    assert!(other.contains("id: NEW1"), "{other}");
    assert!(
        other.contains("title: Plan (from other computer 2026-09-28 10-20)"),
        "{other}"
    );
}

#[test]
fn an_edit_wins_over_a_delete_either_way() {
    let edited = NOTE.replace("Two", "Still here");
    for (ours, theirs) in [
        (Some(edited.as_bytes()), None),
        (None, Some(edited.as_bytes())),
    ] {
        let settled = settle(
            "plan.md",
            Some(NOTE.as_bytes()),
            ours,
            theirs,
            "x",
            &|_| false,
            &mut String::new,
        );
        assert_eq!(settled, Settled::Keep(Some(edited.clone().into_bytes())));
    }
}

#[test]
fn settings_and_schemas_that_clash_are_set_aside() {
    let base = "name: Vault\n";
    match settle_here(
        ".kasten/config.yaml",
        base,
        "name: Desk\n",
        "name: Laptop\n",
    ) {
        Settled::Aside {
            ours,
            aside,
            theirs,
        } => {
            assert_eq!(ours, b"name: Desk\n");
            assert_eq!(aside, ".kasten/conflicts/202609281020/.kasten/config.yaml");
            assert_eq!(theirs, b"name: Laptop\n");
        }
        other => panic!("{other:?}"),
    }
    assert!(matches!(
        settle_here("tags/task.yaml", "a: 1\n", "a: 2\n", "a: 3\n"),
        Settled::Aside { .. }
    ));
}

#[test]
fn decks_merge_when_edits_are_on_different_slides_and_keep_both_when_the_result_breaks() {
    let slide = |id: &str, text: &str| format!("    {{ \"id\": \"{id}\", \"t\": \"{text}\" }}");
    let deck = |a: &str, b: &str, c: &str| {
        format!(
            "{{\n  \"format\": \"kasten-deck\",\n  \"slides\": [\n{},\n{},\n{}\n  ]\n}}\n",
            slide("s-a", a),
            slide("s-b", b),
            slide("s-c", c)
        )
    };
    let base = deck("one", "two", "three");
    let ours = deck("ONE", "two", "three");
    let theirs = deck("one", "two", "THREE");
    match settle_here("projects/p/decks/d.deck", &base, &ours, &theirs) {
        Settled::Keep(Some(bytes)) => {
            assert_eq!(
                String::from_utf8(bytes).unwrap(),
                deck("ONE", "two", "THREE")
            );
        }
        other => panic!("{other:?}"),
    }
    // Both changed the same slide: kept as two files, not a broken one.
    let clash = deck("uno", "two", "three");
    assert!(matches!(
        settle_here("projects/p/decks/d.deck", &base, &ours, &clash),
        Settled::Copy { .. }
    ));
}

#[test]
fn a_merge_that_breaks_a_board_or_binary_files_keep_both() {
    let base = "{\"nodes\":[\n{\"id\":\"a\"}\n]}\n";
    let ours = "{\"nodes\":[\n{\"id\":\"a\"},\n{\"id\":\"b\"}\n]}\n";
    let theirs = "{\"nodes\":[\n{\"id\":\"a\"},\n{\"id\":\"c\"}\n]}\n";
    assert!(matches!(
        settle_here("boards/b.canvas", base, ours, theirs),
        Settled::Copy { .. }
    ));
    let settled = settle(
        "assets/photo.png",
        Some(&[1, 2, 3][..]),
        Some(&[1, 2, 4][..]),
        Some(&[0xff, 0xfe, 5][..]),
        "from other computer 2026-09-28 10-20",
        &|_| false,
        &mut String::new,
    );
    match settled {
        Settled::Copy { copy, .. } => {
            assert_eq!(
                copy,
                "assets/photo (from other computer 2026-09-28 10-20).png"
            )
        }
        other => panic!("{other:?}"),
    }
}
