//! A Studio's page reaches only what its manifest lists: notes by project, folder or tag, its own
//! data, and the places it may make notes in. Each test works on a private copy of the dev vault.

use kasten_core::history::Actor;
use kasten_core::smart::{BridgeCall, BridgeError, BridgeErrorCode};
use kasten_core::{Instant, Kasten};
use serde_json::{Value, json};

use super::bridge::{Reach, handle, search_granted};
use super::{code_hash, folder_arg, folder_of_owner, owner_id};
use crate::chat::tests::{Vault, vault};
use crate::smart::Runtime;

const ROADMAP: &str = "01M36N8AA0SQP0DY9C54T2DXA1";
const JOURNAL: &str = "01M36H4FJ0YWBWJ94S8SFCAVJ2";

/// A Studio called Lens whose manifest is `manifest`.
fn studio(manifest: Value) -> Vault {
    let v = vault();
    let k: &Kasten = &v.kasten;
    k.create_studio(&Actor::Human, "Lens", Some("blank"), Instant::now())
        .unwrap();
    k.studio_write_file(
        &Actor::Human,
        "lens",
        "app/manifest.json",
        manifest.to_string().as_bytes(),
        None,
        Instant::now(),
    )
    .unwrap();
    k.commit_edits().unwrap();
    v
}

fn ask(v: &Vault, kind: &str, args: Value) -> Result<Value, BridgeError> {
    let call: BridgeCall = serde_json::from_value(json!({ "kind": kind, "args": args })).unwrap();
    handle(
        &v.kasten,
        &Runtime::default(),
        "lens",
        &call,
        Instant::now(),
    )
}

fn code(result: Result<Value, BridgeError>) -> BridgeErrorCode {
    result.unwrap_err().code
}

fn paths(rows: &Value) -> Vec<String> {
    rows.as_array()
        .unwrap()
        .iter()
        .map(|r| r["path"].as_str().unwrap().to_owned())
        .collect()
}

#[test]
fn a_studio_is_known_by_an_id_no_note_can_have_and_its_code_by_a_hash_of_every_file() {
    assert_eq!(owner_id("trip"), "studio_trip");
    assert_eq!(folder_of_owner("studio_trip"), Some("trip"));
    for no in [
        "trip",
        "studio_",
        "studio_Not A Folder",
        ROADMAP,
        "generator",
    ] {
        assert_eq!(folder_of_owner(no), None, "{no}");
    }
    assert_eq!(folder_arg("projects/trip/_project.md").unwrap(), "trip");
    assert_eq!(folder_arg("trip").unwrap(), "trip");
    assert!(folder_arg("../x").is_err() && folder_arg("").is_err());

    let a = vec![("app/a.js".to_owned(), b"x".to_vec())];
    let same = vec![("app/a.js".to_owned(), b"x".to_vec())];
    let edited = vec![("app/a.js".to_owned(), b"y".to_vec())];
    let moved = vec![("app/b.js".to_owned(), b"x".to_vec())];
    // Two files that read the same when joined are not the same code.
    let split_one = vec![("a".to_owned(), b"bc".to_vec())];
    let split_two = vec![("ab".to_owned(), b"c".to_vec())];
    assert_eq!(code_hash(&a), code_hash(&same));
    assert_eq!(code_hash(&a).len(), 64);
    for other in [&edited, &moved] {
        assert_ne!(code_hash(&a), code_hash(other));
    }
    assert_ne!(code_hash(&split_one), code_hash(&split_two));
}

#[test]
fn a_page_with_nothing_listed_reads_nothing_and_cannot_even_tell_a_note_is_there() {
    let v = studio(json!({ "name": "Lens", "version": 1, "bridge": 1 }));
    for kind in ["list", "tasks"] {
        assert_eq!(ask(&v, kind, json!({})).unwrap(), json!([]), "{kind}");
    }
    assert_eq!(
        ask(&v, "query", json!({ "tag": "paper" })).unwrap(),
        json!([])
    );
    assert_eq!(
        code(ask(&v, "read", json!({ "id": ROADMAP }))),
        BridgeErrorCode::NotFound
    );
    assert_eq!(
        code(ask(&v, "open", json!({ "target": ROADMAP }))),
        BridgeErrorCode::NotFound
    );
    let hits = ask(&v, "search", json!({ "q": "roadmap" })).unwrap();
    assert_eq!(hits.as_array().map(Vec::len), Some(0), "{hits}");
}

