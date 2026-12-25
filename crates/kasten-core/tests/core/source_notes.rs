//! A notes page for a PDF: its highlights gathered on an ordinary page, and
//! what is new added later without touching what the person wrote there.

use std::fs;

use crate::common::NOW;
use crate::highlights::{PRIMER_FIRST, SAMPLE, SIDECAR, SOURCE, import, open, quote};
use kasten_core::history::Actor;
use kasten_core::sources::NewHighlight;
use kasten_core::{Instant, Kasten, SourceChapter, SourceNotes};

const DAY: &str = "2026-10-12";

fn chapters() -> Vec<SourceChapter> {
    [("Introduction", 1, 0), ("Model", 3, 0), ("Attention", 4, 1)]
        .into_iter()
        .map(|(title, page, depth)| SourceChapter {
            title: title.into(),
            page,
            depth,
        })
        .collect()
}

fn gather(k: &Kasten) -> SourceNotes {
    k.source_notes(&Actor::Human, SOURCE, &chapters(), DAY, NOW)
        .unwrap()
}

fn mark(k: &Kasten, text: &str, page: u32, minute: u64) -> String {
    let new = NewHighlight {
        page,
        ..quote(text)
    };
    let now = Instant {
        millis: NOW.millis + minute * 60_000,
    };
    k.add_highlight(&Actor::Human, SOURCE, &new, now)
        .unwrap()
        .id
}

#[test]
fn gathers_a_pdfs_highlights_on_an_ordinary_page() {
    let (t, k) = open();
    import(&k);
    let nothing = k.source_notes(&Actor::Human, SOURCE, &[], DAY, NOW);
    assert!(
        nothing
            .unwrap_err()
            .to_string()
            .contains("Nothing is highlighted")
    );
    let late = mark(&k, "Late words", 4, 1);
    let early = mark(&k, "Early words", 1, 2);
    let commits = k.log(None, 500).unwrap().len();
    let made = gather(&k);
    assert!(made.created);
    assert_eq!(made.added, 2);
    assert_eq!(made.note.meta.title, "Notes on Attention Is All You Need");
    assert_eq!(made.note.meta.kind, "page");
    assert!(made.note.meta.path.starts_with("library/"));
    let text = &made.note.text;
    assert!(
        text.contains(&format!("\nhighlights_of: {SOURCE}\n")),
        "{text}"
    );
    assert!(
        text.ends_with(&format!(
            "---\n## Introduction\n\n> Early words\n>\n> [page 1](../{SOURCE}#page=1&highlight={early})\n\n## Model\n\n### Attention\n\n> Late words\n>\n> [page 4](../{SOURCE}#page=4&highlight={late})\n"
        )),
        "{text}"
    );
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);

    // Nothing new: nothing written.
    let again = gather(&k);
    assert_eq!((again.added, again.created, again.commit), (0, false, None));
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);

    // Undo takes the page away, and asking again makes it anew.
    k.undo_commit(&made.commit.unwrap(), NOW).unwrap();
    assert!(!t.vault.root().join(&made.note.meta.path).exists());
    assert!(gather(&k).created);
}

#[test]
fn adds_only_what_is_new_and_leaves_what_the_person_did() {
    let (t, k) = open();
    import(&k);
    mark(&k, "One", 1, 1);
    mark(&k, "Two", 1, 2);
    let made = gather(&k);
    let path = made.note.meta.path.clone();
    // The person deletes the first quotation, writes, and moves the page.
    let gone = made.note.text.find("> One").unwrap();
    let kept = made.note.text.find("> Two").unwrap();
    let mine = format!(
        "{}My own  words\t\n\n{}\n\n\n## Later thoughts\n\nMore.",
        &made.note.text[..gone],
        made.note.text[kept..].trim_end()
    );
    fs::write(t.vault.root().join(&path), &mine).unwrap();
    k.reindex().unwrap();
    let renamed = k.rename(&Actor::Human, &path, "Reading log", NOW).unwrap();
    let path = renamed.note.meta.path;

    assert_eq!(
        gather(&k).added,
        0,
        "a deleted quotation does not come back"
    );
    let three = mark(&k, "Three", 2, 3);
    let more = gather(&k);
    assert_eq!((more.added, more.created), (1, false));
    assert_eq!(more.note.meta.path, path);
    let body = more.note.text.split("---\n").nth(2).unwrap();
    assert!(!body.contains("> One"), "{body}");
    let added = format!("\n> Three\n>\n> [page 2](../{SOURCE}#page=2&highlight={three})\n");
    assert!(body.find(&added).unwrap() < body.find("## Later thoughts").unwrap());
    assert_eq!(
        body.replacen(&added, "", 1),
        mine.split("---\n").nth(2).unwrap(),
        "the rest keeps its bytes"
    );

    // One undo takes back the quotation and what the page knows of it.
    k.undo_commit(&more.commit.unwrap(), NOW).unwrap();
    assert!(!k.read(&path).unwrap().text.contains(&three));
    assert_eq!(gather(&k).added, 1);
}

#[test]
fn a_page_or_a_file_that_cannot_be_read_is_left_alone() {
    let (t, k) = open();
    import(&k);
    mark(&k, "One", 1, 1);
    let path = gather(&k).note.meta.path;
    mark(&k, "Two", 1, 2);
    // A slip in the frontmatter: no second page, and nothing written.
    let file = t.vault.root().join(&path);
    let broken = fs::read_to_string(&file)
        .unwrap()
        .replacen("---\n", "---\nx: [\n", 1);
    fs::write(&file, &broken).unwrap();
    k.reindex().unwrap();
    let refused = k.source_notes(&Actor::Human, SOURCE, &chapters(), DAY, NOW);
    assert!(refused.unwrap_err().to_string().contains("frontmatter"));
    assert_eq!(fs::read_to_string(&file).unwrap(), broken);

    fs::write(t.vault.root().join(SIDECAR), "{").unwrap();
    let refused = k.source_notes(&Actor::Human, SOURCE, &chapters(), DAY, NOW);
    assert!(refused.unwrap_err().to_string().contains(SIDECAR));
}

#[test]
fn another_pdfs_page_is_not_taken_for_its_own() {
    let (_t, k) = open();
    import(&k);
    mark(&k, "One", 1, 1);
    let mine = gather(&k);
    let other = k
        .source_notes(&Actor::Human, SAMPLE, &[], DAY, NOW)
        .unwrap();
    assert!(other.created);
    assert_ne!(other.note.meta.path, mine.note.meta.path);
    assert!(other.note.text.contains(&format!("> {PRIMER_FIRST}\n")));
}
