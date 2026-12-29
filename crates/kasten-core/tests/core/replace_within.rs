//! Find and replace in a project, in a set of pages or in the whole vault:
//! what each place holds and what never belongs to one, that every guardrail
//! of a replace under a page holds here too, and that one undo gives back
//! every byte.

use std::fs;

use crate::common::{NOW, TempVault};
use crate::replace::{MID, TOP, bytes, commits, open_with, spec, text};
use kasten_core::history::Actor;
use kasten_core::{Expected, FindSpec, Kasten, NoteMatches, ReplaceScope, WideReplace};

const WORD: &str = "quokka";
/// A byte order mark, CRLF, trailing spaces and no last line break.
const CRLF: &str = "\u{feff}---\r\nid: ONE\r\ntitle: One\r\ntags: [quokka]\r\n---\r\nquokka cafes  \r\n\tQuokka museums\r\nlast quokka";
const FILES: [(&str, &str); 6] = [
    ("projects/app/_project.md", "---\ntitle: App\n---\nquokka\n"),
    ("projects/app/pages/one.md", CRLF),
    ("projects/app/cards/two.md", "two: [[quokka]] quokka\n"),
    ("projects/app-old/pages/three.md", "quokka of the old app\n"),
    (
        "library/four.md",
        "---\nid: FOUR\nparent: ONE\n---\nquokka\n",
    ),
    ("templates/five.md", "quokka template\n"),
];

fn open() -> (TempVault, Kasten) {
    open_files(&FILES)
}