#[test]
fn a_project_grant_shows_that_project_and_nothing_else() {
    let v = studio(json!({
        "name": "Lens", "version": 1, "bridge": 1,
        "reads": [{ "project": "photo-organiser" }]
    }));
    let listed = ask(&v, "list", json!({})).unwrap();
    assert!(!paths(&listed).is_empty());
    for row in listed.as_array().unwrap() {
        assert_eq!(row["project"], "photo-organiser", "{row}");
    }
    let note = ask(&v, "read", json!({ "id": ROADMAP })).unwrap();
    assert_eq!(note["title"], "Photo organiser roadmap");
    // A note of the journal was not given, and answers as if it were not there.
    assert_eq!(
        code(ask(&v, "read", json!({ "id": JOURNAL }))),
        BridgeErrorCode::NotFound
    );
    assert_eq!(
        code(ask(&v, "open", json!({ "target": JOURNAL }))),
        BridgeErrorCode::NotFound
    );
    // Naming another project in the call does not widen the grant.
    let other = ask(&v, "list", json!({ "project": "somewhere-else" })).unwrap();
    assert_eq!(other, json!([]));
    let queried = ask(&v, "query", json!({ "tag": "paper" })).unwrap();
    for row in queried.as_array().unwrap() {
        assert_eq!(row["project"], "photo-organiser", "{row}");
    }
    assert_eq!(
        ask(&v, "open", json!({ "target": ROADMAP })).unwrap()["path"]
            .as_str()
            .map(|p| p.ends_with("photo-organiser-roadmap.md")),
        Some(true)
    );
}

#[test]
fn a_tag_or_folder_grant_gives_those_notes_only() {
    let by_tag = studio(json!({
        "name": "Lens", "version": 1, "bridge": 1, "reads": [{ "tag": "paper" }]
    }));
    let rows = ask(&by_tag, "list", json!({})).unwrap();
    assert!(!rows.as_array().unwrap().is_empty());
    for row in rows.as_array().unwrap() {
        let tags = row["tags"].as_array().unwrap();
        assert!(
            tags.iter()
                .any(|t| t.as_str().unwrap().eq_ignore_ascii_case("paper")),
            "{row}"
        );
    }
    let by_folder = studio(json!({
        "name": "Lens", "version": 1, "bridge": 1, "reads": [{ "folder": "projects/photo-organiser" }]
    }));
    for p in paths(&ask(&by_folder, "list", json!({})).unwrap()) {
        assert!(p.starts_with("projects/photo-organiser/"), "{p}");
    }
}

/// Three notes outside the grant that sort before the one inside it, all with `tag`, each with a to-do and the word "zebrafishwidget".
fn outside_and_inside(v: &Vault, tag: &str) {
    let k = &v.kasten;
    let tags = [tag.to_owned()];
    for i in 1..=3 {
        let text = format!("Aaa outside {i} zebrafishwidget\n\n- [ ] outside task {i}");
        k.capture(&Actor::Human, &text, &tags, Instant::now())
            .unwrap();
    }
    k.capture_in(
        &Actor::Human,
        "Zzz inside zebrafishwidget\n\n- [ ] inside task",
        &tags,
        Some("photo-organiser"),
        Instant::now(),
    )
    .unwrap();
}

fn lens_of_one_project() -> Vault {
    studio(json!({
        "name": "Lens", "version": 1, "bridge": 1, "reads": [{ "project": "photo-organiser" }]
    }))
}

#[test]
fn a_query_counts_its_limit_among_the_notes_the_page_may_see() {
    let v = lens_of_one_project();
    outside_and_inside(&v, "zq");
    // Sorted by title the three outside notes come first: a limit of two used to be spent on them, and the page got nothing.
    let rows = ask(
        &v,
        "query",
        json!({ "tag": "zq", "sort": [{ "key": "title" }], "limit": 2 }),
    )
    .unwrap();
    let titles: Vec<&str> = rows
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["title"].as_str().unwrap())
        .collect();
    assert_eq!(titles.len(), 1, "{rows}");
    assert!(titles[0].starts_with("Zzz inside"), "{titles:?}");
}

