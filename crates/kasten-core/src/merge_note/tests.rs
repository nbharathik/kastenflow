use super::merge_text;

const PAGE: &str = "library/plan.md";
const DAY: &str = "journal/2026/2026-10-07.md";

fn merged_at(path: &str, base: Option<&str>, ours: &str, theirs: &str) -> Option<String> {
    merge_text(
        path,
        base.map(str::as_bytes),
        ours.as_bytes(),
        theirs.as_bytes(),
    )
    .map(|bytes| String::from_utf8(bytes).unwrap())
}

fn merged(base: &str, ours: &str, theirs: &str) -> Option<String> {
    merged_at(PAGE, Some(base), ours, theirs)
}

/// A note whose frontmatter holds `keys`.
fn note(keys: &str) -> String {
    format!("---\n{keys}---\nText\n")
}

#[test]
fn neighbouring_keys_merge_and_all_else_stays_byte_for_byte() {
    let base = note(
        "# mine\nid: A1\ntitle: 'Plan'   # quoted\nstatus: Idea\nowner: Ann\n\n# later\nodd:   { x: 1 }\nupdated: 2026-09-23T10:00:00Z\n",
    );
    let ours = base
        .replace("Idea", "Doing")
        .replace("T10:00:00Z", "T11:00:00Z");
    let theirs = base
        .replace("Ann", "Bo")
        .replace("T10:00:00Z", "T14:30:00+02:00")
        .replace("Text", "Words");
    let expected = base
        .replace("Idea", "Doing")
        .replace("Ann", "Bo")
        .replace("T10:00:00Z", "T14:30:00+02:00")
        .replace("Text", "Words");
    assert_eq!(merged(&base, &ours, &theirs).unwrap(), expected);
    assert_eq!(merged(&base, &theirs, &ours).unwrap(), expected);
    // Windows line ends stay too.
    let crlf = |text: &str| text.replace('\n', "\r\n");
    assert_eq!(
        merged(&crlf(&base), &crlf(&ours), &crlf(&theirs)).unwrap(),
        crlf(&expected)
    );
}

#[test]
fn keys_added_and_removed_on_either_side() {
    let base = note("id: A1\nstatus: Idea\nowner: Ann\n");
    let ours = note("id: A1\nowner: Ann\nmine: 1\n");
    let theirs = note("id: A1\nplace: Here\nstatus: Idea\nowner: Ann\nyours:\n  a: 2\n");
    assert_eq!(
        merged(&base, &ours, &theirs).unwrap(),
        note("id: A1\nplace: Here\nowner: Ann\nmine: 1\nyours:\n  a: 2\n")
    );
    // An edit wins over a removal, either way.
    let removed = note("id: A1\nowner: Ann\n");
    let edited = note("id: A1\nstatus: Done\nowner: Ann\n");
    assert_eq!(merged(&base, &removed, &edited).unwrap(), edited);
    assert_eq!(merged(&base, &edited, &removed).unwrap(), edited);
}

#[test]
fn a_key_both_changed_is_a_clash_but_the_same_change_is_not() {
    let base = note("id: A1\nstatus: Idea\n");
    let doing = note("id: A1\nstatus: Doing\n");
    let done = note("id: A1\nstatus: Done\n");
    assert_eq!(merged(&base, &doing, &done), None);
    assert_eq!(merged(&base, &doing, &doing).unwrap(), doing);
    // The same new key at two places is one key, or a clash.
    let first = note("rank: 1\nid: A1\nstatus: Idea\n");
    let last = |n: u8| note(&format!("id: A1\nstatus: Idea\nrank: {n}\n"));
    assert_eq!(merged(&base, &first, &last(1)).unwrap(), first);
    assert_eq!(merged(&base, &first, &last(2)), None);
}

#[test]
fn lists_merge_as_sets_in_the_way_ours_is_written() {
    let base = note("tags: [a, \"b, c\", d]  # mine\n");
    let ours = note("tags: [z, a, \"b, c\"]  # mine\n");
    let theirs = note("tags:\n  - \"b, c\"\n  - d\n  - e, f\n  - 'g'\n");
    assert_eq!(
        merged(&base, &ours, &theirs).unwrap(),
        note("tags: [z, \"b, c\", \"e, f\", g]  # mine\n")
    );
    let base = note("aliases:\n- One # why\n- Two\n");
    let ours = note("aliases:\n- One # why\n- Two\n- Three\n");
    let theirs = note("aliases:\n- One # why\n- Four\n");
    assert_eq!(
        merged(&base, &ours, &theirs).unwrap(),
        note("aliases:\n- One # why\n- Three\n- Four\n")
    );
}

#[test]
fn lists_that_end_empty_or_start_empty_still_read() {
    let base = note("tags:\n  - a\n  - b\n");
    assert_eq!(
        merged(&base, &note("tags:\n  - a\n"), &note("tags:\n  - b\n")).unwrap(),
        note("tags: []\n")
    );
    let base = note("tags: []\n");
    assert_eq!(
        merged(&base, &note("tags: [ a, b, ]\n"), &note("tags: [c]\n")).unwrap(),
        note("tags: [ a, b, c, ]\n")
    );
    // Both gave a note its first tags.
    assert_eq!(
        merged(
            &note("id: A1\n"),
            &note("id: A1\ntags: [a, b]\n"),
            &note("id: A1\ntags: [b, c]\n")
        )
        .unwrap(),
        note("id: A1\ntags: [a, b, c]\n")
    );
}

