//! Highlights that go in, come back and are corrected several at once: a
//! passage over pages is one highlight, what was removed comes back as it was,
//! and reading a quote again never changes its words.

use std::fs;

use crate::common::NOW;
use crate::highlights::{SIDECAR, SOURCE, import, open, quote};
use kasten_core::history::Actor;
use kasten_core::sources::{HighlightEdit, NewHighlight, ReadAgain, same_words};

fn on(page: u32, text: &str) -> NewHighlight {
    NewHighlight {
        page,
        ..quote(text)
    }
}

fn read(id: &str, text: &str) -> ReadAgain {
    ReadAgain {
        id: id.into(),
        text: text.into(),
    }
}

#[test]
fn a_passage_over_two_pages_is_one_highlight() {
    let (t, k) = open();
    import(&k);
    let commits = k.log(None, 500).unwrap().len();
    let mut parts = [on(3, "starts here"), on(4, "and ends here")];
    parts[1].comment = Some("Mine".into());
    let added = k
        .add_highlights(&Actor::Human, SOURCE, &parts, true, NOW)
        .unwrap();
    assert_ne!(added[0].id, added[1].id);
    assert!(added.iter().all(|h| h.group.as_ref() == Some(&added[0].id)));
    assert_eq!(added[0].comment.as_deref(), Some("Mine"));
    assert_eq!(added[1].comment, None);
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);
    let info = k.sources().unwrap().into_iter().find(|s| s.path == SOURCE);
    assert_eq!(info.unwrap().highlights, 1);

    // Asked of the second part, it is done to the passage.
    let edit = HighlightEdit {
        color: Some("blue".into()),
        comment: Some("Changed".into()),
    };
    k.edit_highlight(&Actor::Human, SOURCE, &added[1].id, &edit, NOW)
        .unwrap();
    let now = k.highlights(SOURCE).unwrap();
    assert!(now.iter().all(|h| h.color == "blue"));
    assert_eq!(now[0].comment.as_deref(), Some("Changed"));
    assert_eq!(now[1].comment, None);

    let card = k
        .highlight_card(&Actor::Human, SOURCE, &added[1].id, "2026-09-24", NOW)
        .unwrap();
    assert!(card.text.contains("> starts here and ends here\n"));
    assert!(
        card.text
            .contains(&format!("#page=3&highlight={})", added[0].id))
    );
    let now = k.highlights(SOURCE).unwrap();
    assert!(now.iter().all(|h| h.card_id == card.meta.id));

    k.remove_highlight(&Actor::Human, SOURCE, &added[1].id, NOW)
        .unwrap();
    assert!(k.highlights(SOURCE).unwrap().is_empty());
    assert!(t.vault.root().join(&card.meta.path).exists());
}

#[test]
fn many_go_in_together_or_not_at_all() {
    let (t, k) = open();
    import(&k);
    let before = fs::read(t.vault.root().join(SIDECAR)).unwrap();
    let commits = k.log(None, 500).unwrap().len();
    let mut list = vec![on(1, "one"), on(2, "two")];
    list[1].color = "red".into();
    assert!(
        k.add_highlights(&Actor::Human, SOURCE, &list, false, NOW)
            .is_err()
    );
    let many = vec![on(1, "x"); 5_001];
    assert!(
        k.add_highlights(&Actor::Human, SOURCE, &many, false, NOW)
            .is_err()
    );
    assert_eq!(fs::read(t.vault.root().join(SIDECAR)).unwrap(), before);
    assert_eq!(k.log(None, 500).unwrap().len(), commits);

    let added = k
        .add_highlights(&Actor::Human, SOURCE, &vec![on(1, "x"); 300], false, NOW)
        .unwrap();
    let mut ids: Vec<&str> = added.iter().map(|h| h.id.as_str()).collect();
    ids.sort_unstable();
    ids.dedup();
    assert_eq!(ids.len(), 300);
    assert!(added.iter().all(|h| h.group.is_none()));
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);
}

#[test]
fn what_was_removed_comes_back_with_its_place_and_every_key() {
    let (t, k) = open();
    import(&k);
    let file = t.vault.root().join(SIDECAR);
    let text = r#"{
  "title": "Attention",
  "mine": 1,
  "highlights": [
    {"id": "a", "page": 1, "rects": [[1, 2, 3, 4]], "text": "first", "color": "teal", "note": {"x": 1}, "created": "2026-01-02T00:00:00Z"},
    {"id": "b", "page": 1, "rects": [], "text": "second", "color": "yellow", "comment": "c", "card_id": "C1", "created": "2026-01-02T00:00:00Z"},
    {"id": "c", "page": 2, "rects": [], "text": "third", "color": "green", "created": "2026-01-03T00:00:00Z"}
  ]
}
"#;
    fs::write(&file, text).unwrap();
    let all = k.highlights(SOURCE).unwrap();
    k.remove_highlight(&Actor::Human, SOURCE, "a", NOW).unwrap();
    k.remove_highlight(&Actor::Human, SOURCE, "b", NOW).unwrap();
    k.put_back_highlights(&Actor::Human, SOURCE, &all[1..2], NOW)
        .unwrap();
    k.put_back_highlights(&Actor::Human, SOURCE, &all[..1], NOW)
        .unwrap();
    let back: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
    let was: serde_json::Value = serde_json::from_str(text).unwrap();
    assert_eq!(back, was);

    // One that is there is never written over.
    let mut other = all[0].clone();
    other.text = "something else".into();
    let refused = k.put_back_highlights(&Actor::Human, SOURCE, &[other], NOW);
    assert!(refused.unwrap_err().to_string().contains("there already"));
    assert_eq!(k.highlights(SOURCE).unwrap()[0].text, "first");
}