#[test]
fn the_most_to_dos_a_call_gives_are_counted_among_the_notes_the_page_may_see() {
    let v = lens_of_one_project();
    // More to-dos outside the grant than a call gives at most.
    let many: String = (0..2_100).map(|i| format!("- [ ] filler {i}\n")).collect();
    v.kasten
        .capture(
            &Actor::Human,
            &format!("Aaa filler\n\n{many}"),
            &[],
            Instant::now(),
        )
        .unwrap();
    outside_and_inside(&v, "zq");
    let rows = ask(&v, "tasks", json!({})).unwrap();
    let texts: Vec<&str> = rows
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["text"].as_str().unwrap_or_default())
        .collect();
    assert!(
        texts.iter().any(|t| t.contains("inside task")),
        "{} to-dos",
        texts.len()
    );
    assert!(
        !texts.iter().any(|t| t.contains("filler")),
        "nothing of the other notes"
    );
}

#[test]
fn a_search_goes_on_looking_until_it_has_what_the_page_may_see() {
    let v = lens_of_one_project();
    outside_and_inside(&v, "zq");
    let manifest = v.kasten.studio_manifest("lens").unwrap().unwrap();
    let reach = Reach::new(&v.kasten, &manifest).unwrap();
    // Asked for one hit at first, the search is full of notes outside the grant; it asks for more.
    let hits = search_granted(&v.kasten, &reach, "zebrafishwidget", (1, 1)).unwrap();
    let rows = hits.as_array().unwrap();
    assert_eq!(rows.len(), 1, "{hits}");
    assert!(
        rows[0]["path"]
            .as_str()
            .unwrap()
            .starts_with("projects/photo-organiser/"),
        "{hits}"
    );
    // Nothing granted matches: nothing is given, however far it looks.
    let none = search_granted(&v.kasten, &reach, "nosuchwordanywhere", (5, 1)).unwrap();
    assert_eq!(none, json!([]));
}

#[test]
fn a_page_cannot_use_a_call_the_studio_bridge_does_not_have() {
    let v = studio(json!({
        "name": "Lens", "version": 1, "bridge": 1,
        "reads": [{ "project": "photo-organiser" }], "createNotesIn": ["photo-organiser"], "data": true
    }));
    for (kind, args) in [
        (
            "update",
            json!({ "id": ROADMAP, "props": { "status": "Done" } }),
        ),
        ("addTags", json!({ "id": ROADMAP, "tags": ["x"] })),
        ("append", json!({ "id": ROADMAP, "md": "- x" })),
        ("toggleTodo", json!({ "id": ROADMAP, "index": 0 })),
        ("journal", json!({ "date": "2026-10-10" })),
        (
            "board",
            json!({ "path": "projects/photo-organiser/ideas.canvas" }),
        ),
    ] {
        assert_eq!(
            code(ask(&v, kind, args)),
            BridgeErrorCode::Refused,
            "{kind}"
        );
    }
}

#[test]
fn notes_are_made_only_where_the_manifest_lists_and_data_needs_its_say() {
    let closed = studio(json!({ "name": "Lens", "version": 1, "bridge": 1 }));
    assert_eq!(
        code(ask(&closed, "createNote", json!({ "title": "X" }))),
        BridgeErrorCode::Refused
    );
    assert_eq!(
        code(ask(&closed, "dataGet", json!({ "key": "k" }))),
        BridgeErrorCode::Refused
    );
    assert_eq!(
        code(ask(&closed, "dataSet", json!({ "key": "k", "value": 1 }))),
        BridgeErrorCode::Refused
    );

    let v = studio(json!({
        "name": "Lens", "version": 1, "bridge": 1,
        "createNotesIn": ["photo-organiser"], "data": true
    }));
    // A place that is not listed, and a project that is not there, are refused.
    assert_eq!(
        code(ask(
            &v,
            "createNote",
            json!({ "title": "X", "project": "lens" })
        )),
        BridgeErrorCode::Refused
    );
    assert_eq!(
        code(ask(
            &v,
            "createNote",
            json!({ "title": "X", "project": "inbox" })
        )),
        BridgeErrorCode::Refused
    );
    let made = ask(
        &v,
        "createNote",
        json!({ "title": "From the Lens", "body": "hello" }),
    )
    .unwrap();
    assert!(made.to_string().contains("photo-organiser"), "{made}");
    // Bad keys never reach a file.
    assert_eq!(
        code(ask(&v, "dataSet", json!({ "key": "../x", "value": 1 }))),
        BridgeErrorCode::BadRequest
    );
    assert_eq!(
        ask(&v, "dataGet", json!({ "key": "none" })).unwrap(),
        Value::Null
    );
    ask(
        &v,
        "dataSet",
        json!({ "key": "view", "value": { "sort": "title" } }),
    )
    .unwrap();
    assert_eq!(
        ask(&v, "dataGet", json!({ "key": "view" })).unwrap(),
        json!({ "sort": "title" })
    );
}

