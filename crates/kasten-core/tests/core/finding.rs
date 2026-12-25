//! What the search box finds: words inside words, words put right, notes with
//! most of the words, their order, what is lit in them, and an index made by an
//! earlier version that is filled while it is used.

use crate::common;

use std::fs;
use std::path::PathBuf;

use common::dev_vault;
use kasten_core::index::Index;
use kasten_core::{FindRequest, Found, FoundNotes, Kasten, Span};
use rusqlite::Connection;

fn write(t: &common::TempVault, path: &str, text: &str) {
    let file = t.vault.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

/// A vault with these notes in its library besides the fixture's.
fn with(notes: &[(&str, &str, &str)]) -> (common::TempVault, Kasten) {
    let t = dev_vault();
    for (name, title, body) in notes {
        write(
            &t,
            &format!("library/{name}.md"),
            &format!("---\ntitle: {title}\n---\n{body}\n"),
        );
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    while k.fill_search().unwrap() {}
    (t, k)
}

fn find(k: &Kasten, query: &str) -> FoundNotes {
    k.find_notes(&FindRequest {
        query: query.to_owned(),
        ..FindRequest::default()
    })
    .unwrap()
}

/// The names in the library that `query` finds, in order.
fn names(found: &FoundNotes) -> Vec<&str> {
    found
        .hits
        .iter()
        .filter_map(|h| h.path.strip_prefix("library/")?.strip_suffix(".md"))
        .collect()
}

fn hit<'a>(found: &'a FoundNotes, name: &str) -> &'a Found {
    let path = format!("library/{name}.md");
    found
        .hits
        .iter()
        .find(|h| h.path == path)
        .unwrap_or_else(|| panic!("{name} is not in {found:?}"))
}

/// The lit parts of a text, read as the window reads them.
fn lit(text: &str, marks: &[Span]) -> Vec<String> {
    let units: Vec<u16> = text.encode_utf16().collect();
    marks
        .iter()
        .map(|[from, to]| String::from_utf16(&units[*from as usize..*to as usize]).unwrap())
        .collect()
}

fn index_file(t: &common::TempVault) -> PathBuf {
    t.vault.root().join(".kasten/cache/index.sqlite")
}

#[test]
fn finds_words_inside_words() {
    let (_t, k) = with(&[
        ("app", "KastenQuux", "Its name."),
        ("text", "Other", "We tried megaquuxing twice."),
        ("quux", "Third", "A quux begins here."),
    ]);
    let found = find(&k, "quux");
    assert_eq!(names(&found), ["app", "quux", "text"]);
    assert_eq!(found.meant, None);
    let app = hit(&found, "app");
    assert_eq!(lit(&app.title, &app.title_marks), ["Quux"]);
    assert_eq!(app.snippet, "", "only the title matched");
    let text = hit(&found, "text");
    assert_eq!(lit(&text.snippet, &text.snippet_marks), ["quux"]);
    // The tools of agents and the command line find the same.
    assert_eq!(k.search("quux", 10).unwrap().len(), 3);
    // Quotes mean what they hold as it is written.
    assert_eq!(names(&find(&k, "\"quux\"")), ["quux"]);
}

#[test]
fn finds_words_in_scripts_without_spaces() {
    let (_t, k) = with(&[
        ("zh", "工作", "我们的项目计划已经完成。"),
        ("mixed", "混合", "今天使用Blorpflow管理笔记"),
        ("ja", "メモ", "昨日は東京都庭園美術館へ行った。"),
        ("th", "บันทึก", "วันนี้ฉันไปซื้อหนังสือที่ร้าน"),
        ("ko", "메모", "새로운프로젝트를 시작했다"),
        ("zh-title", "年度项目回顾", "没有别的。"),
    ]);
    for (query, name) in [
        ("计划", "zh"),
        ("计", "zh"),
        ("成", "zh"),
        ("项目计划", "zh"),
        ("美術館", "ja"),
        ("หนังสือ", "th"),
        ("프로젝트", "ko"),
        ("blorp", "mixed"),
        ("blorpflow管理", "mixed"),
        ("管理 blorpflow", "mixed"),
    ] {
        let found = find(&k, query);
        assert_eq!(names(&found), [name], "{query}");
        let first = &found.hits[0];
        assert!(!first.snippet_marks.is_empty(), "{query}: {first:?}");
    }
    let found = find(&k, "项目");
    assert_eq!(names(&found), ["zh-title", "zh"], "a title comes first");
    let zh = hit(&found, "zh");
    assert_eq!(lit(&zh.snippet, &zh.snippet_marks), ["项目"]);
    // Letters that stand apart are not a word.
    assert!(names(&find(&k, "项计")).is_empty());
    // Nor are pairs of letters that are all there, but not beside each other.
    assert!(names(&find(&k, "目计划项目")).is_empty());
}