#[test]
fn a_highlight_comes_back_after_the_app_was_started_again() {
    let (t, k) = open();
    import(&k);
    let mut first = quote("first");
    first.comment = Some("Kept".into());
    k.add_highlight(&Actor::Human, SOURCE, &first, NOW).unwrap();
    let all = k.highlights(SOURCE).unwrap();
    k.remove_highlight(&Actor::Human, SOURCE, &all[0].id, NOW)
        .unwrap();
    drop(k);
    let k = kasten_core::Kasten::open(t.vault.root()).unwrap();
    k.put_back_highlights(&Actor::Human, SOURCE, &all, NOW)
        .unwrap();
    assert_eq!(k.highlights(SOURCE).unwrap(), all);
}

#[test]
fn only_spaces_and_hyphens_are_corrected() {
    assert!(same_words("vault.AbstractNotes", "vault. Abstract Notes"));
    assert!(same_words("under- stand", "understand"));
    assert!(!same_words("One two", "One too"));
    assert!(!same_words(" - ", ""));

    let (t, k) = open();
    import(&k);
    let mut new = quote("found again.This short");
    new.comment = Some("My words".into());
    let h = k.add_highlight(&Actor::Human, SOURCE, &new, NOW).unwrap();
    let other = k
        .add_highlight(&Actor::Human, SOURCE, &quote("Stays asit is"), NOW)
        .unwrap();
    let card = k
        .highlight_card(&Actor::Human, SOURCE, &h.id, "2026-09-24", NOW)
        .unwrap();
    let file = t.vault.root().join(SIDECAR);
    let text = fs::read_to_string(&file).unwrap();
    fs::write(&file, text.replace("\"color\"", "\"mine\": 7, \"color\"")).unwrap();
    k.commit_external().unwrap();
    let commits = k.log(None, 500).unwrap().len();

    let texts = [
        read(&h.id, "found again. This short"),
        read(&other.id, "Other words altogether"),
        read("gone", "x"),
    ];
    let now = k
        .reread_highlights(&Actor::Human, SOURCE, &texts, NOW)
        .unwrap();
    assert_eq!(now.len(), 2);
    assert_eq!(now[0].text, "found again. This short");
    assert_eq!(now[0].comment.as_deref(), Some("My words"));
    assert_eq!(now[0].card.as_deref(), Some(card.meta.path.as_str()));
    assert_eq!(now[1].text, "Stays asit is");
    assert_eq!(
        fs::read_to_string(&file)
            .unwrap()
            .matches("\"mine\"")
            .count(),
        2
    );
    let corrected = k.read(&card.meta.path).unwrap().text;
    assert_eq!(
        corrected,
        card.text
            .replace("> found again.This short\n", "> found again. This short\n")
    );
    let log = k.log(None, 500).unwrap();
    assert_eq!(log.len(), commits + 1, "the file and the card, one commit");

    // Nothing to correct: nothing written.
    k.reread_highlights(&Actor::Human, SOURCE, &texts, NOW)
        .unwrap();
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);

    k.undo_commit(&log[0].id, NOW).unwrap();
    assert_eq!(k.highlights(SOURCE).unwrap()[0].text, new.text);
    assert_eq!(k.read(&card.meta.path).unwrap().text, card.text);
}

#[test]
fn a_card_whose_quote_was_changed_is_left_alone() {
    let (t, k) = open();
    import(&k);
    let h = k
        .add_highlight(&Actor::Human, SOURCE, &quote("one.Two"), NOW)
        .unwrap();
    let card = k
        .highlight_card(&Actor::Human, SOURCE, &h.id, "2026-09-24", NOW)
        .unwrap();
    let mine = card.text.replace("> one.Two", "> one.Two, she says");
    fs::write(t.vault.root().join(&card.meta.path), &mine).unwrap();
    k.reread_highlights(&Actor::Human, SOURCE, &[read(&h.id, "one. Two")], NOW)
        .unwrap();
    assert_eq!(k.highlights(SOURCE).unwrap()[0].text, "one. Two");
    assert_eq!(
        fs::read_to_string(t.vault.root().join(&card.meta.path)).unwrap(),
        mine
    );
}

#[test]
fn a_file_that_cannot_be_read_is_named_and_never_written() {
    let (t, k) = open();
    import(&k);
    let file = t.vault.root().join(SIDECAR);
    let broken = "{\n<<<<<<< HEAD\n  \"title\": \"a\",\n=======\n  \"title\": \"b\",\n>>>>>>> other\n  \"highlights\": []\n}\n";
    fs::write(&file, broken).unwrap();
    let all = k.all_highlights().unwrap();
    let (bad, rest): (Vec<_>, Vec<_>) = all.iter().partition(|s| s.source.path == SOURCE);
    let problem = bad[0].source.problem.as_deref().unwrap();
    assert!(problem.contains(SIDECAR), "{problem}");
    assert!(problem.contains("two versions"), "{problem}");
    assert!(rest.iter().any(|s| !s.highlights.is_empty()));
    assert!(rest.iter().all(|s| s.source.problem.is_none()));

    let found = k.verify().unwrap().problems;
    let listed: Vec<_> = found.iter().filter(|p| p.kind == "highlights").collect();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].path.as_deref(), Some(SIDECAR));

    let list = [on(1, "one")];
    assert!(
        k.add_highlights(&Actor::Human, SOURCE, &list, false, NOW)
            .is_err()
    );
    assert!(
        k.rename_source(&Actor::Human, SOURCE, "Other", NOW)
            .unwrap_err()
            .to_string()
            .contains(SIDECAR)
    );
    assert_eq!(fs::read_to_string(&file).unwrap(), broken);
}