#[test]
fn a_page_relates_only_notes_it_may_see_when_it_makes_a_note() {
    let v = studio(json!({
        "name": "Lens", "version": 1, "bridge": 1,
        "reads": [{ "project": "photo-organiser" }],
        "createNotesIn": ["photo-organiser"]
    }));
    let made = |related: &str| {
        ask(
            &v,
            "createNote",
            json!({ "title": "A paper", "tags": ["paper"], "props": { "related": [related] } }),
        )
    };
    // A note of the library is not in the grant: answered as if it were not there, and nothing is made.
    let before = v.kasten.list().unwrap().len();
    let refused = made("Zettelkasten method").unwrap_err();
    assert_eq!(refused.code, BridgeErrorCode::NotFound);
    assert!(
        refused.message.contains("Zettelkasten method"),
        "{refused:?}"
    );
    assert_eq!(v.kasten.list().unwrap().len(), before, "no note was made");
    // Naming it by its id, or by a name that is no note, says the same.
    assert_eq!(
        code(made("01M36TME401SP99RN33Y20QVVA")),
        BridgeErrorCode::NotFound
    );
    assert_eq!(code(made("No such note")), BridgeErrorCode::NotFound);
    // A note of the granted project is related as before.
    let ok = made("Photo organiser roadmap").unwrap();
    assert!(ok.to_string().contains("A paper"), "{ok}");
}

#[test]
fn a_page_in_a_review_project_keeps_its_own_data_and_every_save_goes_over_the_last() {
    let v = studio(json!({ "name": "Lens", "version": 1, "bridge": 1, "data": true }));
    let mut config = v.kasten.config();
    config.agents = Some(kasten_core::config_keys::AgentsConfig {
        mode: Some(kasten_core::config_keys::AgentMode::Review),
        ..Default::default()
    });
    v.kasten.set_config(config).unwrap();
    for n in 1..=3 {
        let said = ask(&v, "dataSet", json!({ "key": "view", "value": { "n": n } })).unwrap();
        assert_eq!(said["status"], "saved", "{said}");
        assert_eq!(
            ask(&v, "dataGet", json!({ "key": "view" })).unwrap(),
            json!({ "n": n }),
            "the value is there, not held for review"
        );
    }
    assert!(v.kasten.proposals().unwrap().is_empty());
}

#[test]
fn a_manifest_with_a_problem_or_none_leaves_the_page_with_nothing() {
    let v = vault();
    v.kasten
        .create_studio(&Actor::Human, "Lens", None, Instant::now())
        .unwrap();
    // The write of a manifest that does not pass is refused, so the Studio keeps the starter's own.
    let bad = json!({ "name": "", "version": 1, "bridge": 1 }).to_string();
    assert!(
        v.kasten
            .studio_write_file(
                &Actor::Human,
                "lens",
                "app/manifest.json",
                bad.as_bytes(),
                None,
                Instant::now()
            )
            .is_err()
    );
    assert!(v.kasten.studio_manifest("lens").unwrap().is_some());
    let call: BridgeCall = serde_json::from_value(json!({ "kind": "list", "args": {} })).unwrap();
    // Not a Studio at all: an ordinary project answers nothing.
    let err = handle(
        &v.kasten,
        &Runtime::default(),
        "photo-organiser",
        &call,
        Instant::now(),
    )
    .unwrap_err();
    assert_eq!(err.code, BridgeErrorCode::Refused);
}
