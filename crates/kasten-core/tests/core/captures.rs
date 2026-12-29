//! Taking in what the web viewer captured: a line for a day of the journal
//! goes to the end of that day's page once, and its file to the trash; a note
//! stays in the inbox. Nothing is lost when it is undone, refused or cut off.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{CAPTURES_TRAILER, Kasten, frontmatter};

pub const DAY: &str = "2026-10-07";
pub const PAGE: &str = "journal/2026/2026-10-07.md";
const TEA: &str = "01K6Z3M0V7Q2N5W8R4T6Y9XBCD";

pub fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

/// A capture's file as the viewer writes it; `day` is empty for a note.
pub fn capture(id: &str, created: &str, day: &str, body: &str) -> String {
    let journal = match day {
        "" => String::new(),
        day => format!("journal: {day}\n"),
    };
    format!(
        "---\nid: {id}\ntitle: From the phone\ntype: card\ncreated: {created}\nupdated: {created}\ncapture: web\n{journal}---\n{body}\n"
    )
}

pub fn put(root: &Path, path: &str, text: &str) {
    let file = root.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

/// Puts a line for `DAY` into the inbox; returns its path.
fn line(root: &Path, name: &str, id: &str, created: &str, body: &str) -> String {
    let path = format!("inbox/web/{name}.md");
    put(root, &path, &capture(id, created, DAY, body));
    path
}

fn tea(root: &Path) -> String {
    line(root, "tea", TEA, "2026-10-07T18:42:33+02:00", "Tea at four")
}

pub fn read(root: &Path, path: &str) -> String {
    fs::read_to_string(root.join(path)).unwrap()
}

fn head(k: &Kasten) -> kasten_core::history::CommitInfo {
    k.log(None, 1).unwrap().remove(0)
}

/// Where the trash has files that were at `path`.
fn trashed(root: &Path, path: &str) -> Vec<PathBuf> {
    fs::read_dir(root.join(".trash"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|stamp| stamp.path().join(path))
        .filter(|file| file.is_file())
        .collect()
}

/// Every file and folder but the app's own, with what the files hold.
fn everything(root: &Path) -> BTreeMap<PathBuf, Option<Vec<u8>>> {
    fn walk(dir: &Path, out: &mut BTreeMap<PathBuf, Option<Vec<u8>>>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if entry.file_name() == ".git" || entry.file_name() == ".kasten" {
                continue;
            }
            if entry.file_type().unwrap().is_dir() {
                walk(&path, out);
                out.insert(path, None);
            } else {
                out.insert(path.clone(), Some(fs::read(&path).unwrap_or_default()));
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, &mut out);
    out
}

#[test]
fn a_line_goes_into_the_journal_and_a_note_stays_in_the_inbox() {
    let (t, k) = open();
    let root = t.vault.root();
    let path = tea(root);
    let note = "inbox/web/note.md";
    let text = capture(
        "01NOTE",
        "2026-10-07T18:00:00+02:00",
        "",
        "Ask at the harbour",
    );
    put(root, note, &text);

    let taken = k.take_in_captures(NOW).unwrap();
    assert_eq!(
        (taken.lines, taken.days.as_slice()),
        (1, &[DAY.to_owned()][..])
    );
    assert!(taken.notes.is_empty());
    assert!(read(root, PAGE).ends_with("Tea at four\n"));
    assert_eq!(read(root, note), text);
    assert!(!root.join(&path).exists());
    assert_eq!(trashed(root, &path).len(), 1);

    let commit = head(&k);
    assert_eq!(commit.summary, "journal: 1 captured line for 2026-10-07");
    assert!(
        commit
            .message
            .ends_with(&format!("\n\n{CAPTURES_TRAILER}: {TEA}\n")),
        "{}",
        commit.message
    );
    assert!(!commit.agent);
    assert!(k.dirty().unwrap().is_empty());
    assert_eq!(k.search("harbour", 9).unwrap()[0].path, note);

    // Nothing waits any more, so nothing is written.
    assert_eq!(k.take_in_captures(NOW).unwrap(), Default::default());
    assert_eq!(head(&k).id, commit.id);
}

#[test]
fn lines_of_one_day_go_in_by_the_moment_they_were_written() {
    let (t, k) = open();
    let root = t.vault.root();
    // 16:30, 15:30 and 16:00 in UTC, which neither names nor local times say.
    line(root, "a", "01C", "2026-10-07T18:30:00+02:00", "Third");
    line(root, "b", "01B", "2026-10-07T20:30:00+05:00", "First");
    line(root, "c", "01A", "2026-10-07T12:00:00-04:00", "Second");
    let taken = k.take_in_captures(NOW).unwrap();
    assert_eq!(taken.lines, 3);
    let page = read(root, PAGE);
    assert!(page.ends_with("First\n\nSecond\n\nThird\n"), "{page}");
    assert!(head(&k).message.contains("Kasten-Captures: 01B 01A 01C\n"));
    assert_eq!(head(&k).summary, "journal: 3 captured lines for 2026-10-07");

    // Several days are still one change.
    for (name, day) in [("d", "2026-10-09"), ("e", "2026-10-08")] {
        let text = capture(&format!("02{name}"), "2026-10-09T08:00:00Z", day, "More");
        put(root, &format!("inbox/web/{name}.md"), &text);
    }
    let before = everything(root);
    let taken = k.take_in_captures(NOW).unwrap();
    assert_eq!(taken.days, ["2026-10-08", "2026-10-09"]);
    let undone = k.undo_commit(&head(&k).id, NOW).unwrap();
    assert!(undone.conflict.is_none());
    assert_eq!(everything(root), before);
}

#[test]
fn a_page_that_is_there_keeps_every_byte_above_the_line() {
    for page in [
        "---\r\ntitle: \"2026-10-07\"\r\nmood:   fine # mine\r\n---\r\n\r\n# Day\r\nNo line end",
        "\u{feff}No frontmatter\r\n- a",
        "One line",
    ] {
        let (t, k) = open();
        let root = t.vault.root();
        put(root, PAGE, page);
        line(root, "a", "01A", "2026-10-07T08:00:00Z", "One\ntwo");
        k.take_in_captures(NOW).unwrap();
        let eol = if page.contains("\r\n") { "\r\n" } else { "\n" };
        assert_eq!(
            read(root, PAGE),
            format!("{page}{eol}{eol}One{eol}two{eol}")
        );
    }
}

#[test]
fn a_day_without_a_page_gets_the_one_opening_it_makes() {
    let (t, k) = open();
    let root = t.vault.root();
    put(
        root,
        "templates/journal.md",
        "---\ntitle: \"{{date}}\"\ntype: journal\n---\n## Grateful for\n",
    );
    let opened = k.journal(&Actor::Human, None, "2026-10-08", NOW).unwrap();
    tea(root);
    k.take_in_captures(NOW).unwrap();
    let made = k.read(PAGE).unwrap();
    assert_eq!(made.meta.title, DAY);
    assert_eq!(made.meta.kind, "journal");
    let without_id = |text: &str| -> Vec<String> {
        let prefix = frontmatter::split(text).prefix;
        prefix
            .lines()
            .filter(|l| !l.starts_with("id:"))
            .map(|l| l.replace("2026-10-08", DAY))
            .collect()
    };
    assert_eq!(without_id(&made.text), without_id(&opened.text));
    assert_eq!(
        frontmatter::split(&made.text).body,
        format!("{}\nTea at four\n", frontmatter::split(&opened.text).body)
    );
}

#[test]
fn a_capture_that_comes_again_is_not_put_in_again() {
    let (t, k) = open();
    let root = t.vault.root();
    let path = tea(root);
    k.take_in_captures(NOW).unwrap();
    let page = read(root, PAGE);
    tea(root);
    let taken = k.take_in_captures(NOW).unwrap();
    assert_eq!((taken.lines, taken.days.len()), (0, 0));
    assert_eq!(read(root, PAGE), page);
    assert!(!root.join(&path).exists());
    assert_eq!(trashed(root, &path).len(), 2);
    assert!(k.dirty().unwrap().is_empty());

    // A new one beside it goes in, alone.
    tea(root);
    line(root, "new", "01NEW", "2026-10-07T19:00:00Z", "Cake");
    assert_eq!(k.take_in_captures(NOW).unwrap().lines, 1);
    assert_eq!(read(root, PAGE), format!("{page}\nCake\n"));
}

#[test]
fn a_capture_taken_back_stays_in_the_inbox() {
    let (t, k) = open();
    let root = t.vault.root();
    let path = tea(root);
    let before = everything(root);
    k.take_in_captures(NOW).unwrap();
    k.undo_commit(&head(&k).id, NOW).unwrap();
    assert_eq!(everything(root), before);

    let commit = head(&k).id;
    assert_eq!(k.take_in_captures(NOW).unwrap(), Default::default());
    assert!(root.join(&path).is_file());
    assert_eq!(head(&k).id, commit);
    // Also after the vault is opened again, with others coming in.
    let k = Kasten::open(root).unwrap();
    line(root, "new", "01NEW", "2026-10-07T19:00:00Z", "Cake");
    assert_eq!(k.take_in_captures(NOW).unwrap().lines, 1);
    assert!(!read(root, PAGE).contains("Tea"));
    assert!(root.join(&path).is_file());
}

#[test]
fn a_failure_part_way_leaves_everything_as_it_was() {
    let (t, k) = open();
    let root = t.vault.root();
    put(root, PAGE, "Mine\n");
    tea(root);
    put(
        root,
        "inbox/web/new-page.md",
        &capture("01B", "2026-10-08T08:00:00Z", "2027-01-01", "Hi"),
    );
    put(
        root,
        "inbox/web/later.md",
        &capture("01C", "2026-10-08T08:00:00Z", "2031-01-01", "Hi"),
    );
    // A file where the last day's folder has to go.
    put(root, "journal/2031", "in the way");
    let before = everything(root);
    assert!(k.take_in_captures(NOW).is_err());
    assert_eq!(everything(root), before);
    assert!(!head(&k).message.contains(CAPTURES_TRAILER));

    fs::remove_file(root.join("journal/2031")).unwrap();
    assert_eq!(k.take_in_captures(NOW).unwrap().lines, 3);
}

#[test]
fn what_cannot_be_taken_in_stays_and_holds_up_nothing() {
    let (t, k) = open();
    let root = t.vault.root();
    let made = "2026-10-07T08:00:00Z";
    put(
        root,
        "inbox/web/empty.md",
        &capture("01A", made, DAY, " \n"),
    );
    put(
        root,
        "inbox/web/large.md",
        &capture("01B", made, DAY, &"word ".repeat(300_000)),
    );
    put(
        root,
        "inbox/web/broken.md",
        "---\ncapture: [web\njournal: 2026-10-07\n",
    );
    fs::write(root.join("inbox/web/binary.md"), [0, 159, 146, 150, 0]).unwrap();
    // A page of the journal that is no text.
    put(
        root,
        "inbox/web/unreadable-day.md",
        &capture("01D", made, "2026-10-06", "Hi"),
    );
    fs::create_dir_all(root.join("journal/2026")).unwrap();
    fs::write(
        root.join("journal/2026/2026-10-06.md"),
        [0, 159, 146, 150, 0],
    )
    .unwrap();
    // Two files with one id: the second may say something else.
    line(root, "twin-1", "01T", "2026-10-07T08:00:00Z", "Twin");
    line(root, "twin-2", "01T", "2026-10-07T09:00:00Z", "Other twin");
    #[cfg(unix)]
    {
        put(
            root,
            "library/target.md",
            &capture("01L", made, DAY, "Linked"),
        );
        let link = root.join("inbox/web/link.md");
        std::os::unix::fs::symlink(root.join("library/target.md"), link).unwrap();
    }
    let mut stays = everything(root);
    stays.retain(|path, _| path.starts_with(root.join("inbox")) && !path.ends_with("twin-1.md"));
    tea(root);

    assert_eq!(k.take_in_captures(NOW).unwrap().lines, 2);
    let page = read(root, PAGE);
    assert!(page.ends_with("Twin\n\nTea at four\n"), "{page}");
    let after = everything(root);
    for (path, bytes) in &stays {
        assert_eq!(after.get(path), Some(bytes), "{}", path.display());
    }
    // And the next time finds nothing to do.
    let commit = head(&k).id;
    assert_eq!(k.take_in_captures(NOW).unwrap(), Default::default());
    assert_eq!(head(&k).id, commit);
}

#[cfg(unix)]
#[test]
fn a_folder_that_is_a_link_is_not_followed() {
    let (t, k) = open();
    let root = t.vault.root();
    let elsewhere = dev_vault();
    let path = tea(elsewhere.vault.root());
    fs::create_dir_all(root.join("inbox")).unwrap();
    let web = elsewhere.vault.root().join("inbox/web");
    std::os::unix::fs::symlink(web, root.join("inbox/web")).unwrap();
    assert_eq!(k.take_in_captures(NOW).unwrap(), Default::default());
    assert!(elsewhere.vault.root().join(path).is_file());
}

#[test]
fn a_persons_own_notes_are_left_alone() {
    let (t, k) = open();
    let root = t.vault.root();
    let captured = capture("01A", "2026-10-07T08:00:00Z", DAY, "Mine");
    let own = captured.replace("capture: web\n", "");
    put(root, "inbox/mine.md", &captured);
    put(root, "library/mine.md", &captured);
    put(root, "inbox/web/deeper/mine.md", &captured);
    put(root, "inbox/web/mine.md", &own);
    let before = everything(root);
    assert_eq!(k.take_in_captures(NOW).unwrap(), Default::default());
    assert_eq!(everything(root), before);
}

#[test]
fn works_in_a_vault_without_history() {
    let t = dev_vault();
    let root = t.vault.root();
    let k = Kasten::open(root).unwrap();
    assert!(!k.has_history());
    let path = tea(root);
    assert_eq!(k.take_in_captures(NOW).unwrap().lines, 1);
    let page = read(root, PAGE);
    assert!(page.ends_with("Tea at four\n"));
    // Sent again: the trash says it was here.
    tea(root);
    assert_eq!(k.take_in_captures(NOW).unwrap().lines, 0);
    assert_eq!(read(root, PAGE), page);
    assert!(!root.join(&path).exists());
}

/// The edit that waits for its commit is the person's own change, and stays
/// when the captures are taken back.
#[test]
fn undo_leaves_what_was_typed_before() {
    let (t, k) = open();
    let root = t.vault.root();
    let day = k.journal(&Actor::Human, None, DAY, NOW).unwrap();
    k.save_body(&Actor::Human, PAGE, "Typed\n", &day.hash, NOW)
        .unwrap();
    let typed = read(root, PAGE);
    tea(root);
    k.take_in_captures(NOW).unwrap();
    k.undo_commit(&head(&k).id, NOW).unwrap();
    assert_eq!(read(root, PAGE), typed);
}
