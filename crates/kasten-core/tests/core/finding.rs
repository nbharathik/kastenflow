//! What the search box finds: words with accents, words inside a sentence of
//! a script without spaces, and what to light in the notes found.

use crate::common;

use std::fs;

use common::{TempVault, dev_vault};
use kasten_core::{FindRequest, Kasten, Span};

fn vault(notes: &[(&str, &str, &str)]) -> (TempVault, Kasten) {
    let t = dev_vault();
    for (name, title, body) in notes {
        let text = format!("---\ntitle: {title}\n---\n{body}\n");
        fs::write(t.vault.root().join(format!("library/{name}.md")), text).unwrap();
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    k.reindex().unwrap();
    (t, k)
}

fn cut(text: &str, spans: &[Span]) -> Vec<String> {
    let units: Vec<u16> = text.encode_utf16().collect();
    spans
        .iter()
        .map(|[from, to]| String::from_utf16(&units[*from as usize..*to as usize]).unwrap())
        .collect()
}

fn ask(query: &str) -> FindRequest {
    FindRequest {
        query: query.into(),
        ..FindRequest::default()
    }
}

#[test]
fn a_word_inside_a_sentence_is_found_in_every_script() {
    let (_t, k) = vault(&[
        ("chinese", "One", "我昨天在图书馆看书。"),
        ("japanese", "Two", "明日は図書館に行きます。"),
        ("thai", "Three", "ฉันกินข้าวที่บ้านทุกวัน"),
        ("thai-other", "Four", "เขากันฝนไว้"),
        ("accent", "Five", "We met at the Cafe\u{301} Zürich."),
        ("title", "東京の旅行", "Plans."),
    ]);
    for (query, name, word) in [
        ("图书馆", "chinese", "图书馆"),
        ("図書館", "japanese", "図書館"),
        ("กิน", "thai", "กิน"),
        ("ที่บ้าน", "thai", "ที่บ้าน"),
        ("café", "accent", "Cafe\u{301}"),
        ("zurich", "accent", "Zürich"),
    ] {
        let path = format!("library/{name}.md");
        let found = k.find_notes(&ask(query)).unwrap().hits;
        let paths: Vec<&str> = found.iter().map(|hit| hit.path.as_str()).collect();
        assert_eq!(paths, [path.as_str()], "{query}");
        assert_eq!(cut(&found[0].snippet, &found[0].snippet_marks), [word]);
        assert!(!found[0].snippet.contains('\u{200B}'));
        // The Library asks this way.
        assert_eq!(k.search(query, 5).unwrap()[0].path, path);
        let passages = k.find_passages(&path, query, 5).unwrap();
        assert_eq!(cut(&passages[0].text, &passages[0].marks), [word]);
    }
    let hit = &k.find_notes(&ask("旅行")).unwrap().hits[0];
    assert_eq!(cut(&hit.title, &hit.title_marks), ["旅行"]);
    assert_eq!(hit.kind, "page");
}

#[test]
fn a_title_named_inside_a_sentence_is_an_unlinked_mention() {
    let (_t, k) = vault(&[
        ("library", "図書館", "Books."),
        ("day", "Day", "明日は図書館に行きます。"),
    ]);
    let found = k.mentions("図書館", "library/library.md").unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].snippet.trim(), "明日は図書館に行きます。");
}

#[test]
fn passages_come_with_their_line_their_heading_and_the_part_that_matches() {
    let long = format!(
        "{}the orchid flowers{}",
        "word ".repeat(60),
        " more".repeat(60)
    );
    let body = format!("Intro\n\n## Care of **orchids**\n\n- [ ] Water the [[orchid]]\n\n{long}");
    let (_t, k) = vault(&[("flowers", "Flowers", &body)]);
    let found = k.find_passages("library/flowers.md", "orchid", 10).unwrap();
    let lines: Vec<(usize, &str)> = found.iter().map(|p| (p.line, p.text.as_str())).collect();
    assert_eq!(
        lines[..2],
        [(2, "Care of orchids"), (4, "Water the orchid")]
    );
    assert!(
        found
            .iter()
            .all(|p| p.heading.as_deref() == Some("Care of orchids"))
    );
    assert!(found[2].text.starts_with('…') && found[2].text.ends_with('…'));
    assert_eq!(cut(&found[2].text, &found[2].marks), ["orchid"]);
    assert_eq!(
        k.find_passages("library/flowers.md", "orchid", 1)
            .unwrap()
            .len(),
        1
    );
    assert!(
        k.find_passages("library/none.md", "orchid", 1)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn an_index_from_before_is_made_again_as_the_vault_opens_and_no_note_changes() {
    let (t, k) = vault(&[("japanese", "Two", "明日は図書館に行きます。")]);
    let listed = k.list().unwrap();
    drop(k);
    let file = t.vault.root().join("library/japanese.md");
    let written = fs::read(&file).unwrap();
    // The words as they were kept before: whole sentences as one word.
    let index = rusqlite::Connection::open(t.vault.root().join(".kasten/cache/index.sqlite"));
    index
        .unwrap()
        .execute_batch(
            "DROP TABLE fts;
             CREATE VIRTUAL TABLE fts USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
             INSERT INTO fts (rowid, title, body) SELECT num, title, '' FROM notes;
             UPDATE meta SET value = '7' WHERE key = 'schema';",
        )
        .unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    let hits = k.search("図書館", 5).unwrap();
    assert_eq!(hits[0].path, "library/japanese.md");
    assert_eq!(k.list().unwrap(), listed);
    assert_eq!(fs::read(&file).unwrap(), written);
}