#[test]
fn puts_a_misspelt_word_right_and_says_so() {
    let (_t, k) = with(&[
        ("a", "Xylophone", "Plays café music with a glockenspiel."),
        ("b", "Quiet", "A xylophone in the corner."),
    ]);
    let found = find(&k, "xylohpone");
    assert_eq!(names(&found), ["a", "b"]);
    assert_eq!(found.meant.as_deref(), Some("xylophone"));
    let a = hit(&found, "a");
    assert_eq!(lit(&a.title, &a.title_marks), ["Xylophone"]);
    // The rest of the query stays, and filters still narrow.
    let found = find(&k, "music type:page glokenspeil");
    assert_eq!(found.meant.as_deref(), Some("music type:page glockenspiel"));
    assert_eq!(names(&found), ["a"]);
    assert!(find(&k, "xylohpone type:card").hits.is_empty());
    // Accents are no mistakes, and nor is another order.
    let found = find(&k, "music cafe");
    assert_eq!((names(&found), &found.meant), (vec!["a"], &None));
    // A phrase is meant as it is written, and three letters say too little.
    assert!(find(&k, "\"xylohpone\"").hits.is_empty());
    assert_eq!(find(&k, "xqy").meant, None);
}

#[test]
fn adds_notes_with_most_of_the_words_after_all_others() {
    let (_t, k) = with(&[
        ("all", "One", "The walrus sings an operetta in winterthur."),
        ("most", "Walrus operetta", "Without a place."),
        ("one", "Two", "Only a walrus."),
    ]);
    let found = find(&k, "walrus operetta winterthur");
    assert_eq!(names(&found), ["all", "most"]);
    assert!(!hit(&found, "all").near && hit(&found, "most").near);
    // Of two words both must be there.
    assert_eq!(names(&find(&k, "winterthur walrus")), ["all"]);
    // Filters narrow these too.
    assert!(
        find(&k, "walrus operetta winterthur type:card")
            .hits
            .is_empty()
    );
}

#[test]
fn puts_titles_before_headings_before_text() {
    let (_t, k) = with(&[
        ("text", "Alpha", "Some words, then a zorble at last."),
        ("heading", "Beta", "# On the zorble\n\nMore."),
        ("part", "My zorble", "x"),
        ("start", "Zorble machines", "x"),
        ("exact", "Zorble", "x"),
        ("begins", "The zorbles", "x"),
    ]);
    let order = ["exact", "start", "part", "begins", "heading", "text"];
    assert_eq!(names(&find(&k, "zorble")), order);
    let found = find(&k, "zorble");
    assert_eq!(
        hit(&found, "heading").heading.as_deref(),
        Some("On the zorble")
    );
    // A page opened lately comes higher, never over one called what was typed.
    let found = k
        .find_notes(&FindRequest {
            query: "zorble".to_owned(),
            recent: vec![
                "library/begins.md".to_owned(),
                "library/start.md".to_owned(),
            ],
            limit: 0,
        })
        .unwrap();
    assert_eq!(names(&found)[..2], ["exact", "start"]);
    let few = k
        .find_notes(&FindRequest {
            query: "zorble".to_owned(),
            limit: 2,
            recent: Vec::new(),
        })
        .unwrap();
    assert_eq!((names(&few), few.more), (order[..2].to_vec(), true));
}

#[test]
fn lights_the_words_past_emoji_accents_and_markdown() {
    let (_t, k) = with(&[(
        "a",
        "🙂 Crème brûlée",
        "## Zucker 🍮\n\n- [ ] 🙂 Take **Vanille** and a [brûlée](https://x.example/brulee) torch.",
    )]);
    let found = find(&k, "brulee vanille");
    let a = hit(&found, "a");
    assert_eq!(lit(&a.title, &a.title_marks), ["brûlée"]);
    assert_eq!(a.snippet, "🙂 Take Vanille and a brûlée torch.");
    assert_eq!(lit(&a.snippet, &a.snippet_marks), ["Vanille", "brûlée"]);
    assert_eq!(a.heading.as_deref(), Some("Zucker 🍮"));
}

#[test]
fn lists_the_places_inside_a_note() {
    let (_t, k) = with(&[(
        "a",
        "Long",
        "# Start\nThe gnomon casts a shadow.\n\nNothing.\n\n## Later\nTwo *gnomons* 🙂 and a sundial.\n",
    )]);
    let path = "library/a.md";
    let found = k.find_passages(path, "gnomon", 0).unwrap();
    let lines: Vec<usize> = found.iter().map(|p| p.line).collect();
    assert_eq!(lines, [1, 6]);
    assert_eq!(found[1].text, "Two gnomons 🙂 and a sundial.");
    assert_eq!(lit(&found[1].text, &found[1].marks), ["gnomon"]);
    assert_eq!(found[1].heading.as_deref(), Some("Later"));
    // The line with both words, when only one may be given.
    let found = k.find_passages(path, "gnomon sundial", 1).unwrap();
    assert_eq!(found[0].line, 6);
    // Filters are the search's, and a misspelt word is put right here too.
    let found = k.find_passages(path, "tag:x gnomno", 0).unwrap();
    assert_eq!(found.len(), 2);
    assert!(k.find_passages(path, "tag:x", 0).unwrap().is_empty());
}