#[test]
fn a_list_of_more_than_plain_values_clashes() {
    let base = note("rows: [{a: 1}]\n");
    assert_eq!(
        merged(&base, &note("rows: [{a: 2}]\n"), &note("rows: [{a: 3}]\n")),
        None
    );
}

#[test]
fn the_properties_inside_props_merge_one_by_one() {
    let base = note("id: A1\nprops:\n  status: Idea\n  owner: Ann\n");
    let ours = note("id: A1\nprops:\n  status: Doing\n  owner: Ann\n");
    let theirs = note("id: A1\nprops:\n    status: Idea\n    owner: Bo\n    rank: 2\n");
    assert_eq!(
        merged(&base, &ours, &theirs).unwrap(),
        note("id: A1\nprops:\n  status: Doing\n  owner: Bo\n  rank: 2\n")
    );
    let clash = note("id: A1\nprops:\n  status: Done\n  owner: Ann\n");
    assert_eq!(merged(&base, &ours, &clash), None);
}

#[test]
fn comments_both_sides_wrote_are_kept() {
    let base = note("id: A1\nstatus: Idea\n");
    let ours = note("id: A1\n# mine\nstatus: Idea\n");
    let theirs = note("id: A1\n# yours\nstatus: Idea\n");
    assert_eq!(
        merged(&base, &ours, &theirs).unwrap(),
        note("id: A1\n# mine\n# yours\nstatus: Idea\n")
    );
}

#[test]
fn keys_that_cannot_be_cut_safely_merge_line_by_line() {
    // Broken YAML stays broken: kept as two.
    let broken = note("a: [1\nb: 2\nc: 3\n");
    assert_eq!(
        merged(
            &broken,
            &broken.replace("Text", "Mine"),
            &broken.replace("c: 3", "c: 4")
        ),
        None
    );
    // No frontmatter on one side.
    let base = "One\nTwo\nThree\n";
    assert_eq!(
        merged(
            base,
            "---\nid: A1\n---\nOne\nTwo\nThree\n",
            "One\nTwo\nTres\n"
        )
        .unwrap(),
        "---\nid: A1\n---\nOne\nTwo\nTres\n"
    );
}

#[test]
fn a_day_made_twice_becomes_one_day() {
    let ours = "---\nid: A1\ntitle: 2026-10-07\ncreated: 2026-10-07T09:00:00Z\nupdated: 2026-10-07T09:30:00Z\n---\n# Today\n\n- Milk\n- Bread\n";
    let theirs = "---\nid: B2\ntitle: 2026-10-07\ncreated: 2026-10-07T08:00:00Z\nupdated: 2026-10-07T09:10:00Z\nmood: good\n---\n# Today\n\n- Milk\n- Eggs\n\nA walk.\n";
    let expected = "---\nid: A1\ntitle: 2026-10-07\ncreated: 2026-10-07T08:00:00Z\nupdated: 2026-10-07T09:30:00Z\nmood: good\n---\n# Today\n\n- Milk\n- Bread\n- Eggs\n\nA walk.\n";
    for path in [DAY, "projects/p/journal/2026/2026-10-07.md"] {
        assert_eq!(merged_at(path, None, ours, theirs).unwrap(), expected);
    }
    let windows = theirs.replace('\n', "\r\n");
    assert_eq!(merged_at(DAY, None, ours, &windows).unwrap(), expected);
    assert_eq!(merged_at(PAGE, None, ours, theirs), None);
    // A key each filled in its own way is not chosen between.
    let mood = ours.replace("---\n# Today", "mood: bad\n---\n# Today");
    assert_eq!(merged_at(DAY, None, &mood, theirs), None);
}

#[test]
fn paragraphs_and_code_of_two_days_stay_apart() {
    let day = |body: &str| merged_at(DAY, None, "A1\n\nA2", body).unwrap();
    assert_eq!(day("B1\n\nB2"), "A1\n\nA2\n\nB1\n\nB2\n");
    let code = |line: &str| format!("Tried:\n```\n{line}\n```\n");
    assert_eq!(
        merged_at(DAY, None, &code("one"), &code("two")).unwrap(),
        "Tried:\n```\none\n```\n\n```\ntwo\n```\n"
    );
    let table = |row: &str| format!("| A |\n| - |\n| {row} |\n");
    assert_eq!(
        merged_at(DAY, None, &table("one"), &table("two")).unwrap(),
        "| A |\n| - |\n| one |\n| two |\n"
    );
}

#[test]
fn lines_both_added_to_a_day_at_one_place_are_kept_ours_first() {
    let base = "---\nid: A1\n---\nMorning.\n";
    let ours = format!("{base}\nMine.\n");
    let theirs = format!("{base}\nYours.\n");
    assert_eq!(
        merged_at(DAY, Some(base), &ours, &theirs).unwrap(),
        format!("{base}\nMine.\n\nYours.\n")
    );
    assert_eq!(merged(base, &ours, &theirs), None);
    // A line both changed is a clash in a day too.
    assert_eq!(
        merged_at(
            DAY,
            Some(base),
            &base.replace("Morning", "Dawn"),
            &base.replace("Morning", "Noon")
        ),
        None
    );
    // The last line had no line end yet.
    let bare = base.trim_end();
    assert_eq!(
        merged_at(
            DAY,
            Some(bare),
            &format!("{bare}\n- a"),
            &format!("{bare}\n- b")
        )
        .unwrap(),
        format!("{bare}\n- a\n- b")
    );
}