fn open_files(files: &[(&str, &str)]) -> (TempVault, Kasten) {
    let t = crate::common::dev_vault();
    for (path, body) in files {
        let file = t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, body).unwrap();
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn project(slug: &str) -> ReplaceScope {
    ReplaceScope::Project {
        slug: slug.to_owned(),
    }
}

fn pages(paths: &[&str]) -> ReplaceScope {
    ReplaceScope::Pages {
        paths: paths.iter().map(|&p| p.to_owned()).collect(),
    }
}

fn expected(found: &[NoteMatches]) -> Vec<Expected> {
    found
        .iter()
        .map(|n| Expected {
            path: n.path.clone(),
            hash: n.hash.clone(),
            count: n.count,
        })
        .collect()
}

fn request(scope: ReplaceScope, with: &str, found: &[NoteMatches]) -> WideReplace {
    WideReplace {
        scope,
        spec: spec(WORD),
        with: with.to_owned(),
        expect: expected(found),
    }
}

fn found_in(k: &Kasten, scope: &ReplaceScope) -> Vec<(String, usize)> {
    k.find_within(scope, &spec(WORD), 50)
        .unwrap()
        .into_iter()
        .map(|n| (n.path, n.count))
        .collect()
}

fn named(rows: &[(&str, usize)]) -> Vec<(String, usize)> {
    rows.iter().map(|&(p, n)| (p.to_owned(), n)).collect()
}

/// Runs a refused request and checks nothing in the vault changed.
fn refused(t: &TempVault, k: &Kasten, actor: &Actor, req: &WideReplace) -> String {
    let was: Vec<Vec<u8>> = FILES.iter().map(|(p, _)| bytes(t, p)).collect();
    let log = commits(k);
    let err = k.replace_within(actor, req, NOW).unwrap_err();
    for ((path, _), was) in FILES.iter().zip(&was) {
        assert_eq!(&bytes(t, path), was, "{path} was written");
    }
    assert_eq!(commits(k), log, "a commit was made");
    err.to_string()
}

#[test]
fn a_project_is_its_folder_and_not_one_whose_name_starts_the_same() {
    let (_t, k) = open();
    assert_eq!(
        found_in(&k, &project("app")),
        named(&[
            ("projects/app/_project.md", 1),
            ("projects/app/cards/two.md", 1),
            ("projects/app/pages/one.md", 3),
        ])
    );
    assert_eq!(
        found_in(&k, &project("app-old")),
        named(&[("projects/app-old/pages/three.md", 1)])
    );
}

#[test]
fn a_project_name_that_is_no_folder_name_is_refused() {
    let (t, k) = open();
    let all = k
        .find_within(&ReplaceScope::Vault, &spec(WORD), 50)
        .unwrap();
    for slug in [
        "",
        ".",
        "..",
        "../library",
        "app/../app-old",
        "app/pages",
        "app\\pages",
        "a..b",
        ".hidden",
        "nowhere",
        "ap",
        "app/",
    ] {
        assert!(
            k.find_within(&project(slug), &spec(WORD), 50).is_err(),
            "{slug:?} was looked in"
        );
        refused(&t, &k, &Actor::Human, &request(project(slug), "x", &all));
    }
}

#[test]
fn the_vault_is_every_note_but_templates() {
    let mut files = FILES.to_vec();
    files.push(("templates/ai/act.md", "quokka action\n"));
    files.push((".trash/2026-10-06/library/gone.md", "quokka\n"));
    let (_t, k) = open_files(&files);
    assert_eq!(
        found_in(&k, &ReplaceScope::Vault),
        named(&[
            ("library/four.md", 1),
            ("projects/app-old/pages/three.md", 1),
            ("projects/app/_project.md", 1),
            ("projects/app/cards/two.md", 1),
            ("projects/app/pages/one.md", 3),
        ])
    );
    assert_eq!(
        k.find_within(&ReplaceScope::Vault, &spec(WORD), 2)
            .unwrap()
            .len(),
        2
    );
}

#[test]
fn pages_are_looked_in_once_each_in_the_order_given_and_only_if_they_are_notes() {
    let (_t, k) = open();
    let some = pages(&[
        "projects/app/pages/one.md",
        "library/four.md",
        "projects/app/pages/one.md",
        "library/gone.md",
        "templates/five.md",
        ".trash/2026-10-06/library/gone.md",
        "../outside.md",
    ]);
    assert_eq!(
        found_in(&k, &some),
        named(&[("projects/app/pages/one.md", 3), ("library/four.md", 1)])
    );
    assert!(found_in(&k, &pages(&[])).is_empty());
}

#[test]
fn finds_the_same_in_many_pages_as_in_few_and_in_order() {
    // Enough that the pages are shared out among threads.
    let many: Vec<(String, String)> = (0..700)
        .map(|i| {
            let body = if i % 7 == 0 { "a QUOKKA\n" } else { "none\n" };
            (format!("library/m{i:04}.md"), body.to_owned())
        })
        .collect();
    let files: Vec<(&str, &str)> = many.iter().map(|(p, b)| (p.as_str(), b.as_str())).collect();
    let (_t, k) = open_with(&files);
    let want: Vec<(String, usize)> = many
        .iter()
        .filter(|(_, body)| body.contains("QUOKKA"))
        .map(|(path, _)| (path.clone(), 1))
        .collect();
    let all: Vec<(String, usize)> = k
        .find_within(&ReplaceScope::Vault, &spec(WORD), 1000)
        .unwrap()
        .into_iter()
        .map(|n| (n.path, n.count))
        .collect();
    assert_eq!(all, want);
    assert_eq!(found_in(&k, &ReplaceScope::Vault), want[..50]);
}

#[test]
fn replaces_in_the_project_as_one_commit_and_undo_gives_every_byte_back() {
    let (t, k) = open();
    let was: Vec<Vec<u8>> = FILES.iter().map(|(p, _)| bytes(&t, p)).collect();
    let log = commits(&k);
    let found = k.find_within(&project("app"), &spec(WORD), 50).unwrap();
    let done = k
        .replace_within(
            &Actor::Human,
            &request(project("app"), "wombat", &found),
            NOW,
        )
        .unwrap();
    assert_eq!((done.total, done.notes.len()), (5, 3));
    assert_eq!(commits(&k), log + 1);
    assert_eq!(
        k.log(None, 1).unwrap()[0].summary,
        "replace: “quokka” → “wombat” in 3 pages"
    );
    assert_eq!(
        bytes(&t, "projects/app/pages/one.md"),
        "\u{feff}---\r\nid: ONE\r\ntitle: One\r\ntags: [quokka]\r\n---\r\nwombat cafes  \r\n\twombat museums\r\nlast wombat".as_bytes()
    );
    assert_eq!(
        text(&t, "projects/app/cards/two.md"),
        "two: [[quokka]] wombat\n"
    );
    for path in [
        "projects/app-old/pages/three.md",
        "library/four.md",
        "templates/five.md",
    ] {
        assert!(!text(&t, path).contains("wombat"), "{path}");
    }
    k.undo_commit(&done.commit.expect("a commit"), NOW).unwrap();
    for ((path, _), was) in FILES.iter().zip(&was) {
        assert_eq!(&bytes(&t, path), was, "{path} did not come back whole");
    }
}

#[test]
fn undo_keeps_what_another_program_wrote_before_the_replace() {
    let (t, k) = open();
    let file = t.vault.root().join("library/four.md");
    fs::write(&file, "quokka, and a line from another editor\r\n").unwrap();
    let place = pages(&["library/four.md"]);
    let found = k.find_within(&place, &spec(WORD), 50).unwrap();
    let done = k
        .replace_within(&Actor::Human, &request(place, "wombat", &found), NOW)
        .unwrap();
    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_eq!(
        text(&t, "library/four.md"),
        "quokka, and a line from another editor\r\n"
    );
}

#[test]
fn a_page_outside_the_place_stops_everything() {
    let (t, k) = open();
    let all = k
        .find_within(&ReplaceScope::Vault, &spec(WORD), 50)
        .unwrap();
    for scope in [
        project("app"),
        project("app-old"),
        pages(&["library/four.md"]),
    ] {
        let why = refused(&t, &k, &Actor::Human, &request(scope, "x", &all));
        assert!(why.contains("not in that place"), "{why}");
    }
    for path in [
        "templates/five.md",
        "templates/ai/act.md",
        ".trash/2026-10-06/library/top.md",
        ".kasten/config.yaml",
        "projects/app/../app-old/pages/three.md",
        "../outside.md",
        "/etc/hosts.md",
        "library\\four.md",
        "library/four.txt",
    ] {
        // Named in the place too: that lets nothing in.
        for scope in [ReplaceScope::Vault, pages(&[path])] {
            let mut req = request(scope, "x", &[]);
            req.expect.push(Expected {
                path: path.to_owned(),
                hash: kasten_core::content_hash("quokka template\n"),
                count: 1,
            });
            refused(&t, &k, &Actor::Human, &req);
        }
    }
}

#[test]
fn a_page_changed_since_the_preview_stops_everything() {
    let (t, k) = open();
    let place = ReplaceScope::Vault;
    let found = k.find_within(&place, &spec(WORD), 50).unwrap();
    fs::write(
        t.vault.root().join("projects/app/pages/one.md"),
        "quokka quokka quokka\n",
    )
    .unwrap();
    let why = refused(&t, &k, &Actor::Human, &request(place.clone(), "x", &found));
    assert!(why.contains("changed since the preview"), "{why}");
    // One that went is the same.
    let again = k.find_within(&place, &spec(WORD), 50).unwrap();
    fs::rename(
        t.vault.root().join("library/four.md"),
        t.vault.root().join("library/moved.md"),
    )
    .unwrap();
    let err = k
        .replace_within(&Actor::Human, &request(place.clone(), "x", &again), NOW)
        .unwrap_err();
    assert!(err.to_string().contains("changed since"), "{err}");
    assert_eq!(text(&t, "projects/app/_project.md"), FILES[0].1);
    // So is a count that does not agree with the page.
    fs::rename(
        t.vault.root().join("library/moved.md"),
        t.vault.root().join("library/four.md"),
    )
    .unwrap();
    let mut wrong = request(place, "x", &again);
    wrong.expect[0].count += 1;
    let why = refused(&t, &k, &Actor::Human, &wrong);
    assert!(why.contains("changed since the preview"), "{why}");
}

#[test]
fn agents_locked_pages_and_the_limits_are_refused_here_too() {
    let (t, k) = open();
    let place = ReplaceScope::Vault;
    let found = k.find_within(&place, &spec(WORD), 50).unwrap();
    let agent = Actor::Agent {
        client: "test".into(),
        session: "S".into(),
    };
    let req = request(place.clone(), "x", &found);
    let why = refused(&t, &k, &agent, &req);
    assert!(why.contains("person"), "{why}");
    refused(&t, &k, &Actor::Human, &request(place.clone(), "x", &[]));
    refused(
        &t,
        &k,
        &Actor::Human,
        &request(place.clone(), "a\nb", &found),
    );

    let mut twice = req.clone();
    twice.expect.push(twice.expect[0].clone());
    refused(&t, &k, &Actor::Human, &twice);
    let mut many = req.clone();
    many.expect = (0..201)
        .map(|i| Expected {
            path: format!("library/n{i}.md"),
            ..req.expect[0].clone()
        })
        .collect();
    let why = refused(&t, &k, &Actor::Human, &many);
    assert!(why.contains("200"), "{why}");
    let mut big = req;
    big.expect[0].count = 5_001;
    let why = refused(&t, &k, &Actor::Human, &big);
    assert!(why.contains("5,000"), "{why}");

    fs::write(
        t.vault.root().join("library/four.md"),
        "---\ntitle: Four\nlocked: true\n---\nquokka\n",
    )
    .unwrap();
    let found = k.find_within(&place, &spec(WORD), 50).unwrap();
    assert!(
        found
            .iter()
            .any(|n| n.path == "library/four.md" && n.locked)
    );
    let why = refused(&t, &k, &Actor::Human, &request(place, "x", &found));
    assert!(why.contains("locked"), "{why}");
}

#[test]
fn finds_titles_however_they_are_written_and_text_in_any_case() {
    let (_t, k) = open_with(&[
        (
            "library/esc.md",
            "---\ntitle: \"Caf\\u00e9 list\"\n---\nx\n",
        ),
        ("library/cafe-by-name.md", "no title\n"),
        ("library/top.md", TOP),
        ("library/mid.md", MID),
        // The Kelvin sign is a k in lower case.
        ("library/kelvin.md", "300 \u{212a} wide\n"),
    ]);
    let hits = |query: &str| -> Vec<(String, usize, bool)> {
        k.find_within(&ReplaceScope::Vault, &FindSpec::new(query), 50)
            .unwrap()
            .into_iter()
            .map(|n| (n.path, n.count, n.title_hit))
            .collect()
    };
    assert_eq!(hits("café list"), [("library/esc.md".to_owned(), 0, true)]);
    assert_eq!(
        hits("cafe-by"),
        [("library/cafe-by-name.md".to_owned(), 0, true)]
    );
    assert_eq!(
        hits("0 k wide"),
        [("library/kelvin.md".to_owned(), 1, false)]
    );
}

#[test]
fn a_place_is_read_as_the_window_writes_it() {
    let read = |json: &str| serde_json::from_str::<ReplaceScope>(json).unwrap();
    assert_eq!(read(r#"{"kind":"project","slug":"app"}"#), project("app"));
    assert_eq!(
        read(r#"{"kind":"pages","paths":["a.md"]}"#),
        pages(&["a.md"])
    );
    assert_eq!(read(r#"{"kind":"vault"}"#), ReplaceScope::Vault);
}