#[test]
fn filters_alone_still_list_the_newest() {
    let (_t, k) = with(&[("a", "Gamma", "Some text.")]);
    let found = find(&k, "type:page under:library/a.md");
    assert_eq!(names(&found), ["a"]);
    assert_eq!(hit(&found, "a").snippet, "Some text.");
    assert!(find(&k, "  ").hits.is_empty());
}

/// The index as version 1.2.5 leaves it: without the tables added since.
fn as_before(t: &common::TempVault) {
    let conn = Connection::open(index_file(t)).unwrap();
    conn.execute_batch("DROP TABLE pairs; DROP TABLE pairs_read;")
        .unwrap();
}

fn rows(t: &common::TempVault, sql: &str) -> i64 {
    let conn = Connection::open(index_file(t)).unwrap();
    conn.query_row(sql, [], |r| r.get(0)).unwrap()
}

#[test]
fn keeps_and_fills_an_index_of_the_version_before() {
    let (t, k) = with(&[("zh", "工作", "我们的项目计划。")]);
    drop(k);
    as_before(&t);
    let conn = Connection::open(index_file(&t)).unwrap();
    // A sign that the index is the same one, not a new one.
    conn.execute("INSERT INTO meta (key, value) VALUES ('sign', '1')", [])
        .unwrap();
    drop(conn);
    let k = Kasten::open(t.vault.root()).unwrap();
    // What it could answer it still answers.
    assert!(!find(&k, "zettelkasten").hits.is_empty());
    assert!(names(&find(&k, "计划")).is_empty(), "not filled yet");
    while k.fill_search().unwrap() {}
    assert_eq!(names(&find(&k, "计划")), ["zh"]);
    assert_eq!(rows(&t, "SELECT count(*) FROM meta WHERE key = 'sign'"), 1);
    assert_eq!(
        rows(&t, "SELECT count(*) FROM notes"),
        rows(&t, "SELECT count(*) FROM pairs_read")
    );
}

#[test]
fn a_row_number_used_again_by_another_program_is_noticed() {
    let (t, k) = with(&[("zh", "工作", "我们的项目计划。")]);
    // Another version takes the note out and gives its number to a new one.
    let other = Connection::open(index_file(&t)).unwrap();
    other
        .execute_batch(
            "UPDATE notes SET path = 'library/new.md', title = '新', title_key = '新', modified = modified + 5
             WHERE path = 'library/zh.md';
             UPDATE fts SET title = '新', body = '今天天气很好。' WHERE rowid = (SELECT num FROM notes WHERE path = 'library/new.md');",
        )
        .unwrap();
    assert!(
        names(&find(&k, "计划")).is_empty(),
        "an old row is not believed"
    );
    assert!(names(&find(&k, "天气")).is_empty(), "not read yet");
    while k.fill_search().unwrap() {}
    assert_eq!(names(&find(&k, "天气")), ["new"]);
    assert!(names(&find(&k, "计划")).is_empty());
    // A note taken out leaves nothing behind.
    other
        .execute_batch(
            "DELETE FROM fts WHERE rowid = (SELECT num FROM notes WHERE path = 'library/new.md');
             DELETE FROM notes WHERE path = 'library/new.md';",
        )
        .unwrap();
    while k.fill_search().unwrap() {}
    assert!(names(&find(&k, "天气")).is_empty());
}

#[test]
fn words_of_notes_changed_since_are_known() {
    let (t, k) = with(&[("a", "Gamma", "Nothing.")]);
    assert!(names(&find(&k, "wibble")).is_empty());
    // This program's own change, and one another program put in the index.
    write(&t, "library/b.md", "The megawibbler.\n");
    k.outside_changes(&["library/b.md".to_owned()], 0);
    assert_eq!(names(&find(&k, "wibble")), ["b"]);
    write(&t, "library/c.md", "An ultrawibble, 项目计划.\n");
    let mut other = Index::open(&index_file(&t)).unwrap();
    other
        .refresh(&t.vault, &["library/c.md".to_owned()])
        .unwrap();
    let found = find(&k, "wibble");
    assert_eq!(found.hits.len(), 2);
    assert_eq!(names(&find(&k, "计划")), ["c"]);
}
