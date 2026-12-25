use super::*;

const PATH: &str = "inbox/web/2026-10-07-184233-01K6Z3M0V7Q2N5W8R4T6Y9XBCD.md";

fn file(keys: &str, body: &str) -> String {
    format!(
        "---\nid: 01K6Z3M0V7Q2N5W8R4T6Y9XBCD\ntitle: Tea\ntype: card\ncreated: 2026-10-07T18:42:33+02:00\n{keys}---\n{body}"
    )
}

#[test]
fn reads_a_note_and_a_line_for_the_journal() {
    let line = read(
        PATH,
        &file(
            "capture: web\njournal: 2026-10-07\n",
            "\n  Tea\r\nat four\n\n",
        ),
    )
    .unwrap();
    assert_eq!(line.id, "01K6Z3M0V7Q2N5W8R4T6Y9XBCD");
    assert_eq!(line.path, PATH);
    assert_eq!(line.day.as_deref(), Some("2026-10-07"));
    assert_eq!(line.created, "2026-10-07T18:42:33+02:00");
    assert_eq!(line.text, "  Tea\nat four");
    let note = read(PATH, &file("capture: web\n", "Tea\n")).unwrap();
    assert_eq!(note.day, None);
    // Not a day on the calendar: it stays a note.
    let odd = read(PATH, &file("capture: web\njournal: 2026-02-30\n", "Tea\n")).unwrap();
    assert_eq!(odd.day, None);
}

#[test]
fn any_other_note_is_the_persons_own() {
    let text = file("capture: web\njournal: 2026-10-07\n", "Tea\n");
    for path in [
        "inbox/tea.md",
        "inbox/web/deep/tea.md",
        "inbox/website/tea.md",
        "library/tea.md",
        "inbox/web/tea.canvas",
        "inbox/web/.tea.md",
    ] {
        assert_eq!(read(path, &text), None, "{path}");
    }
    for keys in [
        "",
        "journal: 2026-10-07\n",
        "capture: browser\n",
        "capture: [web]\n",
    ] {
        assert_eq!(read(PATH, &file(keys, "Tea\n")), None, "{keys}");
    }
    assert_eq!(read(PATH, "---\ncapture: web\n---\nTea\n"), None, "no id");
    assert_eq!(read(PATH, "---\ncapture: web\nid: a b\n---\nTea\n"), None);
    assert_eq!(read(PATH, "---\ncapture: [web\nid: a\n---\nTea\n"), None);
}

#[test]
fn a_line_goes_to_the_end_as_every_append_does() {
    assert_eq!(added("", "One"), "One\n");
    assert_eq!(added("Hi", "One\ntwo\n"), "Hi\n\nOne\ntwo\n");
    assert_eq!(added("- a\n", "- b"), "- a\n- b\n");
    assert_eq!(
        added("---\r\nid: x\r\n---\r\n", "One\ntwo"),
        "---\r\nid: x\r\n---\r\nOne\r\ntwo\r\n"
    );
    // One line below frontmatter, with no line end of its own to copy.
    assert_eq!(
        added("---\r\nid: x\r\n---\r\nHi", "One"),
        "---\r\nid: x\r\n---\r\nHi\r\n\r\nOne\r\n"
    );
    assert_eq!(added("Hi", " \n"), "Hi");
}

#[test]
fn an_added_block_is_taken_out_again() {
    for page in [
        "",
        "Hi\n",
        "Hi\r\n\r\n- a\r\n",
        "---\nid: x\n---\n",
        "---\nid: x\n---\n- a\n",
    ] {
        for text in ["One", "One\n\ntwo", "- b", "- b\n  more", "  code"] {
            let with = added(page, text);
            assert_eq!(without(&with, text).as_deref(), Some(page), "{with:?}");
            // What was added after it stays. Only a blank line between two
            // items of a list may be left, which the person may have put there.
            let words = |page: &str| -> Vec<String> {
                let lines = page.lines().filter(|line| !line.is_empty());
                lines.map(str::to_owned).collect()
            };
            for later in ["Later", "- later"] {
                let left = without(&added(&with, later), text).unwrap();
                let alone = added(page, later);
                assert_eq!(words(&left), words(&alone), "{with:?} {later}");
                if later == "Later" {
                    assert_eq!(left, alone, "{with:?}");
                }
            }
        }
    }
}

#[test]
fn only_the_last_whole_block_is_taken_out() {
    assert_eq!(without("Tea\n\nHi\n\nTea\n", "Tea").unwrap(), "Tea\n\nHi\n");
    assert_eq!(without("Hi\n\nTea\nand cake\n", "Tea"), None);
    assert_eq!(without("Hi\nTea\n", "Tea"), None);
    assert_eq!(without("Hi\n\nTea time\n", "Tea"), None);
    assert_eq!(without("Hi\n", "Tea\ntwo\nthree"), None);
    assert_eq!(without("Hi\n", ""), None);
    // The frontmatter is never looked into.
    assert_eq!(without("---\nTea\n---\nHi\n", "Tea"), None);
}
