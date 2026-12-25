//! Highlights on pages kept from the web, all of them in one list, a card made
//! from one, and one put back after it was taken off.

use std::fs;

use crate::common::{self, NOW};
use crate::highlights::open;
use kasten_core::Kasten;
use kasten_core::history::Actor;
use kasten_core::text_highlights::{NewTextHighlight, TextAnchor, TextHighlight};

const PAGE: &str = "inbox/a-long-read.md";
const SIDECAR: &str = "inbox/a-long-read.highlights.json";
const DAY: &str = "2026-10-12";

fn kept(t: &common::TempVault, k: &Kasten) {
    fs::write(
        t.vault.root().join(PAGE),
        "---\nid: 01PAGE\ntitle: A long read\ntype: card\nurl: https://example.com/read\n---\nFirst words, then more.\n",
    )
    .unwrap();
    k.reindex().unwrap();
}

fn mark(k: &Kasten, quote: &str, comment: Option<&str>) -> TextHighlight {
    let new = NewTextHighlight {
        anchor: TextAnchor {
            quote: quote.into(),
            prefix: None,
            suffix: None,
            section: None,
        },
        color: "green".into(),
        comment: comment.map(str::to_owned),
    };
    k.add_text_highlight(&Actor::Human, PAGE, &new, NOW)
        .unwrap()
}

#[test]
fn lists_every_page_with_highlights_but_not_the_trash_or_a_pdfs_own() {
    let (t, k) = open();
    kept(&t, &k);
    assert!(
        k.all_text_highlights().unwrap().is_empty(),
        "the sample PDF's are its own"
    );
    let h = mark(&k, "First words", None);
    let all = k.all_text_highlights().unwrap();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].path, PAGE);
    assert_eq!(all[0].title, "A long read");
    assert_eq!(all[0].url.as_deref(), Some("https://example.com/read"));
    assert_eq!(all[0].highlights[0].id, h.id);
    assert_eq!(all[0].problem, None);

    // A note named like a PDF does not show the PDF's highlights as its own.
    fs::write(
        t.vault.root().join("sources/zettelkasten-primer.md"),
        "Notes\n",
    )
    .unwrap();
    assert_eq!(k.all_text_highlights().unwrap().len(), 1);

    // A file that cannot be read is told, and stays as it is.
    let broken = "<<<<<<< HEAD\n{\"highlights\": []}\n";
    let good = fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap();
    fs::write(t.vault.root().join(SIDECAR), broken).unwrap();
    let all = k.all_text_highlights().unwrap();
    assert!(all[0].highlights.is_empty());
    let problem = all[0].problem.as_deref().unwrap();
    assert!(problem.contains(SIDECAR), "{problem}");
    assert!(
        k.text_highlight_card(&Actor::Human, PAGE, &h.id, DAY, NOW)
            .is_err()
    );
    assert_eq!(
        fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap(),
        broken
    );
    fs::write(t.vault.root().join(SIDECAR), good).unwrap();

    k.trash(&Actor::Human, PAGE, NOW).unwrap();
    assert!(k.all_text_highlights().unwrap().is_empty());
}

#[test]
fn a_card_links_to_its_page_and_follows_it() {
    let (t, k) = open();
    kept(&t, &k);
    let page = k.read(PAGE).unwrap().text;
    let h = mark(&k, "First words", Some("Mine"));
    let commits = k.log(None, 500).unwrap().len();
    let card = k
        .text_highlight_card(&Actor::Human, PAGE, &h.id, DAY, NOW)
        .unwrap();
    assert_eq!(card.meta.kind, "highlight");
    assert_eq!(card.meta.title, "First words");
    assert!(
        card.text.contains(&format!(
            "source: {{file: {PAGE}, highlight: {}, note: 01PAGE}}\n",
            h.id
        )),
        "{}",
        card.text
    );
    assert!(
        card.text
            .ends_with("---\n> First words\n\nMine\n\nFrom [[A long read]]\n"),
        "{}",
        card.text
    );
    assert_eq!(k.read(PAGE).unwrap().text, page, "the page is not touched");
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1, "one change");
    let listed = k.text_highlights(PAGE).unwrap();
    assert_eq!(listed[0].card_id, card.meta.id);
    assert_eq!(listed[0].card.as_deref(), Some(card.meta.path.as_str()));

    // Asked again: the same card, nothing written.
    let again = k
        .text_highlight_card(&Actor::Human, PAGE, &h.id, DAY, NOW)
        .unwrap();
    assert_eq!(again.meta.path, card.meta.path);
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);

    // The page under a new title: the link follows, the id finds it.
    let renamed = k.rename(&Actor::Human, PAGE, "Another name", NOW).unwrap();
    assert_ne!(renamed.note.meta.path, PAGE);
    let after = k.read(&card.meta.path).unwrap().text;
    assert!(after.contains("[[Another name]]"), "{after}");
    assert_eq!(
        k.path_of_id("01PAGE").unwrap(),
        Some(renamed.note.meta.path)
    );
}

#[test]
fn undoing_a_card_takes_back_the_card_and_its_mark() {
    let (t, k) = open();
    kept(&t, &k);
    let h = mark(&k, "First words", None);
    let before = fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap();
    let card = k
        .text_highlight_card(&Actor::Human, PAGE, &h.id, DAY, NOW)
        .unwrap();
    let commit = k.log(None, 1).unwrap().remove(0).id;
    k.undo_commit(&commit, NOW).unwrap();
    assert!(!t.vault.root().join(&card.meta.path).exists());
    assert_eq!(
        fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap(),
        before
    );
}

#[test]
fn a_highlight_taken_off_is_put_back_as_it_was() {
    let (t, k) = open();
    kept(&t, &k);
    let first = mark(&k, "First words", Some("Mine"));
    k.text_highlight_card(&Actor::Human, PAGE, &first.id, DAY, NOW)
        .unwrap();
    let before = fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap();
    let shown = k.text_highlights(PAGE).unwrap().remove(0);
    k.remove_text_highlight(&Actor::Human, PAGE, &first.id, NOW)
        .unwrap();
    k.put_back_text_highlight(&Actor::Human, PAGE, &shown, NOW)
        .unwrap();
    assert_eq!(
        fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap(),
        before
    );

    // Again: nothing changes, also when the one there was edited since.
    let commits = k.log(None, 500).unwrap().len();
    let mut other = shown.clone();
    other.comment = Some("Not this".into());
    k.put_back_text_highlight(&Actor::Human, PAGE, &other, NOW)
        .unwrap();
    assert_eq!(k.log(None, 500).unwrap().len(), commits);
    assert_eq!(
        fs::read_to_string(t.vault.root().join(SIDECAR)).unwrap(),
        before
    );

    let agent = Actor::Agent {
        client: "test".into(),
        session: "s1".into(),
    };
    assert!(
        k.put_back_text_highlight(&agent, PAGE, &shown, NOW)
            .is_err()
    );
}
